-- Run once in the Supabase SQL editor. Safe to run again.

create extension if not exists pg_cron;

-- Visitors' IP addresses and random IDs are only needed for the day they were counted.
-- Runs every night at 00:30 UTC. Signed-in counts stay: refunds depend on them.
select cron.schedule('delete-visitor-addresses', '30 0 * * *', $$
  delete from public.daily_usage where user_id is null and date < (now() at time zone 'utc')::date;
$$);
