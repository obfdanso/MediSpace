/**
 * Shared helpers for the serverless API: the Supabase admin client,
 * who is calling (signed in or not), and the daily message limits.
 * Files under api/_lib are not exposed as routes by Vercel.
 */
import { createClient } from '@supabase/supabase-js'

declare const process: { env: Record<string, string | undefined> }

export const env = (name: string) => process.env[name]

const supabaseUrl = env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL')
const supabaseKey = env('SUPABASE_SECRET_KEY') ?? env('SUPABASE_SERVICE_ROLE_KEY')

// Service key: bypasses RLS, so it only ever lives on the server
export const db = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null

export type Tier = 'anonymous' | 'free' | 'premium'

// An empty or invalid setting falls back to the default instead of becoming 0
const limitFromEnv = (name: string, fallback: number) => {
  const n = Number.parseInt(env(name) ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

const LIMITS: Record<Tier, number> = {
  anonymous: limitFromEnv('RATE_LIMIT_ANONYMOUS', 3),
  free: limitFromEnv('RATE_LIMIT_FREE', 20),
  premium: limitFromEnv('RATE_LIMIT_PREMIUM', 100),
}

export const getLimit = (tier: Tier) => LIMITS[tier]

// Guests are counted per browser, so people sharing a connection don't use up
// each other's messages. This cap per connection stops anyone clearing
// cookies for endless free messages
const CONNECTION_LIMIT = limitFromEnv('RATE_LIMIT_CONNECTION', 30)

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

export interface Caller {
  userId: string | null
  email: string | null
  tier: Tier
  ip: string
  /** Agreed to have their health profile sent to the AI provider */
  aiConsent?: boolean
  /** Random ID from this browser's cookie; only for people who aren't signed in */
  guestId?: string
}

/** Remembers a guest's browser for a day, so their messages can be counted. */
export const guestCookie = ({ guestId }: Caller): Record<string, string> =>
  guestId ? { 'Set-Cookie': `ms_guest=${guestId}; Path=/api; Max-Age=86400; HttpOnly; Secure; SameSite=Lax` } : {}

/** Works out who sent the request from the Supabase access token, if any. */
export async function getCaller(req: Request): Promise<Caller> {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const auth = req.headers.get('authorization')
  const guestId = req.headers.get('cookie')?.match(/(?:^|;\s*)ms_guest=([0-9a-f-]{36})(?:;|$)/)?.[1] ?? crypto.randomUUID()
  const anonymous: Caller = { userId: null, email: null, tier: 'anonymous', ip, guestId }
  if (!db || !auth?.startsWith('Bearer ')) return anonymous

  const { data, error } = await db.auth.getUser(auth.slice(7))
  if (error || !data.user) return anonymous

  // Premium is a paid pass: it counts only while premium_until is in the future
  const { data: profile } = await db.from('profiles').select('premium_until').eq('id', data.user.id).maybeSingle()
  const until = profile?.premium_until ? new Date(profile.premium_until).getTime() : 0
  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    tier: until > Date.now() ? 'premium' : 'free',
    ip,
    aiConsent: data.user.user_metadata?.ai_consent === true,
  }
}

const today = () => new Date().toISOString().slice(0, 10)
// Guests share the ip_address column, under a prefix no real address has
const guestKey = (caller: Caller) => `guest:${caller.guestId}`

async function claim(userId: string | null, ip: string, limit: number): Promise<number | null> {
  const { data, error } = await db!.rpc('try_use_message', { p_user_id: userId, p_ip: ip, p_date: today(), p_limit: limit })
  if (error) throw error
  return typeof data === 'number' ? data : null
}

async function refund(userId: string | null, ip: string) {
  await db?.rpc('refund_message', { p_user_id: userId, p_ip: ip, p_date: today() })
}

/** Messages used today, read-only (the browser can't query daily_usage itself). */
export async function getTodayUsage(caller: Caller): Promise<number> {
  if (!db) return 0
  const query = db.from('daily_usage').select('ip_address, message_count').eq('date', today())
  const { data, error } = await (caller.userId
    ? query.eq('user_id', caller.userId)
    : query.in('ip_address', [caller.ip, guestKey(caller)]).is('user_id', null))
  if (error) throw error
  if (caller.userId) return data[0]?.message_count ?? 0

  const count = (key: string) => data.find(row => row.ip_address === key)?.message_count ?? 0
  // When the connection has fewer messages left than the guest, that's what counts
  const connectionLeft = Math.max(0, CONNECTION_LIMIT - count(caller.ip))
  return Math.max(count(guestKey(caller)), getLimit('anonymous') - connectionLeft)
}

/**
 * Atomically claims one message from today's allowance.
 * Returns the new count, or null if the limit was already reached.
 */
export async function reserveMessage(caller: Caller, limit: number): Promise<number | null> {
  if (!db) return 1 // no database configured: limits can't be tracked
  if (!caller.guestId) return claim(caller.userId, caller.ip, limit)

  // The connection first, so made-up guest IDs can't fill the table with rows
  if ((await claim(null, caller.ip, CONNECTION_LIMIT)) === null) return null
  const count = await claim(null, guestKey(caller), limit)
  if (count === null) await refund(null, caller.ip)
  return count
}

/** Hands back a claimed message when the AI call fails. */
export async function refundMessage(caller: Caller) {
  await refund(caller.userId, caller.ip)
  if (caller.guestId) await refund(null, guestKey(caller))
}
