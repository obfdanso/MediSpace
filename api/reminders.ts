/**
 * GET  /api/reminders  says whether reminders are set up, and answers 503 when
 *                      they are running late so the uptime check notices
 * POST /api/reminders  emails the reminders that are due. The database calls it
 *                      every 5 minutes. It needs no password: it takes no input,
 *                      and the database hands out each reminder only when it's due
 */
import { db, env, json } from './_lib/server'
import { SITE_URL, SUPPORT_EMAIL } from '../lib/site'

interface Due { ids: string[]; email: string; due_at: string; time_of_day: string; medicines: string[] }

const LATE = 30 * 60_000

export async function GET(): Promise<Response> {
  if (!db || !env('RESEND_API_KEY')) return json({ ready: false })
  const { data, error } = await db.from('medication_reminders').select('next_at').order('next_at').limit(1)
  if (error) {
    // PGRST205: the database script hasn't been run yet
    if (error.code === 'PGRST205') return json({ ready: false })
    console.error('[reminders] check failed', error.message)
    return json({ ready: true }, 503)
  }
  const late = data.length > 0 && Date.now() - new Date(data[0].next_at).getTime() > LATE
  return json({ ready: true, late }, late ? 503 : 200)
}

export async function POST(): Promise<Response> {
  const apiKey = env('RESEND_API_KEY')
  if (!db || !apiKey) return json({ error: 'Reminders are not set up yet.' }, 503)

  const { data, error } = await db.rpc('claim_due_reminders')
  if (error) {
    console.error('[reminders] could not load', error.message)
    return json({ error: 'Could not load reminders.' }, 500)
  }

  const started = Date.now()
  let failed = 0
  for (const due of data as Due[]) {
    // Anything left when time runs out is picked up by the next run
    if (Date.now() - started > 40_000) { failed++; continue }
    try {
      await sendReminder(apiKey, due)
      const { error: finishError } = await db.rpc('finish_reminders', { p_ids: due.ids })
      if (finishError) throw new Error(finishError.message)
    } catch (err) {
      failed++
      console.error('[reminders] not sent', err instanceof Error ? err.message : err)
    }
  }
  return failed ? json({ error: 'Some reminders were not sent.' }, 500) : json({ ok: true })
}

async function sendReminder(apiKey: string, { ids, email, due_at, time_of_day, medicines }: Due) {
  const settings = `${SITE_URL}/billing?tab=reminders`
  const time = time_of_day.slice(0, 5)
  const advice = "Take it the way your doctor or pharmacist told you. If you have already taken it, don't take it again."
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      // A retry of the same reminder is never delivered twice
      'Idempotency-Key': `reminder-${ids[0]}-${new Date(due_at).getTime()}`,
    },
    body: JSON.stringify({
      from: env('EMAIL_FROM') ?? 'MediSpace <reminders@medispace.danso.dev>',
      to: [email],
      reply_to: SUPPORT_EMAIL,
      // No medicine names here: subjects show on locked phones
      subject: `Your ${time} reminder`,
      text: `It's ${time}. Time for:\n\n${medicines.map(m => `- ${m}`).join('\n')}\n\n${advice}\n\nChange or stop reminders: ${settings}`,
      html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111827;font-size:16px;line-height:1.6">
<p style="margin:0 0 12px">It's ${time}. Time for:</p>
<ul style="margin:0 0 20px;padding-left:20px;font-size:18px;font-weight:600">${medicines.map(m => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
<p style="margin:0 0 20px">${advice}</p>
<p style="margin:0;font-size:13px;color:#6b7280">You set up this reminder on MediSpace. <a href="${settings}" style="color:#047857">Change or stop reminders</a></p>
</div>`,
    }),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`resend ${res.status} ${(await res.text()).slice(0, 200)}`)
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
