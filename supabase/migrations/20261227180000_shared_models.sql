-- Every GM on the site may use the administrator's 3D models: all models uploaded to a campaign the
-- administrator owns, those added later too. A GM's campaign gets a row of its own in vtt_models the first
-- time one is used, pointing at the same file, so nothing is uploaded or stored twice. Players still open a
-- model only while it is in play. Nothing else of the administrator's campaign opens up.
-- Run after 20261227070000_card_hands.sql, and again after re-running it, vtt3d.sql,
-- site_models_dials_doors.sql or campaign_platform.sql. Safe to run again.

create index if not exists vtt_models_path_idx on public.vtt_models(path);

-- Is this file a model that was uploaded to a campaign of the administrator?
create or replace function public.is_shared_model(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vtt_models m join public.campaigns c on c.id = m.campaign_id
                   join public.platform_admins a on a.user_id = c.owner
                 where m.path = p_path and split_part(m.path, '/', 1) = m.campaign_id::text);
$$;

-- What a GM can pick from besides the campaign's own models.
create or replace function public.shared_models(p_campaign uuid) returns table (id uuid, name text, path text, bytes bigint)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.path, m.bytes from public.vtt_models m join public.campaigns c on c.id = m.campaign_id
    join public.platform_admins a on a.user_id = c.owner
  where public.is_gm(p_campaign) and m.campaign_id <> p_campaign and split_part(m.path, '/', 1) = m.campaign_id::text
  order by m.name, m.id;
$$;

-- A model's file is in its own campaign's DM folder, comes with the site, or is a shared one.
create or replace function public.vtt_model_path_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.path ~ '^site:models/[A-Za-z0-9_-]+\.slim\.glb$' then return new; end if;
  -- (a rename, also when the shared model is no longer offered)
  if tg_op = 'UPDATE' and new.path = old.path and new.campaign_id = old.campaign_id then return new; end if;
  if (split_part(new.path, '/', 1) <> new.campaign_id::text or split_part(new.path, '/', 2) <> 'gm') and not public.is_shared_model(new.path) then
    raise exception 'Model files must be in the campaign''s DM folder';
  end if;
  return new;
end $$;

-- Board, model and piece belong to the same campaign. A GM who uses a shared model gets the campaign's own
-- row for it, made here if this is the first time.
create or replace function public.vtt_model_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.vtt_models; mine uuid;
begin
  if new.model_id is not null and not exists (select 1 from public.vtt_models x where x.id = new.model_id and x.campaign_id = new.campaign_id) then
    select * into m from public.vtt_models x where x.id = new.model_id;
    if m.id is null or not public.is_gm(new.campaign_id) or not public.is_shared_model(m.path) then
      raise exception 'That model belongs to another campaign';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(new.campaign_id::text || m.path, 0));
    select x.id into mine from public.vtt_models x where x.campaign_id = new.campaign_id and x.path = m.path order by x.created_at limit 1;
    if mine is null then
      insert into public.vtt_models (campaign_id, name, path, bytes) values (new.campaign_id, m.name, m.path, m.bytes) returning id into mine;
    end if;
    new.model_id := mine;
  end if;
  if tg_table_name = 'vtt_props' and not exists (select 1 from public.vtt_boards b where b.id = new.board_id and b.campaign_id = new.campaign_id) then
    raise exception 'That board belongs to another campaign';
  end if;
  return new;
end $$;

-- When the administrator's model gets a new file (made lighter), the campaigns that use it follow.
create or replace function public.shared_model_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if split_part(new.path, '/', 1) = new.campaign_id::text then
    update public.vtt_models set path = new.path, bytes = new.bytes where path = old.path and campaign_id <> new.campaign_id;
  end if;
  return null;
end $$;
drop trigger if exists vtt_models_moved on public.vtt_models;
create trigger vtt_models_moved after update of path on public.vtt_models for each row when (old.path is distinct from new.path) execute function public.shared_model_moved();

-- Does another campaign use this model file? Then it stays when its owner deletes the model, so nobody's
-- board loses its pieces.
create or replace function public.model_used_elsewhere(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vtt_models m where m.path = p_path and m.campaign_id <> public.storage_cid(p_path));
$$;
drop policy if exists "7ds files: delete" on storage.objects;
create policy "7ds files: delete" on storage.objects for delete to authenticated using (bucket_id = 'files' and (owner_id = (select auth.uid())::text
  or (split_part(name, '/', 2) = 'gm' and public.is_gm(public.storage_cid(name)))) and not public.model_used_elsewhere(name));

-- Who may open a file. New: a model used in another campaign opens for that campaign's GMs, and for its players
-- while it is in play; and any GM may open a shared model. Fixed: the line on models in play compared the
-- model's path with itself (a plain "path" there is the table's column), so while any model was on the table,
-- players could open every file in the DM's folder. The rest is as it was in 20261227070000_card_hands.sql.
create or replace function public.can_read_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(path, '/', 2) = 'shared' then public.is_member(public.storage_cid(path))
    when split_part(path, '/', 2) = 'gm' then public.is_gm(public.storage_cid(path))
      or exists (select 1 from public.handouts h where h.file_path = path and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where b.map_path = path and b.campaign_id = public.storage_cid(path) and public.is_member(b.campaign_id))
      or exists (select 1 from public.vtt_models m where m.path = can_read_file.path and (public.is_gm(m.campaign_id) or public.vtt_model_in_play(m.id)))
      or (public.is_shared_model(path) and exists (select 1 from public.campaign_members g where g.user_id = (select auth.uid()) and g.role = 'gm' and g.status = 'active'))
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

revoke execute on function public.is_shared_model(text), public.shared_models(uuid), public.model_used_elsewhere(text), public.shared_model_moved(),
  public.vtt_model_guard(), public.vtt_model_path_guard() from public, anon, authenticated;
grant execute on function public.shared_models(uuid), public.model_used_elsewhere(text) to authenticated, service_role;
