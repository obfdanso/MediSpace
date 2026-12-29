/**
 * POST /api/chat
 * Streams a reply from a free Groq-hosted model as server-sent events:
 *   data: {"type":"delta","content":"..."}
 *   data: {"type":"done","conversationId":"...","usageToday":N,"usageLimit":N,"usageLeft":N}
 *   data: [DONE]
 * Signed-in users get their conversation saved; everyone gets a daily limit.
 */
import { db, env, json, getCaller, getLimit, reserveMessage, refundMessage, guestCookie } from './_lib/server'
import { buildSystemPrompt, type HealthProfile } from './_lib/prompt'
import { findSources, readQuestion, sourcesLine, withoutSources, type Source } from './_lib/sources'
import { findEmergency } from '../lib/emergency'

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MAX_MESSAGE_LENGTH = 4000
const HISTORY_LIMIT = 20
// The free AI plan allows about 8,000 tokens a minute, instructions and reply included.
// shortcut: counts characters (about 4 to a token), raise it when the AI plan is upgraded
const HISTORY_CHARACTERS = 10_000
const GUEST_HISTORY_LIMIT = 6
const MAX_REPLY_LENGTH = 8000
const DEFAULT_MODEL = 'openai/gpt-oss-120b'
// Preferred general chat models, best first, used if the configured one is gone
// Remembered for the life of this server instance once a fallback is found
let fallbackModel: string | null = null
const MODEL_PREFERENCES = [/gpt-oss-120b/i, /qwen/i, /gpt-oss/i, /llama/i]

const CUT_SHORT = '\n\n*This answer reached its length limit and stops early. Ask me to continue for the rest.*'

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

