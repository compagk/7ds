-- Homebrew: items and abilities a Dungeon Master writes, and handing them to player characters.
-- Creatures and NPCs a DM writes stay in public.monsters (the campaign bestiary), so fights and the
-- GM screen use them directly; they can be put on a character sheet too, as companions.
--
-- Only DMs can read these tables. A player sees a piece of homebrew only as the copy on their own
-- sheet (characters.data.homebrew), written by homebrew_give without the GM's notes. When the DM
-- edits the original, the copies follow. What a player does with it (uses spent, worn or not) is
-- kept apart under characters.data.hbState, so the two never overwrite each other.
-- Safe to run again.

create table if not exists public.homebrew (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  kind text not null check (kind in ('item', 'unbound', 'godshard')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 40000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists homebrew_idx on public.homebrew(campaign_id, kind);
drop trigger if exists homebrew_touch on public.homebrew;
create trigger homebrew_touch before update on public.homebrew for each row execute function public.touch_updated_at();

alter table public.homebrew enable row level security;
drop policy if exists "homebrew: gm" on public.homebrew;
create policy "homebrew: gm" on public.homebrew for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
revoke all on public.homebrew from anon;
grant select, insert, update, delete on public.homebrew to authenticated;
grant all on public.homebrew to service_role;

-- The copy that goes on a sheet: everything but the GM's notes. A creature goes by the name players know.
create or replace function public.homebrew_copy(p_id uuid, p_campaign uuid, p_kind text, p_name text, p_data jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (p_data - 'secret' - 'public_name' - 'source' - 'kind') || jsonb_build_object('id', p_id, 'cid', p_campaign, 'kind', p_kind,
    'name', case when p_kind = 'companion' then coalesce(nullif(btrim(p_data->>'public_name'), ''), p_name) else p_name end);
$$;

-- Says exactly which players' characters have this piece of homebrew: it is added to those who do
-- not have it yet and taken from everyone else in the campaign. Returns how many have it now.
create or replace function public.homebrew_give(p_id uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare cid uuid; entry jsonb; nm text; r record; mine jsonb; has boolean; want boolean; n int := 0; given text[] := '{}'; taken text[] := '{}';
begin
  select h.campaign_id, h.name, public.homebrew_copy(h.id, h.campaign_id, h.kind, h.name, h.data) into cid, nm, entry from public.homebrew h where h.id = p_id;
  if cid is null then
    select m.campaign_id, m.name, public.homebrew_copy(m.id, m.campaign_id, 'companion', m.name, m.data) into cid, nm, entry from public.monsters m where m.id = p_id;
  end if;
  if cid is null or not public.is_gm(cid) then raise exception 'Only the Dungeon Master can do that'; end if;
  for r in select c.owner, c.id, c.data from public.campaign_members m join public.characters c on c.owner = m.user_id and c.id = m.char_id
           where m.campaign_id = cid and m.status = 'active' order by c.owner, c.id for update of c loop
    mine := case when jsonb_typeof(r.data->'homebrew') = 'array' then r.data->'homebrew' else '[]'::jsonb end;
    has := mine @> jsonb_build_array(jsonb_build_object('id', p_id));
    want := r.owner = any(coalesce(p_users, '{}'));
    if want then n := n + 1; end if;
    continue when has = want;
    perform set_config('sevends.reason', left(case when want then 'Given: ' else 'Taken back: ' end || nm, 200), true);
    update public.characters set updated_at = now(), data = jsonb_set(r.data, '{homebrew}', case
      when want then mine || jsonb_build_array(entry)
      else (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from jsonb_array_elements(mine) with ordinality t(x, o) where x->>'id' is distinct from p_id::text) end)
      where owner = r.owner and id = r.id;
    if want then given := given || coalesce(r.data->>'name', 'a sailor'); else taken := taken || coalesce(r.data->>'name', 'a sailor'); end if;
  end loop;
  perform set_config('sevends.reason', '', true);
  if given <> '{}' then perform public.log_activity(cid, 'homebrew', left(nm || ' given to ' || array_to_string(given, ', '), 300), true); end if;
  if taken <> '{}' then perform public.log_activity(cid, 'homebrew', left(nm || ' taken from ' || array_to_string(taken, ', '), 300), true); end if;
  return n;
end $$;

-- An edit reaches the sheets that carry it.
create or replace function public.homebrew_edited() returns trigger
language plpgsql security definer set search_path = '' as $$
declare entry jsonb; k text := 'companion';
begin
  if new.data is not distinct from old.data and new.name = old.name then return null; end if;
  if tg_table_name = 'homebrew' then k := to_jsonb(new)->>'kind'; end if;
  entry := public.homebrew_copy(new.id, new.campaign_id, k, new.name, new.data);
  perform set_config('sevends.reason', left('Homebrew edited: ' || new.name, 200), true);
  update public.characters c set updated_at = now(), data = jsonb_set(c.data, '{homebrew}',
      (select jsonb_agg(case when x->>'id' = new.id::text then entry else x end order by o) from jsonb_array_elements(c.data->'homebrew') with ordinality t(x, o)))
    from public.campaign_members m
    where m.campaign_id = new.campaign_id and m.status = 'active' and c.owner = m.user_id and c.id = m.char_id
      and c.data->'homebrew' @> jsonb_build_array(jsonb_build_object('id', new.id));
  perform set_config('sevends.reason', '', true);
  return null;
end $$;
drop trigger if exists homebrew_edited on public.homebrew;
create trigger homebrew_edited after update on public.homebrew for each row execute function public.homebrew_edited();
drop trigger if exists monsters_edited on public.monsters;
create trigger monsters_edited after update on public.monsters for each row execute function public.homebrew_edited();

revoke all on function public.homebrew_copy(uuid, uuid, text, text, jsonb), public.homebrew_give(uuid, uuid[]), public.homebrew_edited() from public, anon, authenticated;
grant execute on function public.homebrew_give(uuid, uuid[]) to authenticated;
