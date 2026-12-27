-- Cards handed to players: the DM gives a card (an item, a creature, a person, an ability, a Godshard or plain
-- gear), the player reads it on the campaign site and adds it to their character sheet themselves.
-- A row of card_hands is one card in one player's hand. card holds only what that player may read; it is
-- written by hand_card, without the GM's notes. Nobody writes the table directly.
--   kind   piece  a row of homebrew or monsters (ref). On the sheet it is the same copy homebrew_give makes.
--          relic  a Godshard as a whole. On the sheet it fills in the Godshard tab, which binds them to it.
--          gear   counted things such as potions. On the sheet they are lines of gear.
--   plain  a creature or person without its numbers. Its copy on the sheet has the hand's own id.
--   status new (not looked at yet), seen, added
-- Safe to run again. Run it after 20261227050000_creature_pictures.sql.
create table if not exists public.card_hands (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('piece', 'relic', 'gear')),
  ref uuid,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  card jsonb not null check (jsonb_typeof(card) = 'object' and octet_length(card::text) <= 40000),
  can_add boolean not null default true,
  plain boolean not null default false,
  status text not null default 'new' check (status in ('new', 'seen', 'added')),
  char_id text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists card_hands_idx on public.card_hands(campaign_id, user_id, created_at desc);
create index if not exists card_hands_ref_idx on public.card_hands(ref);
create index if not exists card_hands_user_idx on public.card_hands(user_id);
alter table public.card_hands enable row level security;
drop policy if exists "card hands: read" on public.card_hands;
create policy "card hands: read" on public.card_hands for select using (public.is_gm(campaign_id) or (user_id = (select auth.uid()) and public.is_member(campaign_id)));
revoke all on public.card_hands from anon, authenticated;
grant select on public.card_hands to authenticated;
grant all on public.card_hands to service_role;

