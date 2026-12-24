-- Ships at sea: a tabletop board can be open water with ships sailing on it, and a ship battle can be
-- played there. What everyone may know (the look of the sea, the ships in sight, whose turn it is, what
-- has happened) is in sea_boards; what only the DM knows (an enemy's Hull, armor and crew) is in
-- sea_secrets. Players choose what their sailor does, and attach their dice rolls, through sea_order;
-- the DM's browser works out what happens and saves it through sea_save. Nothing existing changes.
-- Safe to run again.

create table if not exists public.sea_boards (
  board_id uuid primary key references public.vtt_boards(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  rev int not null default 0,
  state jsonb not null default '{}'::jsonb check (octet_length(state::text) <= 200000),
  orders jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.sea_secrets (
  board_id uuid primary key references public.sea_boards(board_id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (octet_length(state::text) <= 200000)
);
create index if not exists sea_boards_idx on public.sea_boards(campaign_id);
create index if not exists sea_secrets_idx on public.sea_secrets(campaign_id);

-- The board must belong to the campaign.
drop trigger if exists sea_boards_guard on public.sea_boards;
create trigger sea_boards_guard before insert or update of board_id, campaign_id on public.sea_boards for each row execute function public.vtt_token_guard();
drop trigger if exists sea_secrets_guard on public.sea_secrets;
create trigger sea_secrets_guard before insert or update of board_id, campaign_id on public.sea_secrets for each row execute function public.vtt_token_guard();

alter table public.sea_boards enable row level security;
alter table public.sea_secrets enable row level security;
drop policy if exists "sea boards: gm" on public.sea_boards;
drop policy if exists "sea boards: on the table" on public.sea_boards;
drop policy if exists "sea secrets: gm" on public.sea_secrets;
create policy "sea boards: gm" on public.sea_boards for all to authenticated using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "sea boards: on the table" on public.sea_boards for select to authenticated using (public.vtt_on_table(board_id));
create policy "sea secrets: gm" on public.sea_secrets for all to authenticated using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
grant select, insert, update, delete on public.sea_boards, public.sea_secrets to authenticated;

-- What a sailor (p_key = their token) or the players' ship (p_key = 'ship') does next.
--   p_order  a new choice, replacing the one before it; everything null takes the choice back
--   p_roll   a roll just made for that choice: the server copies the dice from its own record
--   p_typed  the DM only: the number a real die showed
create or replace function public.sea_order(p_board uuid, p_key text, p_order jsonb default null, p_roll uuid default null, p_typed int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.sea_boards; gm boolean; o jsonb; r public.dice_rolls; me uuid := auth.uid(); nat int; one jsonb;
begin
  select * into b from public.sea_boards where board_id = p_board for update;
  if not found then raise exception 'That is not a board at sea'; end if;
  gm := public.is_gm(b.campaign_id);
  if not gm then
    if not public.vtt_on_table(p_board) then raise exception 'That board is not on the table'; end if;
    if p_typed is not null then raise exception 'Only the Dungeon Master can type a result'; end if;
    if p_key = 'ship' then
      if not exists (select 1 from public.vtt_tokens t where t.board_id = p_board and t.member_user = me and not t.hidden) then raise exception 'You are not aboard'; end if;
    elsif not exists (select 1 from public.vtt_tokens t where t.board_id = p_board and t.id::text = p_key and t.member_user = me and not t.hidden) then
      raise exception 'You can only choose for your own sailor';
    end if;
  elsif p_key <> 'ship' and not exists (select 1 from public.vtt_tokens t where t.board_id = p_board and t.id::text = p_key) then
    raise exception 'That sailor is not on this board';
  end if;
  o := b.orders -> p_key;

  if p_order is not null then
    if jsonb_typeof(p_order) <> 'object' or octet_length(p_order::text) > 2000 then raise exception 'That choice could not be read'; end if;
    if not gm and o is not null and jsonb_array_length(o -> 'rolls') > 0 then raise exception 'The dice are already down'; end if;
    o := (p_order - 'rolls' - 'id' - 'at' - 'by') || jsonb_build_object('id', gen_random_uuid(), 'at', clock_timestamp(), 'by', me, 'rolls', '[]'::jsonb);
  elsif p_roll is not null or p_typed is not null then
    if o is null then raise exception 'Choose what to do first'; end if;
    if jsonb_array_length(o -> 'rolls') >= 4 then raise exception 'The dice are already down'; end if;
    if p_roll is not null then
      select * into r from public.dice_rolls where id = p_roll and campaign_id = b.campaign_id and roller = me;
      if not found or r.created_at < (o ->> 'at')::timestamptz - interval '1 second' or b.orders::text like '%' || p_roll::text || '%' then raise exception 'That roll does not belong to this choice'; end if;
      select (t -> 'kept' ->> 0)::int into nat from jsonb_array_elements(r.detail -> 'terms') t where (t ->> 'sides')::int = 20 limit 1;
      one := jsonb_build_object('id', r.id, 'total', r.total, 'nat', nat, 'expr', r.expression, 'mode', r.mode);
    else one := jsonb_build_object('typed', greatest(0, least(999, p_typed))); end if;
    o := jsonb_set(o, '{rolls}', (o -> 'rolls') || jsonb_build_array(one));
  else
    if not gm and o is not null and jsonb_array_length(o -> 'rolls') > 0 then raise exception 'The dice are already down'; end if;
    update public.sea_boards set orders = orders - p_key, updated_at = now() where board_id = p_board;
    return null;
  end if;
  update public.sea_boards set orders = jsonb_set(orders, array[p_key], o, true), updated_at = now() where board_id = p_board;
  return o;
end $$;

-- The DM's browser saves what happened. p_rev is the version it worked from, so two open windows can't
-- both play the same turn; p_done names the choices that are settled ({key: order id}).
create or replace function public.sea_save(p_board uuid, p_rev int, p_state jsonb, p_secret jsonb default null, p_done jsonb default '{}'::jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare b public.sea_boards; k text; v text; ords jsonb;
begin
  select * into b from public.sea_boards where board_id = p_board for update;
  if not found or not public.is_gm(b.campaign_id) then raise exception 'Only the Dungeon Master can do that'; end if;
  if b.rev <> p_rev then return -1; end if;
  ords := b.orders;
  if p_done = '"all"'::jsonb then ords := '{}'::jsonb;
  else
    for k, v in select * from jsonb_each_text(coalesce(p_done, '{}'::jsonb)) loop
      if ords -> k ->> 'id' = v then ords := ords - k; end if;
    end loop;
  end if;
  update public.sea_boards set state = p_state, orders = ords, rev = b.rev + 1, updated_at = now() where board_id = p_board;
  if p_secret is not null then
    insert into public.sea_secrets (board_id, campaign_id, state) values (p_board, b.campaign_id, p_secret)
    on conflict (board_id) do update set state = excluded.state;
  end if;
  return b.rev + 1;
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sea_boards') then
    alter publication supabase_realtime add table public.sea_boards;
  end if;
end $$;

revoke execute on function public.sea_order(uuid, text, jsonb, uuid, int), public.sea_save(uuid, int, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.sea_order(uuid, text, jsonb, uuid, int), public.sea_save(uuid, int, jsonb, jsonb, jsonb) to authenticated, service_role;
