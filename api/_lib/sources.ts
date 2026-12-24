/** Finds MedlinePlus pages for a question, so replies can lean on them and link to them. */
import { env } from './server'

export interface Source { title: string; url: string; summary: string }

const SUMMARY_LENGTH = 1200
const DAY = 86_400_000
// MedlinePlus asks for results to be kept 12 to 24 hours.
// shortcut: per server instance, move to the database if lookups get near its 85 a minute
const cache = new Map<string, { at: number; source: Source | null }>()

/**
 * Asks a small model for a chat title and general health topics to look up.
 * Only those topics ever leave for MedlinePlus, never the person's own words.
 */
export async function readQuestion(apiKey: string, question: string, previous?: string): Promise<{ title: string | null; topics: string[] }> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env('GROQ_SMALL_MODEL') ?? 'openai/gpt-oss-20b',
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        temperature: 0.2,
        max_completion_tokens: 400,
        messages: [
          {
            role: 'system',
            content:
              'Read a message sent to a health assistant and reply with JSON only: {"title": string, "topics": string[]}. ' +
              'title: 2 to 6 words in Title Case naming the subject, like "Managing Tension Headaches". ' +
              'topics: up to 2 encyclopedia topics that would help answer it, most important first. Each is 1 to 4 plain English words ' +
              'naming a condition, symptom, treatment or type of medicine, using US names, like "malaria", "pain relievers" or "high blood pressure". ' +
              'Never put names of people or places, numbers or personal details in topics. Use [] for greetings, thanks and anything not about health.',
          },
          { role: 'user', content: `${previous ? `Earlier message: ${previous.slice(0, 500)}\n\n` : ''}Message: ${question.slice(0, 1000)}` },
        ],
      }),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) throw new Error(`groq ${res.status}`)
    const out = JSON.parse((await res.json()).choices[0].message.content)
    return {
      title: typeof out.title === 'string' ? cleanTitle(out.title) : null,
      topics: (Array.isArray(out.topics) ? out.topics : [])
        .filter((t: unknown): t is string => typeof t === 'string' && /^[a-z][a-z' -]{2,39}$/i.test(t))
        .slice(0, 2),
    }
  } catch (err) {
    console.error('[sources] could not read the question', err)
    return { title: null, topics: [] }
  }
}

export async function findSources(topics: string[]): Promise<Source[]> {
  const found = await Promise.all(topics.map(t => lookUp(t.toLowerCase())))
  return found.filter((s, i): s is Source => !!s && found.findIndex(o => o?.url === s.url) === i)
}

async function lookUp(topic: string): Promise<Source | null> {
  const saved = cache.get(topic)
  if (saved && Date.now() - saved.at < DAY) return saved.source
  try {
    const query = new URLSearchParams({ db: 'healthTopics', retmax: '5', term: topic })
    const res = await fetch(`https://wsearch.nlm.nih.gov/ws/query?${query}`, { signal: AbortSignal.timeout(2500) })
    if (!res.ok) throw new Error(`medlineplus ${res.status}`)
    const source = pickPage(await res.text(), topic)
    if (cache.size >= 500) cache.clear()
    cache.set(topic, { at: Date.now(), source })
    return source
  } catch (err) {
    console.error('[sources] lookup failed', err)
    return null
  }
}

/** The page named after the topic if there is one, otherwise the best match. */
function pickPage(xml: string, topic: string): Source | null {
  const pages = [...xml.matchAll(/<document [^>]*url="(https:\/\/medlineplus\.gov\/[\w./-]+)"[^>]*>([\s\S]*?)<\/document>/g)].map(([, url, body]) => {
    const field = (name: string) => [...body.matchAll(new RegExp(`<content name="${name}">([\\s\\S]*?)</content>`, 'g'))].map(m => plain(m[1]))
    const [title = ''] = field('title')
    return { title, url, names: [title, ...field('altTitle')], summary: field('FullSummary')[0]?.slice(0, SUMMARY_LENGTH) ?? '' }
  }).filter(p => p.title && p.summary)
  const page = pages.find(p => p.names.some(n => n.toLowerCase() === topic)) ?? pages[0]
  return page ? { title: page.title, url: page.url, summary: page.summary } : null
}

/** The search returns escaped HTML with highlight tags inside it. */
function plain(text: string): string {
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  return decode(decode(text).replace(/<\/?span[^>]*>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

/** The line under a reply linking the pages it cited; empty if it cited none. */
export function sourcesLine(reply: string, sources: Source[]): string {
  const cited = sources.flatMap((s, i) => reply.includes(`[${i + 1}]`) ? [`[${i + 1}] [${s.title.replace(/[[\]]/g, '')}](${s.url})`] : [])
  return cited.length ? `\n\n**Sources:** ${cited.join(', ')} (MedlinePlus, US National Library of Medicine)` : ''
}

/** Earlier replies go back to the model without their numbers and links, so it can't reuse them. */
export const withoutSources = (reply: string) =>
  reply.replace(/\n\n\*\*Sources:\*\* [^\n]*$/, '').replace(/ ?\[\d\]/g, '')

function cleanTitle(raw: string): string | null {
  const title = raw.replace(/\s+/g, ' ').replace(/^["'`*#\s]+|["'`*.!?:\s]+$/g, '')
  return title.length > 60 ? `${title.slice(0, 57)}...` : title || null
}
