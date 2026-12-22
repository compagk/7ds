-- Delete a private conversation for yourself only.
-- The other people in it keep it, untouched. For the person who deleted it, the conversation
-- leaves their list and its earlier messages stop being readable to them. If anyone writes in it
-- again, it comes back to their list showing only the messages written after they deleted it.
-- Idempotent.

alter table public.dm_members add column if not exists cleared_at timestamptz not null default '-infinity';
alter table public.dm_members add column if not exists hidden boolean not null default false;

-- Messages someone deleted their copy of are no longer readable to them.
create or replace function public.dm_visible(t uuid, at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dm_members d join public.dm_threads th on th.id = d.thread_id
                 where d.thread_id = t and d.user_id = auth.uid() and public.is_member(th.campaign_id) and at > d.cleared_at);
$$;
drop policy if exists "dm messages: participants read" on public.dm_messages;
create policy "dm messages: participants read" on public.dm_messages for select using (public.dm_visible(thread_id, created_at));

create or replace function public.dm_delete(p_thread uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.dm_members set cleared_at = now(), last_read_at = greatest(last_read_at, now()), hidden = true
   where thread_id = p_thread and user_id = auth.uid();
  if not found then raise exception 'Conversation not found'; end if;
end $$;
revoke all on function public.dm_delete(uuid) from public, anon;
grant execute on function public.dm_delete(uuid) to authenticated;
revoke all on function public.dm_visible(uuid, timestamptz) from public, anon;
grant execute on function public.dm_visible(uuid, timestamptz) to authenticated;

-- A new message brings the conversation back for everyone in it.
create or replace function public.dm_message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select campaign_id from public.dm_threads where id = new.thread_id) is distinct from new.campaign_id then raise exception 'Wrong campaign'; end if;
  new.author := auth.uid(); new.created_at := now();
  update public.dm_threads set last_message_at = now() where id = new.thread_id;
  update public.dm_members set last_read_at = now() where thread_id = new.thread_id and user_id = auth.uid();
  update public.dm_members set hidden = false where thread_id = new.thread_id and hidden;
  return new;
end $$;

-- Starting a conversation with the same people again reopens the one you deleted (still empty for you).
create or replace function public.start_dm(p_campaign uuid, p_users uuid[], p_title text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid; u uuid; everyone uuid[];
begin
  if not public.is_member(p_campaign) then raise exception 'You are not in this campaign'; end if;
  everyone := array(select distinct x from unnest(p_users || auth.uid()) x where x is not null);
  if array_length(everyone, 1) < 2 then raise exception 'Choose who to message'; end if;
  foreach u in array everyone loop
    if not exists (select 1 from public.campaign_members where campaign_id = p_campaign and user_id = u and status = 'active') then
      raise exception 'Everyone in a private conversation must be in this campaign';
    end if;
  end loop;
  -- reuse an existing untitled conversation with exactly these people
  if coalesce(p_title, '') = '' then
    select th.id into t from public.dm_threads th where th.campaign_id = p_campaign and th.title = ''
      and (select array_agg(user_id order by user_id) from public.dm_members where thread_id = th.id) = (select array_agg(x order by x) from unnest(everyone) x)
    limit 1;
    if t is not null then
      update public.dm_members set hidden = false where thread_id = t and user_id = auth.uid();
      return t;
    end if;
  end if;
  insert into public.dm_threads (campaign_id, created_by, title) values (p_campaign, auth.uid(), left(coalesce(p_title, ''), 120)) returning id into t;
  insert into public.dm_members (thread_id, user_id) select t, x from unnest(everyone) x;
  return t;
end $$;

-- People may only mark their own conversations read directly; deleting goes through dm_delete.
revoke insert, update, delete on public.dm_members from anon, authenticated;
grant select, update (last_read_at) on public.dm_members to authenticated;
