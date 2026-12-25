-- A player's own figure for the tabletop, made from a picture on the character sheet: a cardboard
-- cutout (a .webp or .png picture) or a 3D model (.glb). It stands on the character's token in every campaign
-- the character plays in, unless the DM gave that token a model or switched the player's figure off.
-- The DM of a campaign may add, change or remove the figure of a character that plays in it.
-- Files live in the private bucket 'figures' as <player's user id>/<random name>. Safe to run again.

create table if not exists public.figures (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  char_id text not null,
  path text not null check (char_length(path) <= 200 and path ~ '^[0-9a-f-]{36}/[0-9a-zA-Z.-]+\.(webp|png|glb)$'),
  turn real not null default 0 check (turn >= 0 and turn < 360), -- so that a model made elsewhere faces the front
  updated_at timestamptz not null default now(),
  primary key (owner, char_id),
  foreign key (owner, char_id) references public.characters(owner, id) on delete cascade,
  check (split_part(path, '/', 1) = owner::text)
);

-- Does this character play in a campaign that the person asking belongs to?
create or replace function public.plays_with_me(p_owner uuid, p_char text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members m
                 where m.user_id = p_owner and m.char_id = p_char and m.status = 'active' and public.is_member(m.campaign_id));
$$;

alter table public.figures enable row level security;
drop policy if exists "figures: own" on public.figures;
drop policy if exists "figures: gm" on public.figures;
drop policy if exists "figures: party" on public.figures;
create policy "figures: own" on public.figures for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "figures: gm" on public.figures for all to authenticated using (public.gm_sees_character(owner, char_id)) with check (public.gm_sees_character(owner, char_id));
create policy "figures: party" on public.figures for select to authenticated using (public.plays_with_me(owner, char_id));
grant select, insert, update, delete on public.figures to authenticated;

-- The DM may stand a player's token without the player's own figure.
alter table public.vtt_tokens add column if not exists own_figure boolean not null default true;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('figures', 'figures', false, 12582912, array['image/webp', 'image/png', 'model/gltf-binary'])
on conflict (id) do update set public = false, file_size_limit = 12582912, allowed_mime_types = array['image/webp', 'image/png', 'model/gltf-binary'];

-- Whose files a person may add and clear away: their own, and those of the players in a campaign they run,
-- except a file that a character outside their campaigns is using.
create or replace function public.can_keep_figure(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(p_path, '/', 1) = (select auth.uid())::text
      or (exists (select 1 from public.campaign_members m where m.user_id::text = split_part(p_path, '/', 1) and m.status = 'active' and m.char_id is not null and public.is_gm(m.campaign_id))
          and not exists (select 1 from public.figures f where f.path = p_path and not public.gm_sees_character(f.owner, f.char_id)));
$$;
create or replace function public.can_read_figure(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_keep_figure(p_path)
      or exists (select 1 from public.figures f where f.path = p_path and public.plays_with_me(f.owner, f.char_id));
$$;
-- Space on the server is small, so one player's folder holds at most 30 figure files.
create or replace function public.figure_room(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 30 from storage.objects where bucket_id = 'figures' and split_part(name, '/', 1) = split_part(p_path, '/', 1);
$$;
drop policy if exists "7ds figures: read" on storage.objects;
drop policy if exists "7ds figures: upload" on storage.objects;
drop policy if exists "7ds figures: delete" on storage.objects;
create policy "7ds figures: read" on storage.objects for select to authenticated using (bucket_id = 'figures' and public.can_read_figure(name));
create policy "7ds figures: upload" on storage.objects for insert to authenticated with check (bucket_id = 'figures'
  and public.can_keep_figure(name) and public.figure_room(name));
create policy "7ds figures: delete" on storage.objects for delete to authenticated using (bucket_id = 'figures' and public.can_keep_figure(name));

revoke execute on function public.plays_with_me(uuid, text), public.can_keep_figure(text), public.can_read_figure(text), public.figure_room(text) from public, anon;
grant execute on function public.plays_with_me(uuid, text), public.can_keep_figure(text), public.can_read_figure(text), public.figure_room(text) to authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'figures') then
    alter publication supabase_realtime add table public.figures;
  end if;
end $$;
