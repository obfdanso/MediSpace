-- Run once in the Supabase SQL editor. Safe to run again.

-- Payment records outlive a deleted account, without a link to the person
alter table public.payments alter column user_id drop not null;
alter table public.payments drop constraint if exists payments_user_id_fkey;
alter table public.payments add constraint payments_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- Lets people include their own message counts when they download their data
drop policy if exists "Users can view their own usage" on public.daily_usage;
create policy "Users can view their own usage"
  on public.daily_usage for select
  using (auth.uid() = user_id);
