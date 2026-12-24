-- Run once in the Supabase SQL editor. Safe to run again.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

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