create or replace function public.card_plain(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select p - array['ac', 'hp', 'cr', 'init', 'speed', 'scores', 'extras', 'body', 'text', 'abilities'];
$$;

-- Puts a card in the hands of these players. For a piece, p_ref names the row and p_card is not used.
-- A piece that is on the player's sheet already is not given twice. Returns how many got it.
create or replace function public.hand_card(p_campaign uuid, p_users uuid[], p_kind text, p_ref uuid default null, p_name text default '', p_card jsonb default '{}', p_add boolean default true, p_plain boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare entry jsonb; held jsonb; nm text; u uuid; n int := 0; stat boolean := false; names text[] := '{}';
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  if p_kind = 'piece' then
    select public.homebrew_copy(h.id, h.campaign_id, h.kind, h.name, h.data) into entry from public.homebrew h where h.id = p_ref and h.campaign_id = p_campaign;
    if entry is null then
      select public.homebrew_copy(m.id, m.campaign_id, 'companion', m.name, m.data) into entry from public.monsters m where m.id = p_ref and m.campaign_id = p_campaign;
      stat := true;
    end if;
    if entry is null then raise exception 'That card is no longer in this campaign'; end if;
    if stat and p_plain then entry := public.card_plain(entry); end if;
    nm := entry->>'name';
  elsif p_kind in ('relic', 'gear') then
    if jsonb_typeof(p_card) is distinct from 'object' then raise exception 'That card is empty'; end if;
    nm := left(btrim(coalesce(p_name, '')), 120); entry := (p_card - 'secret') || jsonb_build_object('name', nm, 'kind', p_kind);
  else raise exception 'Unknown kind of card'; end if;
  foreach u in array coalesce(p_users, '{}') loop
    continue when not exists (select 1 from public.campaign_members where campaign_id = p_campaign and user_id = u and status = 'active' and role = 'player');
    if p_kind = 'piece' then
      select c.data->'homebrew' into held from public.campaign_members m join public.characters c on c.owner = m.user_id and c.id = m.char_id where m.campaign_id = p_campaign and m.user_id = u;
      -- Handed over again before it was added, or after it left the sheet: the newer card takes its place.
      delete from public.card_hands k where k.campaign_id = p_campaign and k.user_id = u and k.ref = p_ref
        and not (k.status = 'added' and coalesce(held, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', case when k.plain then k.id else k.ref end)));
      continue when coalesce(p_add, true) and (coalesce(held, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', p_ref))
        or exists (select 1 from public.card_hands where campaign_id = p_campaign and user_id = u and ref = p_ref));
    end if;
    insert into public.card_hands (campaign_id, user_id, kind, ref, name, card, can_add, plain)
      values (p_campaign, u, p_kind, case when p_kind = 'piece' then p_ref end, nm, entry, coalesce(p_add, true), stat and coalesce(p_plain, false));
    n := n + 1;
    names := names || coalesce((select c.data->>'name' from public.campaign_members m join public.characters c on c.owner = m.user_id and c.id = m.char_id where m.campaign_id = p_campaign and m.user_id = u),
      (select display_name from public.profiles where id = u), 'a player');
  end loop;
  if n > 0 then perform public.log_activity(p_campaign, 'homebrew', left('Card “' || nm || '” handed to ' || array_to_string(names, ', '), 300), true); end if;
  return n;
end $$;

create or replace function public.see_card(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.card_hands set status = 'seen' where id = p_id and user_id = auth.uid() and status = 'new';
$$;

-- The player adds a card in their hand to the character they play in that campaign.
create or replace function public.take_card(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.card_hands; cid text; d jsonb; mine jsonb; gear jsonb; entry jsonb; eid text; i int; found_it boolean := false; g jsonb; num int;
begin
  select * into k from public.card_hands where id = p_id and user_id = auth.uid() for update;
  if k.id is null or not public.is_member(k.campaign_id) then raise exception 'That card is not in your hand any more'; end if;
  if k.status = 'added' then return; end if;
  if not k.can_add then raise exception 'This card is only for reading'; end if;
  select char_id into cid from public.campaign_members where campaign_id = k.campaign_id and user_id = k.user_id and status = 'active';
  select data into d from public.characters where owner = k.user_id and id = cid for update;
  if d is null then raise exception 'Choose your character for this campaign first'; end if;
  perform set_config('sevends.reason', left('Card added: ' || k.name, 200), true);
  if k.kind = 'piece' then
    eid := case when k.plain then k.id else k.ref end; entry := k.card || jsonb_build_object('id', eid);
    mine := case when jsonb_typeof(d->'homebrew') = 'array' then d->'homebrew' else '[]'::jsonb end;
    if not mine @> jsonb_build_array(jsonb_build_object('id', eid)) then d := jsonb_set(d, '{homebrew}', mine || jsonb_build_array(entry)); end if;
    -- They have read the card already, so the sheet need not show it once more.
    d := jsonb_set(d, '{hbState}', case when jsonb_typeof(d->'hbState') = 'object' then d->'hbState' else '{}'::jsonb end);
    d := jsonb_set(d, array['hbState', eid], coalesce(d->'hbState'->eid, '{}'::jsonb) || '{"seen": 1}'::jsonb);
  elsif k.kind = 'relic' then
    if coalesce((select settings->>'game' from public.campaigns where id = k.campaign_id), '7ds') <> '7ds' then raise exception 'Only a 7 Deadly Seas character can bind a Godshard'; end if;
    if (select settings->>'godshards' from public.campaigns where id = k.campaign_id) = 'false' then raise exception 'Godshards are not used in this campaign'; end if;
    if coalesce(nullif(d->>'level', '')::numeric, 1) < 3 then raise exception 'Binding a Godshard needs level 3'; end if;
    if d->'godshard'->>'bound' = 'true' then raise exception 'Your character is bound to a Godshard already'; end if;
    g := case when jsonb_typeof(d->'godshard') = 'object' then d->'godshard' else '{}'::jsonb end;
    g := jsonb_build_object('ability', 'WIS', 'form', '') || g || jsonb_build_object('bound', true, 'relic', k.name, 'domain', coalesce(k.card->>'domain', ''), 'rank', 1,
      'techs', case when jsonb_typeof(k.card->'techs') = 'array' then k.card->'techs' else '[]'::jsonb end);
    d := d || jsonb_build_object('godshard', g, 'reserve', 4);
  else
    gear := case when jsonb_typeof(d->'gear') = 'array' then d->'gear' else '[]'::jsonb end;
    num := case when k.card->>'qty' ~ '^\d{1,4}$' then greatest(1, (k.card->>'qty')::int) else 1 end;
    for i in 0 .. jsonb_array_length(gear) - 1 loop
      if gear->i->>'item' = k.name then
        gear := jsonb_set(gear, array[i::text, 'qty'], to_jsonb(coalesce(nullif(gear->i->>'qty', '')::numeric, 0) + num)); found_it := true; exit;
      end if;
    end loop;
    if not found_it then gear := gear || jsonb_build_object('item', k.name, 'qty', num, 'uses', '', 'loc', 'Pack', 'note', left(coalesce(k.card->>'text', ''), 300)); end if;
    d := jsonb_set(d, '{gear}', gear);
  end if;
  update public.characters set data = d, updated_at = now() where owner = k.user_id and id = cid;
  update public.card_hands set status = 'added', char_id = cid, done_at = now() where id = k.id;
  perform set_config('sevends.reason', '', true);
  perform public.log_activity(k.campaign_id, 'homebrew', left(coalesce(d->>'name', 'A sailor') || ' added the card “' || k.name || '”', 300), true);
end $$;

-- The DM takes a card back. What a piece put on the sheet goes with it; gear and a bond stay, since they
-- may have been used or changed by then.
create or replace function public.take_back_card(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.card_hands; eid text;
begin
  select * into k from public.card_hands where id = p_id for update;
  if k.id is null or not public.is_gm(k.campaign_id) then raise exception 'Only the Dungeon Master can do that'; end if;
  if k.kind = 'piece' and k.status = 'added' then
    eid := case when k.plain then k.id else k.ref end;
    perform set_config('sevends.reason', left('Taken back: ' || k.name, 200), true);
    update public.characters c set updated_at = now(), data = jsonb_set(c.data, '{homebrew}',
        (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from jsonb_array_elements(c.data->'homebrew') with ordinality t(x, o) where x->>'id' is distinct from eid))
      where c.owner = k.user_id and c.id = k.char_id and c.data->'homebrew' @> jsonb_build_array(jsonb_build_object('id', eid));
    perform set_config('sevends.reason', '', true);
  end if;
  delete from public.card_hands where id = k.id;
end $$;

-- An edit of a piece (a better picture, a corrected number) also reaches the cards in players' hands and the
-- copies without numbers. The sheets that carry the piece itself are kept current by homebrew_edited.
create or replace function public.cards_edited() returns trigger
language plpgsql security definer set search_path = '' as $$
declare entry jsonb; k text := 'companion'; r record;
begin
  if new.data is not distinct from old.data and new.name = old.name then return null; end if;
  if tg_table_name = 'homebrew' then k := to_jsonb(new)->>'kind'; end if;
  entry := public.homebrew_copy(new.id, new.campaign_id, k, new.name, new.data);
  update public.card_hands h set name = entry->>'name', card = case when h.plain then public.card_plain(entry) else entry end where h.ref = new.id and h.kind = 'piece';
  for r in select * from public.card_hands h where h.ref = new.id and h.plain and h.status = 'added' loop
    perform set_config('sevends.reason', left('Card edited: ' || new.name, 200), true);
    update public.characters c set updated_at = now(), data = jsonb_set(c.data, '{homebrew}',
        (select jsonb_agg(case when x->>'id' = r.id::text then r.card || jsonb_build_object('id', r.id) else x end order by o) from jsonb_array_elements(c.data->'homebrew') with ordinality t(x, o)))
      where c.owner = r.user_id and c.id = r.char_id and c.data->'homebrew' @> jsonb_build_array(jsonb_build_object('id', r.id));
  end loop;
  perform set_config('sevends.reason', '', true);
  return null;
end $$;
drop trigger if exists homebrew_cards_edited on public.homebrew;
create trigger homebrew_cards_edited after update on public.homebrew for each row execute function public.cards_edited();
drop trigger if exists monsters_cards_edited on public.monsters;
create trigger monsters_cards_edited after update on public.monsters for each row execute function public.cards_edited();

revoke all on function public.card_plain(jsonb), public.hand_card(uuid, uuid[], text, uuid, text, jsonb, boolean, boolean), public.see_card(uuid), public.take_card(uuid),
  public.take_back_card(uuid), public.cards_edited() from public, anon, authenticated;
grant execute on function public.hand_card(uuid, uuid[], text, uuid, text, jsonb, boolean, boolean), public.see_card(uuid), public.take_card(uuid), public.take_back_card(uuid) to authenticated;

-- A player may open the picture of a card in their hand. The rest of can_read_file is as it was in
-- 20261227050000_creature_pictures.sql.
create or replace function public.can_read_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(path, '/', 2) = 'shared' then public.is_member(public.storage_cid(path))
    when split_part(path, '/', 2) = 'gm' then public.is_gm(public.storage_cid(path))
      or exists (select 1 from public.handouts h where h.file_path = path and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where b.map_path = path and b.campaign_id = public.storage_cid(path) and public.is_member(b.campaign_id))
      or exists (select 1 from public.vtt_models m where m.path = path and m.campaign_id = public.storage_cid(path) and public.vtt_model_in_play(m.id))
      or exists (select 1 from public.homebrew h join public.characters c on c.owner = (select auth.uid())
                   and c.data->'homebrew' @> jsonb_build_array(jsonb_build_object('id', h.id))
                 where h.campaign_id = public.storage_cid(path) and h.data->>'pic' = path)
      or exists (select 1 from public.monsters h join public.characters c on c.owner = (select auth.uid())
                   and c.data->'homebrew' @> jsonb_build_array(jsonb_build_object('id', h.id))
                 where h.campaign_id = public.storage_cid(path) and h.data->>'pic' = path)
      or exists (select 1 from public.card_hands k where k.user_id = (select auth.uid()) and k.campaign_id = public.storage_cid(path)
                   and k.card->>'pic' = path and public.is_member(k.campaign_id))
    else false end;
$$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'card_hands') then
    alter publication supabase_realtime add table public.card_hands;
  end if;
end $$;
