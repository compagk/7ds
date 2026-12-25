-- The books and adventures belong to the site's owner.
-- Before this, running any campaign was enough to read the GM books, and creating a campaign is open to
-- everyone. Now the GM books, the published adventures and their pictures open only for platform
-- administrators and for people an administrator has let in by name. Player books open for them, and for the
-- players of campaigns they own. Anyone can still run a campaign with their own material.
-- Safe to run more than once. Run it again after re-running library.sql or tabletop.sql, which hold the older rules.

create table if not exists public.library_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid default auth.uid() references auth.users(id) on delete set null,
  granted_at timestamptz not null default now()
);
alter table public.library_access enable row level security;
revoke all on public.library_access from anon, authenticated; -- read and changed only through the functions below

create or replace function public.holds_library(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = p_user) or exists (select 1 from public.library_access where user_id = p_user);
$$;
create or replace function public.has_library() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.holds_library(auth.uid());
$$;

create or replace function public.can_read_doc(d text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.library_docs x where x.doc = d) and (public.has_library()
    or (exists (select 1 from public.library_docs x where x.doc = d and x.audience = 'player')
        and exists (select 1 from public.campaign_members m join public.campaigns c on c.id = m.campaign_id
                    where m.user_id = auth.uid() and m.status = 'active' and public.holds_library(c.owner))));
$$;

drop policy if exists "library docs: read" on public.library_docs;
create policy "library docs: read" on public.library_docs for select to authenticated using (public.can_read_doc(doc));
drop policy if exists "library adventure: gms" on public.library_adventure;
drop policy if exists "library adventure: read" on public.library_adventure;
create policy "library adventure: read" on public.library_adventure for select to authenticated using ((select public.has_library()));

create or replace function public.library_adventures() returns table (doc text, title text, summary text, scenes bigint)
language sql stable security definer set search_path = '' as $$
  select d.doc, d.title, d.summary, (select count(*) from public.library_adventure a where a.doc = d.doc and a.kind = 'scene')
  from public.library_docs d where d.kind = 'adventure' and public.has_library() order by d.sort, d.title;
$$;

-- A book picture opens for players once it is shared or on the table, but only in a campaign whose owner may
-- use the books. Otherwise anyone could name a picture in a handout of their own and so unlock it.
create or replace function public.lib_shared(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.handouts h join public.campaigns c on c.id = h.campaign_id
                 where h.file_path = 'lib:' || path and h.audience <> 'gm' and public.holds_library(c.owner)
                 and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id join public.campaigns c on c.id = b.campaign_id
                 where b.map_path = 'lib:' || path and public.holds_library(c.owner) and public.is_member(b.campaign_id));
$$;

-- Loading a published adventure copies all of it, so it needs the same right as reading it.
create or replace function public.import_adventure(p_campaign uuid, p_doc text) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; base int;
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  if not public.has_library() then raise exception 'That adventure is not installed'; end if;
  create temp table if not exists _map (old text primary key, new uuid) on commit drop;
  delete from _map where true;
  insert into _map select id, gen_random_uuid() from public.library_adventure where doc = p_doc;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'That adventure is not installed'; end if;
  select coalesce(max(sort) + 1, 0) into base from public.adventure_nodes where campaign_id = p_campaign and parent_id is null;
  insert into public.adventure_nodes (id, campaign_id, parent_id, kind, title, sort, content)
  select m.new, p_campaign, pm.new, a.kind, a.title, case when a.parent is null then a.sort + base else a.sort end,
         case when jsonb_typeof(a.content->'decisions') = 'array' then jsonb_set(a.content, '{decisions}', (
           select coalesce(jsonb_agg(case when d ? 'next' then jsonb_set(d, '{next}', coalesce(to_jsonb((select x.new from _map x where x.old = d->>'next')), 'null'::jsonb)) else d end), '[]'::jsonb)
           from jsonb_array_elements(a.content->'decisions') d)) else a.content end
  from public.library_adventure a join _map m on m.old = a.id left join _map pm on pm.old = a.parent
  where a.doc = p_doc
  order by (a.kind = 'adventure') desc, (a.kind = 'chapter') desc, (a.kind = 'location') desc;
  perform public.log_activity(p_campaign, 'adventure', 'Loaded the adventure ' || (select title from public.library_docs where doc = p_doc), true);
  return n;
end $$;

-- Who may open the books, for the Administration page.
create or replace function public.admin_library_people() returns table (user_id uuid, name text, email text, runs bigint, admin boolean, holds boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query select u.id, coalesce(p.display_name, ''), u.email::text,
      (select count(*) from public.campaign_members m where m.user_id = u.id and m.role = 'gm' and m.status = 'active'),
      exists (select 1 from public.platform_admins a where a.user_id = u.id), public.holds_library(u.id)
    from auth.users u left join public.profiles p on p.id = u.id order by 5 desc, 6 desc, 2;
end $$;
create or replace function public.admin_library_grant(p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_on then insert into public.library_access (user_id) values (p_user) on conflict (user_id) do nothing;
  else delete from public.library_access where user_id = p_user; end if;
end $$;

drop function if exists public.is_any_gm();

revoke execute on function public.holds_library(uuid), public.has_library(), public.can_read_doc(text), public.library_adventures(), public.lib_shared(text), public.import_adventure(uuid, text),
  public.admin_library_people(), public.admin_library_grant(uuid, boolean) from public, anon;
revoke execute on function public.holds_library(uuid) from authenticated;
grant execute on function public.has_library(), public.can_read_doc(text), public.library_adventures(), public.lib_shared(text), public.import_adventure(uuid, text),
  public.admin_library_people(), public.admin_library_grant(uuid, boolean) to authenticated;
