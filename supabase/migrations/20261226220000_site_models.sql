-- A model may also be one that comes with the site itself: 'site:models/<name>.slim.glb', a public file in
-- campaigns/models. Every other model must still be in its own campaign's DM folder. Safe to run again.
create or replace function public.vtt_model_path_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.path ~ '^site:models/[A-Za-z0-9_-]+\.slim\.glb$' then return new; end if;
  if split_part(new.path, '/', 1) <> new.campaign_id::text or split_part(new.path, '/', 2) <> 'gm' then
    raise exception 'Model files must be in the campaign''s DM folder';
  end if;
  return new;
end $$;
