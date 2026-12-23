import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase environment variables. Check your .env.local file.')
}

// createClient throws on empty values, which would blank the whole site, so
// without settings only sign-in and saved data fail
export const supabase = createClient(supabaseUrl || 'https://not-configured.invalid', supabaseAnonKey || 'not-configured')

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
