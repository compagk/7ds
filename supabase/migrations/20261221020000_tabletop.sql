-- Virtual tabletop: map boards with tokens, grid and fog, plus "show to the table" for handouts.
-- Players see only the board the DM has put on the table, only tokens that aren't hidden, and can
-- move only their own token. Book images (handouts and maps from the library) become readable to a
-- campaign's players once the DM shares that handout or puts that map on the table.
-- Safe to run more than once.

create table if not exists public.vtt_boards (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  map_path text check (map_path is null or char_length(map_path) <= 400),
  grid int not null default 0 check (grid between 0 and 200),          -- squares across the map; 0 = no grid
  fog boolean not null default false,
  reveals jsonb not null default '[]'::jsonb,                           -- [{x,y,w,h}] in 0..1 map coordinates
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vtt_boards_idx on public.vtt_boards(campaign_id);
drop trigger if exists vtt_boards_touch on public.vtt_boards;
create trigger vtt_boards_touch before update on public.vtt_boards for each row execute function public.touch_updated_at();

create table if not exists public.vtt_tokens (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.vtt_boards(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  kind text not null default 'monster' check (kind in ('pc', 'npc', 'monster', 'marker')),
  member_user uuid references auth.users(id) on delete set null,
  color text not null default '#9b2c2c' check (color ~ '^#[0-9a-fA-F]{6}$'),
  x real not null default 0.5 check (x between 0 and 1),
  y real not null default 0.5 check (y between 0 and 1),
  size real not null default 1 check (size between 0.25 and 10),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vtt_tokens_idx on public.vtt_tokens(board_id);
drop trigger if exists vtt_tokens_touch on public.vtt_tokens;
create trigger vtt_tokens_touch before update on public.vtt_tokens for each row execute function public.touch_updated_at();

create table if not exists public.vtt_state (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  board_id uuid references public.vtt_boards(id) on delete set null,
  spotlight uuid references public.handouts(id) on delete set null,
  spotlight_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Tokens must belong to the board's campaign.
create or replace function public.vtt_token_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.vtt_boards b where b.id = new.board_id and b.campaign_id = new.campaign_id) then
    raise exception 'That board belongs to another campaign';
  end if;
  return new;
end $$;
drop trigger if exists vtt_tokens_guard on public.vtt_tokens;
create trigger vtt_tokens_guard before insert or update on public.vtt_tokens for each row execute function public.vtt_token_guard();

create or replace function public.vtt_on_table(p_board uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where s.board_id = p_board and public.is_member(b.campaign_id));
$$;

alter table public.vtt_boards enable row level security;
alter table public.vtt_tokens enable row level security;
alter table public.vtt_state enable row level security;

drop policy if exists "vtt boards: gm" on public.vtt_boards;
drop policy if exists "vtt boards: on the table" on public.vtt_boards;
drop policy if exists "vtt tokens: gm" on public.vtt_tokens;
drop policy if exists "vtt tokens: visible" on public.vtt_tokens;
drop policy if exists "vtt state: gm" on public.vtt_state;
drop policy if exists "vtt state: members read" on public.vtt_state;
create policy "vtt boards: gm" on public.vtt_boards for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "vtt boards: on the table" on public.vtt_boards for select using (public.vtt_on_table(id));
create policy "vtt tokens: gm" on public.vtt_tokens for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "vtt tokens: visible" on public.vtt_tokens for select using (not hidden and public.vtt_on_table(board_id));
create policy "vtt state: gm" on public.vtt_state for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "vtt state: members read" on public.vtt_state for select using (public.is_member(campaign_id));

grant select, insert, update, delete on public.vtt_boards, public.vtt_tokens, public.vtt_state to authenticated;

-- A player moves their own token on the board that is on the table.
create or replace function public.vtt_move(p_token uuid, p_x real, p_y real) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.vtt_tokens;
begin
  select * into t from public.vtt_tokens where id = p_token;
  if not found or t.hidden or not public.vtt_on_table(t.board_id) then raise exception 'That token is not on the table'; end if;
  if t.member_user is distinct from auth.uid() and not public.is_gm(t.campaign_id) then raise exception 'You can only move your own token'; end if;
  update public.vtt_tokens set x = greatest(0, least(1, p_x)), y = greatest(0, least(1, p_y)) where id = p_token;
end $$;

-- Show a handout to everyone at the table (sharing it with the party if it wasn't already).
create or replace function public.vtt_spotlight(p_campaign uuid, p_handout uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  if p_handout is not null then
    if not exists (select 1 from public.handouts where id = p_handout and campaign_id = p_campaign) then raise exception 'Unknown handout'; end if;
    if exists (select 1 from public.handouts where id = p_handout and audience = 'gm') then
      perform public.reveal_handout(p_handout, 'party', '{}', true);
    end if;
  end if;
  insert into public.vtt_state (campaign_id, spotlight, spotlight_at, updated_at) values (p_campaign, p_handout, now(), now())
  on conflict (campaign_id) do update set spotlight = excluded.spotlight, spotlight_at = excluded.spotlight_at, updated_at = now();
end $$;

-- Book images (library paths stored as 'lib:<doc>/img/<file>') become readable to a campaign's members
-- once a handout using them is shared with them or a board using them is on the table.
create or replace function public.lib_shared(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.handouts h where h.file_path = 'lib:' || path and h.audience <> 'gm'
                 and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where b.map_path = 'lib:' || path and public.is_member(b.campaign_id));
$$;
drop policy if exists "7ds library: read" on storage.objects;
create policy "7ds library: read" on storage.objects for select to authenticated
  using (bucket_id = 'library' and (public.can_read_doc(split_part(name, '/', 1)) or public.lib_shared(name)));

-- Uploaded maps in the DM's folder become readable once that board is on the table.
create or replace function public.can_read_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(path, '/', 2) = 'shared' then public.is_member(public.storage_cid(path))
    when split_part(path, '/', 2) = 'gm' then public.is_gm(public.storage_cid(path))
      or exists (select 1 from public.handouts h where h.file_path = path and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where b.map_path = path and b.campaign_id = public.storage_cid(path) and public.is_member(b.campaign_id))
    else false end;
$$;

do $$
declare t text;
begin
  foreach t in array array['vtt_boards', 'vtt_tokens', 'vtt_state'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.log_activity(uuid, text, text, boolean), public.rand_int(int), public.sync_encounter_public(uuid) from authenticated;
grant execute on function public.invite_info(text) to anon;
