-- 3D tabletop: the DM's library of 3D models (.glb), models on tokens, and scenery pieces placed on
-- a board. Players see a model only while it is in play: on a token or scenery piece that isn't
-- hidden, on the board that is on the table. Model files live in the DM's folder of the 'files'
-- bucket (<campaign>/gm/...) and become readable the same way. Safe to run again.

-- Model files: allow .glb in the files bucket (the 25 MB limit stays).
update storage.buckets set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'model/gltf-binary']
where id = 'files';

create table if not exists public.vtt_models (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  path text not null check (char_length(path) <= 400),
  bytes bigint not null default 0 check (bytes between 0 and 26214400),
  created_at timestamptz not null default now()
);
create index if not exists vtt_models_idx on public.vtt_models(campaign_id);

-- Scenery: a model placed on a board. x, y = 0..1 on the map; size = how many grid squares across;
-- turn = degrees clockwise seen from above; lift = height above the ground in grid squares.
create table if not exists public.vtt_props (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.vtt_boards(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  model_id uuid not null references public.vtt_models(id) on delete cascade,
  x real not null default 0.5 check (x between 0 and 1),
  y real not null default 0.5 check (y between 0 and 1),
  size real not null default 4 check (size between 0.1 and 200),
  turn real not null default 0 check (turn >= 0 and turn < 360),
  lift real not null default 0 check (lift between -50 and 200),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vtt_props_idx on public.vtt_props(board_id);
drop trigger if exists vtt_props_touch on public.vtt_props;
create trigger vtt_props_touch before update on public.vtt_props for each row execute function public.touch_updated_at();

alter table public.vtt_tokens add column if not exists model_id uuid references public.vtt_models(id) on delete set null;

-- Board, model and piece must all belong to the same campaign.
create or replace function public.vtt_model_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.model_id is not null and not exists (select 1 from public.vtt_models m where m.id = new.model_id and m.campaign_id = new.campaign_id) then
    raise exception 'That model belongs to another campaign';
  end if;
  if tg_table_name = 'vtt_props' and not exists (select 1 from public.vtt_boards b where b.id = new.board_id and b.campaign_id = new.campaign_id) then
    raise exception 'That board belongs to another campaign';
  end if;
  return new;
end $$;
drop trigger if exists vtt_props_guard on public.vtt_props;
create trigger vtt_props_guard before insert or update on public.vtt_props for each row execute function public.vtt_model_guard();
drop trigger if exists vtt_tokens_model_guard on public.vtt_tokens;
create trigger vtt_tokens_model_guard before insert or update of model_id, campaign_id on public.vtt_tokens for each row execute function public.vtt_model_guard();
-- Models must point into their own campaign's DM folder.
create or replace function public.vtt_model_path_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if split_part(new.path, '/', 1) <> new.campaign_id::text or split_part(new.path, '/', 2) <> 'gm' then
    raise exception 'Model files must be in the campaign''s DM folder';
  end if;
  return new;
end $$;
drop trigger if exists vtt_models_path_guard on public.vtt_models;
create trigger vtt_models_path_guard before insert or update on public.vtt_models for each row execute function public.vtt_model_path_guard();

-- Is this model in play: on a visible token or scenery piece of the board on the table?
create or replace function public.vtt_model_in_play(p_model uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vtt_models m join public.vtt_state s on s.campaign_id = m.campaign_id
                 where m.id = p_model and s.board_id is not null and public.is_member(m.campaign_id)
                   and (exists (select 1 from public.vtt_tokens t where t.board_id = s.board_id and t.model_id = m.id and not t.hidden)
                     or exists (select 1 from public.vtt_props p where p.board_id = s.board_id and p.model_id = m.id and not p.hidden)));
$$;

alter table public.vtt_models enable row level security;
alter table public.vtt_props enable row level security;
drop policy if exists "vtt models: gm" on public.vtt_models;
drop policy if exists "vtt models: in play" on public.vtt_models;
drop policy if exists "vtt props: gm" on public.vtt_props;
drop policy if exists "vtt props: visible" on public.vtt_props;
create policy "vtt models: gm" on public.vtt_models for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "vtt models: in play" on public.vtt_models for select using (public.vtt_model_in_play(id));
create policy "vtt props: gm" on public.vtt_props for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "vtt props: visible" on public.vtt_props for select using (not hidden and public.vtt_on_table(board_id));

-- DM files become readable to members when a handout shares them, a board on the table uses them as
-- its map, or (new) they are a model in play.
create or replace function public.can_read_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(path, '/', 2) = 'shared' then public.is_member(public.storage_cid(path))
    when split_part(path, '/', 2) = 'gm' then public.is_gm(public.storage_cid(path))
      or exists (select 1 from public.handouts h where h.file_path = path and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where b.map_path = path and b.campaign_id = public.storage_cid(path) and public.is_member(b.campaign_id))
      or exists (select 1 from public.vtt_models m where m.path = path and m.campaign_id = public.storage_cid(path) and public.vtt_model_in_play(m.id))
    else false end;
$$;

-- Turning a board turns its scenery too.
create or replace function public.vtt_rotate_board(p_board uuid, p_grid int) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.vtt_boards;
begin
  select * into b from public.vtt_boards where id = p_board;
  if b.id is null or not public.is_gm(b.campaign_id) then raise exception 'Only the Dungeon Master can do that'; end if;
  update public.vtt_boards set
    rotation = (b.rotation + 90) % 360,
    grid = case when b.grid = 0 then 0 else greatest(1, least(200, coalesce(p_grid, b.grid))) end,
    crop = case when b.crop is null then null else jsonb_build_object(
      'x', greatest(0, least(1, 1 - (b.crop->>'y')::real - (b.crop->>'h')::real)), 'y', (b.crop->>'x')::real,
      'w', (b.crop->>'h')::real, 'h', (b.crop->>'w')::real) end,
    reveals = coalesce((select jsonb_agg(
      case when r ? 'p' then r else
      jsonb_build_object('x', 1 - (r->>'y')::real - (r->>'h')::real, 'y', (r->>'x')::real, 'w', (r->>'h')::real, 'h', (r->>'w')::real)
      || case when r ? 'c' then jsonb_build_object('c', r->'c') else '{}'::jsonb end end order by n)
      from jsonb_array_elements(b.reveals) with ordinality as e(r, n)), '[]'::jsonb)
  where id = b.id;
  update public.vtt_tokens set x = greatest(0, least(1, 1 - y)), y = x where board_id = b.id;
  update public.vtt_props set x = greatest(0, least(1, 1 - y)), y = x, turn = (turn + 90)::numeric % 360 where board_id = b.id;
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vtt_props') then
    alter publication supabase_realtime add table public.vtt_props;
  end if;
end $$;

revoke execute on function public.vtt_model_in_play(uuid), public.vtt_rotate_board(uuid, int) from public, anon;
grant execute on function public.vtt_model_in_play(uuid), public.vtt_rotate_board(uuid, int) to authenticated, service_role;
revoke execute on function public.vtt_model_guard(), public.vtt_model_path_guard() from public, anon, authenticated;
