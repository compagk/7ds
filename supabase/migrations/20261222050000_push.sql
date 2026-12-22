-- Phone and closed-browser alerts (Web Push).
-- Each browser that turns on "Alert me when I'm in another app" stores its push address here. When a
-- chat or private message is posted, a trigger hands the message and the addresses of the people who
-- may read it to the "push" Edge Function, which encrypts it for each browser and sends it. The
-- function's address and a shared key live in Vault ('push_url', 'push_hook_secret'); until both are
-- set, nothing is sent. A failure here never stops a message from being posted.

create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subs (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint like 'https://%'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subs(user_id);
alter table public.push_subs enable row level security;
-- No direct access: browsers go through the two functions below.
revoke all on public.push_subs from anon, authenticated;
grant select, delete on public.push_subs to service_role;

-- A browser's address belongs to whoever is signed in there now (someone else may have used it before).
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from public.push_subs where endpoint = p_endpoint;
  insert into public.push_subs (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth);
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subs where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke all on function public.push_subscribe(text, text, text) from public, anon;
revoke all on function public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text) to authenticated;
grant execute on function public.push_unsubscribe(text) to authenticated;

create or replace function public.push_fanout() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text; v_key text; v_subs jsonb; v_who text; v_camp text; v_title text; v_route text; v_kind text; v_id uuid; v_ch record;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'push_hook_secret';
  if v_url is null or v_key is null then return null; end if;
  select name into v_camp from public.campaigns where id = new.campaign_id;
  select nullif(display_name, '') into v_who from public.profiles where id = new.author;
  if tg_table_name = 'messages' then
    select key, name into v_ch from public.channels where id = new.channel_id;
    if v_ch.key = 'dice' or new.author is null then return null; end if;
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb) into v_subs
      from public.push_subs s join public.campaign_members m on m.user_id = s.user_id
     where m.campaign_id = new.campaign_id and m.status = 'active' and s.user_id <> new.author;
    v_who := coalesce(new.as_name, v_who, 'Someone');
    v_title := v_who || ' in #' || v_ch.name;
    v_kind := 'ch'; v_id := new.channel_id; v_route := '#/c/' || new.campaign_id || '/chat/' || new.channel_id;
  else
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb) into v_subs
      from public.push_subs s join public.dm_members d on d.user_id = s.user_id
     where d.thread_id = new.thread_id and s.user_id <> new.author;
    v_title := '✉️ ' || coalesce(v_who, 'Someone') || ' (private)';
    v_kind := 'dm'; v_id := new.thread_id; v_route := '#/c/' || new.campaign_id || '/messages/' || new.thread_id;
  end if;
  if jsonb_array_length(v_subs) = 0 then return null; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('subs', v_subs, 'msg', jsonb_build_object(
      'title', v_title,
      'body', coalesce(v_camp || ': ', '') || coalesce(nullif(left(new.body, 160), ''), '📷 Picture'),
      'tag', '7ds-' || v_id, 'route', v_route, 'kind', v_kind, 'id', v_id)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-key', v_key),
    timeout_milliseconds := 8000);
  return null;
exception when others then
  return null; -- (alerts are a nicety; the message itself is already saved)
end $$;
revoke all on function public.push_fanout() from public, anon, authenticated;

-- The push function's keys, from Vault (service role only).
create or replace function public.push_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb) from vault.decrypted_secrets
   where name in ('push_hook_secret', 'push_vapid_public', 'push_vapid_private', 'push_vapid_subject');
$$;
revoke all on function public.push_config() from public, anon, authenticated;
grant execute on function public.push_config() to service_role;

drop trigger if exists push_messages on public.messages;
create trigger push_messages after insert on public.messages for each row execute function public.push_fanout();
drop trigger if exists push_dm_messages on public.dm_messages;
create trigger push_dm_messages after insert on public.dm_messages for each row execute function public.push_fanout();
