/**
 * POST /api/contact
 * Saves a contact form message. Spam is kept out by a hidden field that only
 * bots fill in, and a daily limit per internet connection.
 */
import { db, json, getCaller, reserveMessage, refundMessage } from './_lib/server'

const DAILY_LIMIT = 5

export async function POST(req: Request): Promise<Response> {
  if (!db) return json({ error: 'The contact form is not set up yet.' }, 503)

  let body: Record<string, unknown> | null
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }
  const field = (key: string) => (typeof body?.[key] === 'string' ? (body[key] as string).trim() : '')
  const name = field('name'), email = field('email'), message = field('message')

  // An error, not a pretend success, in case a browser ever autofills the field
  if (field('trap')) return json({ error: "We couldn't send your message. Please email us instead." }, 400)
  if (!name || name.length > 200) return json({ error: 'Please enter your name.' }, 400)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return json({ error: 'Please enter a valid email address.' }, 400)
  if (!message || message.length > 5000) return json({ error: 'Please write a message of up to 5000 characters.' }, 400)

  // Counted in the same table as guest chats, under its own key
  const { ip } = await getCaller(req)
  const sender = { userId: null, email: null, tier: 'anonymous' as const, ip: `contact:${ip}` }
  try {
    if ((await reserveMessage(sender, DAILY_LIMIT)) === null) {
      return json({ error: 'Too many messages were sent from your connection today. Please email us instead.' }, 429)
    }
    const { error } = await db.from('contact_messages').insert({ name, email, message })
    if (error) {
      await refundMessage(sender)
      throw error
    }
  } catch (err) {
    console.error('[contact] failed', err)
    return json({ error: "We couldn't send your message. Please try again later." }, 500)
  }
  return json({ sent: true })
}
