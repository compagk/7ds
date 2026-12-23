-- Add people to a private conversation after it was started.
-- Only the person who started the conversation can do it (Dungeon Master or player alike), and only
-- with people in the same campaign. Someone added reads what is written from then on, never what was
-- said before. A line in the conversation tells everyone in it who joined.
-- Idempotent.

create or replace function public.dm_add(p_thread uuid, p_users uuid[]) returns public.dm_messages
language plpgsql security definer set search_path = '' as $$
declare th public.dm_threads; fresh uuid[]; names text; msg public.dm_messages;
begin
  -- (the lock keeps two adds at the same moment from announcing the same person twice)
  select * into th from public.dm_threads where id = p_thread and public.in_dm(id) for update;
  if not found then raise exception 'Conversation not found'; end if;
  if th.created_by <> auth.uid() then raise exception 'Only the person who started this conversation can add people'; end if;
  fresh := array(select distinct x from unnest(p_users) x where x is not null
                 and not exists (select 1 from public.dm_members d where d.thread_id = th.id and d.user_id = x));
  if cardinality(fresh) = 0 then raise exception 'Choose who to add'; end if;
  if exists (select 1 from unnest(fresh) x where not exists (
      select 1 from public.campaign_members m where m.campaign_id = th.campaign_id and m.user_id = x and m.status = 'active')) then
    raise exception 'Everyone in a private conversation must be in this campaign';
  end if;
  -- Everything up to this moment stays unreadable to them; the line below is their first message.
  insert into public.dm_members (thread_id, user_id, cleared_at, last_read_at)
    select th.id, x, now() - interval '1 microsecond', now() - interval '1 microsecond' from unnest(fresh) x;
  select string_agg(coalesce(nullif(coalesce(ch.data->>'name', ch.name), '') || ' (' || p.display_name || ')', p.display_name), ', ' order by p.display_name)
    into names
    from public.campaign_members m
    join public.profiles p on p.id = m.user_id
    left join public.characters ch on ch.owner = m.user_id and ch.id = m.char_id
   where m.campaign_id = th.campaign_id and m.user_id = any(fresh);
  insert into public.dm_messages (thread_id, campaign_id, body)
    values (th.id, th.campaign_id, '➕ Added ' || left(names, 3000) || ' to this conversation. New people can read messages from here on, not earlier ones.')
    returning * into msg;
  return msg;
end $$;
revoke all on function public.dm_add(uuid, uuid[]) from public, anon;
grant execute on function public.dm_add(uuid, uuid[]) to authenticated;
