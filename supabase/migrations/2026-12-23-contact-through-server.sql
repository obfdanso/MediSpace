-- Run once in the Supabase SQL editor. Safe to run again.

-- Contact messages now go through the server (api/contact), which blocks spam,
-- so the browser may no longer write to the table directly
drop policy if exists "Anyone can send a contact message" on public.contact_messages;
revoke insert on public.contact_messages from anon, authenticated;
