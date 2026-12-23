export const PASSWORD_HINT = 'At least 8 characters, with a letter and a number'

/** Checks a new password; returns what's wrong, or null if it's fine. Keep in step with the rule set in Supabase. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.'
  if (!/[a-z]/i.test(password) || !/\d/.test(password)) return 'Password must include a letter and a number.'
  if (password !== confirm) return 'Passwords do not match.'
  return null
}
