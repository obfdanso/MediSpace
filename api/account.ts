/**
 * DELETE /api/account
 * Permanently deletes the signed-in user's account. The database removes their
 * profile, health profile, chats and usage with it; payment records stay for
 * the accounts, with nothing linking them to the person.
 */
import { db, json, getCaller } from './_lib/server'

const FAILED = "We couldn't delete your account, so nothing was removed. Please try again later or email us."

export async function DELETE(req: Request): Promise<Response> {
  if (!db) return json({ error: 'Accounts are not set up yet.' }, 503)

  const { userId } = await getCaller(req)
  if (!userId) return json({ error: 'Please sign in first.' }, 401)

  // Must come first: if payments can't be kept, the account isn't deleted
  const { data: kept, error } = await db
    .from('payments').update({ user_id: null }).eq('user_id', userId).select('reference')
  if (error) {
    console.error('[account] could not keep payments', error.message)
    return json({ error: FAILED }, 500)
  }

  const { error: deleteError } = await db.auth.admin.deleteUser(userId)
  if (deleteError) {
    console.error('[account] delete failed', deleteError.message)
    if (kept.length) {
      const { error: undoError } = await db
        .from('payments').update({ user_id: userId }).in('reference', kept.map(p => p.reference))
      if (undoError) console.error('[account] could not relink payments', undoError.message)
    }
    return json({ error: FAILED }, 500)
  }
  return json({ deleted: true })
}
