-- Run once in the Supabase SQL editor. Safe to run again.

-- ─── Symptom diary ───────────────────────────────────────────────────────────
-- What people record about how they feel. Only they can see it.
create table if not exists public.symptom_logs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symptom      text not null check (char_length(trim(symptom)) between 1 and 100),
  severity     smallint not null check (severity between 1 and 10),
  note         text check (char_length(note) <= 500),
  happened_at  timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create index if not exists idx_symptoms_user_time on public.symptom_logs (user_id, happened_at desc);

alter table public.symptom_logs enable row level security;
revoke all on public.symptom_logs from anon, authenticated;
grant select, delete on public.symptom_logs to authenticated;
grant insert (symptom, severity, note, happened_at) on public.symptom_logs to authenticated;

drop policy if exists "Users can view their own symptoms" on public.symptom_logs;
create policy "Users can view their own symptoms"
  on public.symptom_logs for select using (auth.uid() = user_id);
drop policy if exists "Users can add their own symptoms" on public.symptom_logs;
create policy "Users can add their own symptoms"
  on public.symptom_logs for insert with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own symptoms" on public.symptom_logs;
create policy "Users can delete their own symptoms"
  on public.symptom_logs for delete using (auth.uid() = user_id);
