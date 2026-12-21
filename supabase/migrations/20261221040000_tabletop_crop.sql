-- Tabletop: the DM can show players just part of a handout (a crop of the picture).
-- The crop is a view: players' screens zoom to the box, but the handout itself is shared whole.
-- Safe to run again. Run after 20261221020000_tabletop.sql (and again if that one is re-run).

alter table public.vtt_state add column if not exists spotlight_crop jsonb
  check (spotlight_crop is null or (jsonb_typeof(spotlight_crop) = 'object'
    and (spotlight_crop->>'x')::real between 0 and 1 and (spotlight_crop->>'y')::real between 0 and 1
    and (spotlight_crop->>'w')::real > 0 and (spotlight_crop->>'w')::real <= 1
    and (spotlight_crop->>'h')::real > 0 and (spotlight_crop->>'h')::real <= 1));

-- Showing a handout whole clears any crop.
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
  insert into public.vtt_state (campaign_id, spotlight, spotlight_crop, spotlight_at, updated_at) values (p_campaign, p_handout, null, now(), now())
  on conflict (campaign_id) do update set spotlight = excluded.spotlight, spotlight_crop = null, spotlight_at = excluded.spotlight_at, updated_at = now();
end $$;

-- Show part of a handout: x, y, w, h are fractions (0 to 1) of the picture.
create or replace function public.vtt_spotlight_crop(p_campaign uuid, p_handout uuid, p_crop jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare x real; y real; w real; h real;
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  if p_handout is null then raise exception 'Choose a handout'; end if;
  x := greatest(0, least(1, (p_crop->>'x')::real)); y := greatest(0, least(1, (p_crop->>'y')::real));
  w := least(1 - x, (p_crop->>'w')::real); h := least(1 - y, (p_crop->>'h')::real);
  if w is null or h is null or w < 0.01 or h < 0.01 then raise exception 'Drag a bigger box'; end if;
  perform public.vtt_spotlight(p_campaign, p_handout);
  update public.vtt_state set spotlight_crop = jsonb_build_object('x', x, 'y', y, 'w', w, 'h', h) where campaign_id = p_campaign;
end $$;

revoke execute on function public.vtt_spotlight_crop(uuid, uuid, jsonb) from public, anon;
grant execute on function public.vtt_spotlight_crop(uuid, uuid, jsonb) to authenticated, service_role;
