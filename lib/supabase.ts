import { createClient } from '@supabase/supabase-js'
import type { User } from '@supabase/supabase-js'
import type { SymptomLog } from './symptoms'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase environment variables. Check your .env.local file.')
}

// createClient throws on empty values, which would blank the whole site, so
// without settings only sign-in and saved data fail
export const supabase = createClient(supabaseUrl || 'https://not-configured.invalid', supabaseAnonKey || 'not-configured')

/** Whether Google sign-in is switched on in Supabase, so the button only shows when it works. */
export async function googleSignInEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } })
    return (await res.json()).external?.google === true
  } catch {
    return false
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Profile {
  id: string
  full_name: string | null
  onboarding_completed: boolean
  tier: 'free' | 'premium'
  premium_until: string | null
  created_at: string
}

/** Premium is a paid pass that lasts until premium_until. */
export function isPremium(profile: Pick<Profile, 'premium_until'> | null | undefined): boolean {
  return !!profile?.premium_until && new Date(profile.premium_until).getTime() > Date.now()
}

export interface HealthProfile {
  id: string
  user_id: string
  date_of_birth: string | null
  gender: string | null
  height_cm: number | null
  weight_kg: number | null
  blood_type: string | null
  existing_conditions: string[]
  allergies: string[]
  current_medications: string[]
  smoking_status: string | null
  alcohol_consumption: string | null
  exercise_frequency: string | null
  primary_health_goal: string | null
  created_at: string
  updated_at: string
}

export interface Conversation {
  id: string
  user_id: string
  title: string
  topic: string | null
  created_at: string
  updated_at: string
}

export interface ConversationMessage {
  id: string
  conversation_id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

// ─── Profile helpers ──────────────────────────────────────────────────────────

/** Null means no profile yet; throws if it couldn't be loaded. */
export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function upsertProfile(profile: Partial<Profile> & { id: string }) {
  const { error } = await supabase
    .from('profiles')
    .upsert(profile)
  return { error }
}

// ─── Health profile helpers ───────────────────────────────────────────────────

/** Null means no profile yet; throws if it couldn't be loaded, so a form never saves blanks over it. */
export async function getHealthProfile(userId: string): Promise<HealthProfile | null> {
  const { data, error } = await supabase
    .from('health_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function upsertHealthProfile(profile: Partial<HealthProfile> & { user_id: string }) {
  const { data, error } = await supabase
    .from('health_profiles')
    .upsert({ ...profile, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    .select()
    .single()
  return { data, error }
}

/** Records whether the health profile may be sent to the AI provider. */
export async function setAiConsent(agreed: boolean) {
  const { error } = await supabase.auth.updateUser({
    data: { ai_consent: agreed, ai_consent_at: new Date().toISOString() },
  })
  return { error }
}

// ─── Download my data ─────────────────────────────────────────────────────────

/** Every row the signed-in user may see. The database returns big tables in pages. */
async function allRows(table: string, key: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = []
  for (;;) {
    const { data, error } = await supabase.from(table).select('*').order(key).range(rows.length, rows.length + 999)
    if (error) throw error
    if (!data.length) return rows
    rows.push(...data)
  }
}

/** PGRST205: that table isn't set up in the database yet. */
const noneIfMissing = (err: { code?: string }) => {
  if (err.code === 'PGRST205') return []
  throw err
}

/** Everything stored about the signed-in user; throws if any part can't be loaded. */
export async function exportMyData(user: User) {
  const [profile, healthProfile, conversations, messages, payments, dailyUsage, reminders, symptoms] = await Promise.all([
    allRows('profiles', 'id'),
    allRows('health_profiles', 'id'),
    allRows('conversations', 'created_at'),
    allRows('messages', 'id'),
    allRows('payments', 'reference'),
    allRows('daily_usage', 'date'),
    allRows('medication_reminders', 'id').catch(noneIfMissing),
    allRows('symptom_logs', 'id').catch(noneIfMissing),
  ])
  return {
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email, created_at: user.created_at, details: user.user_metadata },
    profile,
    health_profile: healthProfile,
    conversations: conversations.map(c => ({
      ...c,
      messages: messages
        .filter(m => m.conversation_id === c.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    })),
    payments,
    daily_usage: dailyUsage,
    medicine_reminders: reminders,
    symptom_diary: symptoms,
  }
}

// ─── Medicine reminders ───────────────────────────────────────────────────────

export interface Reminder {
  id: string
  medicine: string
  time_of_day: string
  timezone: string
}

export async function getReminders(): Promise<Reminder[]> {
  const { data, error } = await supabase
    .from('medication_reminders')
    .select('id, medicine, time_of_day, timezone')
    .order('time_of_day').order('medicine')
  if (error) throw error
  return data
}

/** Adds a daily reminder in this device's timezone. Resolves to an error message, or null when it was added. */
export async function addReminder(medicine: string, time: string): Promise<string | null> {
  const { error } = await supabase.from('medication_reminders').insert({
    medicine,
    time_of_day: time,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  if (!error) return null
  if (error.message.includes('reminders_full')) return 'All reminder places are taken right now. Please use your phone alarm for now.'
  if (error.message.includes('reminder_limit')) return 'You can have up to 4 reminder times a day and 20 medicines.'
  return "We couldn't add the reminder. Please try again."
}

export async function deleteReminder(id: string) {
  const { error } = await supabase.from('medication_reminders').delete().eq('id', id)
  return { error }
}

// ─── Symptom diary ────────────────────────────────────────────────────────────

/** Whether the diary is set up in the database, so its link only shows when it works. */
export async function symptomsReady(): Promise<boolean> {
  const { error } = await supabase.from('symptom_logs').select('id').limit(1)
  return !error
}

/** The last so many days, newest first; throws if they couldn't be loaded. */
export async function getSymptoms(days: number): Promise<SymptomLog[]> {
  const { data, error } = await supabase
    .from('symptom_logs')
    .select('id, symptom, severity, note, happened_at')
    .gte('happened_at', new Date(Date.now() - days * 86_400_000).toISOString())
    .order('happened_at', { ascending: false })
  if (error) throw error
  return data
}

export async function addSymptom(log: Omit<SymptomLog, 'id'>) {
  return (await supabase.from('symptom_logs').insert(log)).error
}

export async function deleteSymptom(id: string) {
  return (await supabase.from('symptom_logs').delete().eq('id', id)).error
}

// ─── Conversation helpers ─────────────────────────────────────────────────────

export async function getConversations(userId: string): Promise<Conversation[]> {
  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
  if (error) throw error
  return data
}

export async function deleteConversation(id: string) {
  const { error } = await supabase
    .from('conversations')
    .delete()
    .eq('id', id)
  return { error }
}

export async function getMessages(conversationId: string): Promise<ConversationMessage[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data
}
