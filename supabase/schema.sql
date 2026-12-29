-- ============================================================
-- MediSpace Supabase Schema
-- Run this in your Supabase SQL Editor
-- ============================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ── Profiles ──────────────────────────────────────────────────────────────────
-- Extends auth.users with app-specific data
create table if not exists public.profiles (
  id                    uuid references auth.users(id) on delete cascade primary key,
  full_name             text,
  onboarding_completed  boolean not null default false,
  tier                  text not null default 'free' check (tier in ('free', 'premium')),
  created_at            timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Users may edit their name and onboarding flag, but not their plan.
-- The plan is only changed by the server (api/billing) with the secret key.
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, full_name, onboarding_completed) on public.profiles to authenticated;
grant update (id, full_name, onboarding_completed) on public.profiles to authenticated;

create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Auto-create profile on sign up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', null)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ── Health Profiles ───────────────────────────────────────────────────────────
create table if not exists public.health_profiles (
  id                    uuid default uuid_generate_v4() primary key,
  user_id               uuid references auth.users(id) on delete cascade not null unique,
  date_of_birth         date,
  gender                text check (gender in ('male', 'female', 'non_binary', 'prefer_not_to_say')),
  height_cm             numeric(5, 1),
  weight_kg             numeric(5, 1),
  blood_type            text check (blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown')),
  existing_conditions   text[] not null default '{}',
  allergies             text[] not null default '{}',
  current_medications   text[] not null default '{}',
  smoking_status        text check (smoking_status in ('never', 'former', 'occasional', 'daily')),
  alcohol_consumption   text check (alcohol_consumption in ('never', 'rarely', 'moderate', 'frequent')),
  exercise_frequency    text check (exercise_frequency in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  primary_health_goal   text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

alter table public.health_profiles enable row level security;

create policy "Users can view their own health profile"
  on public.health_profiles for select
  using (auth.uid() = user_id);

create policy "Users can insert their own health profile"
  on public.health_profiles for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own health profile"
  on public.health_profiles for update
  using (auth.uid() = user_id);

-- ── Conversations ─────────────────────────────────────────────────────────────
create table if not exists public.conversations (
  id          uuid default uuid_generate_v4() primary key,
  user_id     uuid references auth.users(id) on delete cascade not null,
  title       text not null default 'New Conversation',
  topic       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.conversations enable row level security;

create policy "Users can manage their own conversations"
  on public.conversations for all
  using (auth.uid() = user_id);

-- ── Messages ──────────────────────────────────────────────────────────────────
create table if not exists public.messages (
  id                uuid default uuid_generate_v4() primary key,
  conversation_id   uuid references public.conversations(id) on delete cascade not null,
  role              text not null check (role in ('user', 'assistant')),
  content           text not null,
  created_at        timestamptz not null default now()
);

alter table public.messages enable row level security;

create policy "Users can manage messages in their conversations"
  on public.messages for all
  using (
    auth.uid() = (
      select user_id from public.conversations
      where id = conversation_id
    )
  );

create index if not exists idx_conversations_user_updated on public.conversations (user_id, updated_at desc);
create index if not exists idx_messages_conversation_created on public.messages (conversation_id, created_at);

-- ── Daily usage (message limits) ──────────────────────────────────────────────
-- Only the server writes to this table, using the secret key.
create table if not exists public.daily_usage (
  id             uuid        default gen_random_uuid() primary key,
  user_id        uuid        references auth.users(id) on delete cascade,
  ip_address     text,
  date           date        not null default current_date,
  message_count  integer     not null default 0,
  updated_at     timestamptz default now(),
  constraint uq_user_date unique (user_id, date),
  constraint uq_ip_date   unique (ip_address, date),
  constraint chk_identity check (user_id is not null or ip_address is not null)
);

alter table public.daily_usage enable row level security;
-- Read-only for the browser, so nobody can reset their own limit
drop policy if exists "Users can view their own usage" on public.daily_usage;
create policy "Users can view their own usage"
  on public.daily_usage for select
  using (auth.uid() = user_id);

-- Claims one message from today's allowance in a single atomic step.
-- Returns the new count, or null when the limit is already reached.
create or replace function public.try_use_message(p_user_id uuid, p_ip text, p_date date, p_limit integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if p_user_id is not null then
    insert into daily_usage (user_id, ip_address, date, message_count)
      values (p_user_id, null, p_date, 1)
    on conflict (user_id, date)
    do update set message_count = daily_usage.message_count + 1, updated_at = now()
      where daily_usage.message_count < p_limit
    returning message_count into v_count;
  else
    insert into daily_usage (user_id, ip_address, date, message_count)
      values (null, p_ip, p_date, 1)
    on conflict (ip_address, date)
    do update set message_count = daily_usage.message_count + 1, updated_at = now()
      where daily_usage.message_count < p_limit
    returning message_count into v_count;
  end if;
  return v_count;
end;
$$;

-- Gives a message back when the AI call fails after it was claimed
create or replace function public.refund_message(p_user_id uuid, p_ip text, p_date date)
returns void language plpgsql security definer set search_path = public as $$
begin
  update daily_usage
     set message_count = greatest(message_count - 1, 0), updated_at = now()
   where date = p_date
     and ((p_user_id is not null and user_id = p_user_id)
       or (p_user_id is null and user_id is null and ip_address = p_ip));
end;
$$;

-- Only the server may call these
revoke execute on function public.try_use_message(uuid, text, date, integer) from public, anon, authenticated;
revoke execute on function public.refund_message(uuid, text, date) from public, anon, authenticated;
grant execute on function public.try_use_message(uuid, text, date, integer) to service_role;
grant execute on function public.refund_message(uuid, text, date) to service_role;

-- ─── Contact messages ────────────────────────────────────────────────────────
-- Written by the server for the public contact form. Nobody can read them
-- through the API, so view them in the Supabase dashboard.

create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 200),
  email       text not null check (char_length(email) between 3 and 320),
  message     text not null check (char_length(message) between 1 and 5000),
  created_at  timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

-- Contact messages now go through the server (api/contact), which blocks spam,
-- so the browser may no longer write to the table directly
drop policy if exists "Anyone can send a contact message" on public.contact_messages;
revoke insert on public.contact_messages from anon, authenticated;

-- ─── Premium payments ────────────────────────────────────────────────────────
-- Premium lasts until this time; empty or in the past means Free
alter table public.profiles add column if not exists premium_until timestamptz;

-- One row per confirmed payment. The reference is Paystack's, so a payment
-- can never be credited twice.
create table if not exists public.payments (
  reference      text        primary key,
  user_id        uuid        references auth.users(id) on delete set null, -- empty once the account is deleted
  amount         integer     not null,              -- in pesewas
  currency       text        not null,
  provider       text        not null default 'paystack',
  premium_until  timestamptz not null,
  created_at     timestamptz not null default now()
);

create index if not exists idx_payments_user on public.payments (user_id, created_at desc);

alter table public.payments enable row level security;

drop policy if exists "Users can view their own payments" on public.payments;
create policy "Users can view their own payments"
  on public.payments for select
  using (auth.uid() = user_id);

-- Credits a confirmed payment: adds p_days of Premium on top of any time left.
-- Returns the new end date. Calling it again with the same reference changes
-- nothing and returns the date from the first time.
create or replace function public.credit_premium(
  p_reference text, p_user_id uuid, p_amount integer, p_currency text, p_days integer
) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_until timestamptz;
begin
  select premium_until into v_until from payments where reference = p_reference;
  if found then return v_until; end if;

  -- A paying user whose profile row never got made gets one now; a deleted
  -- account can't be credited, so say so and let the caller stop retrying
  insert into profiles (id)
    select p_user_id where exists (select 1 from auth.users where id = p_user_id)
  on conflict (id) do nothing;

  -- Lock the profile so two credits for the same user can't overlap
  select greatest(coalesce(premium_until, now()), now()) + make_interval(days => p_days)
    into v_until
    from profiles where id = p_user_id
    for update;
  if v_until is null then
    raise exception 'account_missing: %', p_user_id;
  end if;

  insert into payments (reference, user_id, amount, currency, premium_until)
    values (p_reference, p_user_id, p_amount, p_currency, v_until)
  on conflict (reference) do nothing;

  if not found then
    -- Another request credited this payment first
    select premium_until into v_until from payments where reference = p_reference;
    return v_until;
  end if;

  update profiles set premium_until = v_until, tier = 'premium' where id = p_user_id;
  return v_until;
end;
$$;

revoke execute on function public.credit_premium(text, uuid, integer, text, integer) from public, anon, authenticated;
grant execute on function public.credit_premium(text, uuid, integer, text, integer) to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ─── Visitor addresses ───────────────────────────────────────────────────────
-- Visitors' IP addresses and random IDs are only needed for the day they were counted.
-- Runs every night at 00:30 UTC. Signed-in counts stay: refunds depend on them.
select cron.schedule('delete-visitor-addresses', '30 0 * * *', $$
  delete from public.daily_usage where user_id is null and date < (now() at time zone 'utc')::date;
$$);

-- ─── Medicine reminders ──────────────────────────────────────────────────────
-- One row per medicine and time of day. People add and delete their own;
-- next_at is worked out here and only the server moves it on.
create table if not exists public.medication_reminders (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  medicine       text not null check (char_length(trim(medicine)) between 1 and 100),
  time_of_day    time not null,
  timezone       text not null,
  next_at        timestamptz not null,
  claimed_until  timestamptz,
  created_at     timestamptz not null default now()
);

create index if not exists idx_reminders_next on public.medication_reminders (next_at);
create index if not exists idx_reminders_user on public.medication_reminders (user_id);

alter table public.medication_reminders enable row level security;
revoke all on public.medication_reminders from anon, authenticated;
grant select, delete on public.medication_reminders to authenticated;
grant insert (medicine, time_of_day, timezone) on public.medication_reminders to authenticated;

drop policy if exists "Users can view their own reminders" on public.medication_reminders;
create policy "Users can view their own reminders"
  on public.medication_reminders for select using (auth.uid() = user_id);
drop policy if exists "Users can add their own reminders" on public.medication_reminders;
create policy "Users can add their own reminders"
  on public.medication_reminders for insert with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own reminders" on public.medication_reminders;
create policy "Users can delete their own reminders"
  on public.medication_reminders for delete using (auth.uid() = user_id);

-- The next time a clock in that timezone shows p_time
create or replace function public.next_reminder_at(p_time time, p_timezone text)
returns timestamptz language sql stable set search_path = public as $$
  select ((l.t::date + p_time) + case when l.t::time >= p_time then interval '1 day' else interval '0' end) at time zone p_timezone
  from (select now() at time zone p_timezone as t) l;
$$;

-- Medicines due at the same moment share one email. The free email plan sends
-- 100 a day, so the site stops taking new times at 80 instead of letting
-- reminders go missing; the other 20 are for sign-up and password emails.
create or replace function public.prepare_reminder()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('medication_reminders'));
  new.time_of_day := date_trunc('minute', new.time_of_day);
  new.next_at := next_reminder_at(new.time_of_day, new.timezone);
  if (select count(*) from medication_reminders where user_id = new.user_id) >= 20 then
    raise exception 'reminder_limit';
  end if;
  if not exists (select 1 from medication_reminders
                 where user_id = new.user_id and time_of_day = new.time_of_day and timezone = new.timezone) then
    if (select count(distinct (time_of_day, timezone)) from medication_reminders where user_id = new.user_id) >= 4 then
      raise exception 'reminder_limit';
    end if;
    if (select count(distinct (user_id, time_of_day, timezone)) from medication_reminders) >= 80 then
      raise exception 'reminders_full';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists before_reminder_insert on public.medication_reminders;
create trigger before_reminder_insert
  before insert on public.medication_reminders
  for each row execute function public.prepare_reminder();

-- Hands the server the emails to send now, one row each. They stay due until
-- finish_reminders is called, so a failed send is tried again on the next run.
-- Reminders over an hour late are skipped: a late one could cause a double dose.
create or replace function public.claim_due_reminders()
returns table (ids uuid[], email text, due_at timestamptz, time_of_day time, medicines text[])
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  update medication_reminders
     set next_at = next_reminder_at(time_of_day, timezone), claimed_until = null
   where next_at < now() - interval '1 hour';

  return query
  with claimed as (
    update medication_reminders set claimed_until = now() + interval '4 minutes'
     where next_at <= now() and coalesce(claimed_until, '-infinity') <= now()
    returning *
  )
  select array_agg(c.id order by c.id), u.email::text, c.next_at, c.time_of_day, array_agg(c.medicine order by c.medicine)
    from claimed c join auth.users u on u.id = c.user_id
   where u.email is not null and u.email_confirmed_at is not null
   group by c.user_id, u.email, c.next_at, c.time_of_day;
end;
$$;

create or replace function public.finish_reminders(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update medication_reminders
     set next_at = next_reminder_at(time_of_day, timezone), claimed_until = null
   where id = any(p_ids);
$$;

revoke execute on function public.prepare_reminder() from public, anon, authenticated;
revoke execute on function public.claim_due_reminders() from public, anon, authenticated;
revoke execute on function public.finish_reminders(uuid[]) from public, anon, authenticated;
grant execute on function public.claim_due_reminders() to service_role;
grant execute on function public.finish_reminders(uuid[]) to service_role;
grant select on public.medication_reminders to service_role;

-- Every 5 minutes, wakes the website only if something is due
select cron.schedule('medicine-reminders', '*/5 * * * *', $$
  select net.http_post(url := 'https://medi-space.vercel.app/api/reminders', timeout_milliseconds := 60000)
   where exists (select 1 from public.medication_reminders where next_at <= now());
$$);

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
