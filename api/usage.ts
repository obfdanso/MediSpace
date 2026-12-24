/**
 * GET /api/usage
 * How many messages the caller has left today, so the page shows the
 * server's real count instead of guessing. Answers 503 when the database is
 * down, which the hourly uptime check relies on.
 */
import { json, getCaller, getLimit, getTodayUsage, guestCookie } from './_lib/server'

export async function GET(req: Request): Promise<Response> {
  const caller = await getCaller(req)
  const limit = getLimit(caller.tier)
  try {
    const used = await getTodayUsage(caller)
    return json({ usageToday: used, usageLimit: limit, usageLeft: Math.max(0, limit - used) }, 200, guestCookie(caller))
  } catch (err) {
    console.error('[usage] database error', err)
    return json({ error: 'Could not check your messages right now.' }, 503)
  }
}