export async function POST(req: Request): Promise<Response> {
  const apiKey = env('GROQ_API_KEY')
  if (!apiKey) return json({ error: 'The AI service is not set up yet.' }, 503)

  let body: { message?: unknown; conversationId?: unknown; topic?: unknown; history?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (!message) return json({ error: 'Please type a message.' }, 400)
  if (message.length > MAX_MESSAGE_LENGTH) {
    return json({ error: `Messages can be up to ${MAX_MESSAGE_LENGTH} characters.` }, 400)
  }
  let topic = typeof body.topic === 'string' ? body.topic.slice(0, 100) : null
  const requestedConversation = typeof body.conversationId === 'string' ? body.conversationId : null

  // ── Who is asking, and do they have messages left today ───────────────────
  const caller = await getCaller(req)
  const limit = getLimit(caller.tier)
  // Claimed up front so parallel requests can't slip past the limit;
  // handed back below if the AI call fails
  let newUsage: number | null
  try {
    newUsage = await reserveMessage(caller, limit)
  } catch (err) {
    console.error('[chat] usage error', err)
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }

  if (newUsage === null) {
    return json({
      error: caller.tier === 'anonymous'
        ? 'Free message limit reached. Sign in to keep chatting.'
        : 'You have reached today\'s message limit. It resets at midnight UTC.',
      usageToday: limit,
      usageLimit: limit,
      usageLeft: 0,
    }, 429)
  }

  // ── Conversation history and health profile (signed-in users only) ────────
  let conversationId: string | null = null
  let history: ChatMessage[] = []
  let healthProfile: HealthProfile | null = null

  if (db && caller.userId) {
    if (requestedConversation) {
      const { data: conv } = await db
        .from('conversations').select('id, user_id, topic').eq('id', requestedConversation).maybeSingle()
      if (!conv || conv.user_id !== caller.userId) {
        await refundMessage(caller)
        return json({ error: 'Conversation not found.' }, 403)
      }
      conversationId = conv.id
      topic = conv.topic // the one it was started with

      const { data: msgs } = await db
        .from('messages').select('role, content')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(HISTORY_LIMIT)
      history = (msgs ?? []).reverse() as ChatMessage[]
    }

    // Health details only go to the AI provider with the user's agreement
    if (caller.aiConsent) {
      const { data: hp } = await db
        .from('health_profiles').select('*').eq('user_id', caller.userId).maybeSingle()
      healthProfile = hp as HealthProfile | null
    }
  } else {
    history = guestHistory(body.history)
  }

  // ── Ask the model ─────────────────────────────────────────────────────────
  // Possible emergencies skip the lookup so the answer starts at once
  let title: string | null = null
  let sources: Source[] = []
  if (!findEmergency(message)) {
    const read = await readQuestion(apiKey, message, history.findLast(m => m.role === 'user')?.content)
    title = read.title
    sources = await findSources(read.topics)
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: buildSystemPrompt(topic, healthProfile, sources) },
    ...recent(history.map(m => m.role === 'assistant' ? { ...m, content: withoutSources(m.content) } : m)),
    { role: 'user', content: message },
  ]

  let upstream: Response
  try {
    upstream = await askGroq(apiKey, fallbackModel ?? env('GROQ_MODEL') ?? DEFAULT_MODEL, messages)

    // The model may have been retired: pick one Groq still offers and retry once
    if (!upstream.ok && (upstream.status === 400 || upstream.status === 404)) {
      const detail = await upstream.clone().text().catch(() => '')
      let code = ''
      try { code = JSON.parse(detail)?.error?.code ?? '' } catch { /* not json */ }
      if (/model_(decommissioned|not_found)/.test(code) || /model.*(decommissioned|does not exist|not found)/i.test(detail)) {
        const fallback = await pickAvailableModel(apiKey)
        if (fallback) {
          console.warn(`[chat] model unavailable, using ${fallback}. Set GROQ_MODEL to skip this lookup.`)
          fallbackModel = fallback
          upstream = await askGroq(apiKey, fallback, messages)
        }
      }
    }
  } catch {
    await refundMessage(caller)
    return json({ error: 'The AI service could not be reached. Please try again.' }, 502)
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '')
    console.error('[chat] groq error', upstream.status, detail.slice(0, 500))
    await refundMessage(caller)
    // Groq's error code (never the key) helps tell a bad key from a retired model
    let code = ''
    try { code = JSON.parse(detail)?.error?.code ?? '' } catch { /* not json */ }
    const ref = `groq ${upstream.status}${code ? ` ${code}` : ''}`
    if (upstream.status === 429) {
      return json({ error: 'The AI is busy right now. Please try again in a minute.', code: ref }, 503)
    }
    if (upstream.status === 401 || upstream.status === 403) {
      return json({ error: "The AI service rejected the site's API key.", code: ref }, 502)
    }
    return json({ error: 'The AI service is unavailable right now. Please try again.', code: ref }, 502)
  }

  // The model accepted the request: now it counts and gets saved
  const isNewConversation = !!(db && caller.userId && !conversationId)
  if (db && caller.userId && !conversationId) {
    title ??= message.length > 60 ? `${message.slice(0, 57)}...` : message
    const { data: conv } = await db
      .from('conversations').insert({ user_id: caller.userId, title, topic }).select('id').single()
    conversationId = conv?.id ?? null
  }

  let userMessageId: string | null = null
  if (db && conversationId) {
    const { data: saved } = await db
      .from('messages').insert({ conversation_id: conversationId, role: 'user', content: message }).select('id').single()
    userMessageId = saved?.id ?? null
  }

  const usedToday = newUsage
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const reader = upstream.body.getReader()

  // If the visitor leaves mid-reply we keep reading, so the full answer is
  // still saved to their chat; we just stop sending to the closed connection
  let clientGone = false

  const stream = new ReadableStream({
    async start(controller) {
      const write = (text: string) => {
        if (clientGone) return
        try { controller.enqueue(encoder.encode(text)) } catch { clientGone = true }
      }
      const send = (data: unknown) => write(`data: ${JSON.stringify(data)}\n\n`)
      let reply = ''
      let buffer = ''
      let cutShort = false
      let complete = false

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            const raw = line.slice(6).trim()
            if (raw === '[DONE]') { complete = true; continue }
            let chunk: string | undefined
            try {
              const choice = JSON.parse(raw)?.choices?.[0]
              chunk = choice?.delta?.content
              if (choice?.finish_reason) complete = true
              if (choice?.finish_reason === 'length') cutShort = true
            } catch { /* ignore partial lines */ }
            // Some models write citations as 【1】
            chunk = chunk?.replace(/【/g, '[').replace(/】/g, ']')
            if (chunk) {
              reply += chunk
              send({ type: 'delta', content: chunk })
            }
          }
        }

        if (!reply) throw new Error('The model sent an empty reply')
        // Half a health answer could mislead, so it isn't saved as a whole one
        if (!complete) throw new Error('The reply broke off')

        const ending = (cutShort ? CUT_SHORT : '') + sourcesLine(reply, sources)
        if (ending) {
          reply += ending
          send({ type: 'delta', content: ending })
        }

        if (db && conversationId) {
          await Promise.all([
            db.from('messages').insert({ conversation_id: conversationId, role: 'assistant', content: reply }),
            db.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId),
          ])
        }

        send({
          type: 'done',
          conversationId,
          usageToday: usedToday,
          usageLimit: limit,
          usageLeft: Math.max(0, limit - usedToday),
        })

        write('data: [DONE]\n\n')
      } catch (err) {
        console.error('[chat] stream error', err)
        // Nothing usable came back: give the message back and drop the
        // unanswered question so the chat history stays in pairs, or the whole
        // chat if this was its first question
        await refundMessage(caller).catch(() => {})
        if (db && conversationId && isNewConversation) await db.from('conversations').delete().eq('id', conversationId)
        else if (db && userMessageId) await db.from('messages').delete().eq('id', userMessageId)
        send({ type: 'error', message: 'The reply was interrupted. Please try again.' })
      } finally {
        if (!clientGone) {
          try { controller.close() } catch { /* already closed */ }
        }
      }
    },
    cancel() {
      clientGone = true
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...guestCookie(caller),
    },
  })
}

/** The newest messages that fit, so a long chat never grows too big for the AI. */
function recent(history: ChatMessage[]): ChatMessage[] {
  let room = HISTORY_CHARACTERS
  let start = history.length
  while (start > 0 && (room -= history[start - 1].content.length) >= 0) start--
  return history.slice(start)
}

/** Guests' chats aren't saved, so their browser sends the last few messages along. */
function guestHistory(sent: unknown): ChatMessage[] {
  if (!Array.isArray(sent)) return []
  return sent.slice(-GUEST_HISTORY_LIMIT).flatMap(m =>
    (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string'
      ? [{ role: m.role, content: m.content.slice(0, MAX_REPLY_LENGTH) }]
      : [])
}

function askGroq(apiKey: string, model: string, messages: ChatMessage[]) {
  return fetch(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.4, max_completion_tokens: 1500 }),
    // Covers the whole reply, and ends before Vercel stops this function at 60 seconds
    signal: AbortSignal.timeout(45_000),
  })
}

async function pickAvailableModel(apiKey: string): Promise<string | null> {
  const res = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
  }).catch(() => null)
  if (!res?.ok) return null
  const { data } = await res.json() as { data?: { id: string; active?: boolean }[] }
  const ids = (data ?? [])
    .filter(m => m.active !== false && !/whisper|tts|guard|embed|vision|compound/i.test(m.id))
    .map(m => m.id)
  for (const pattern of MODEL_PREFERENCES) {
    const hit = ids.find(id => pattern.test(id))
    if (hit) return hit
  }
  return ids[0] ?? null
}

