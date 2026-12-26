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

-- Scenery with parts that turn, such as rings in a stone frame. dials[n] counts the places part n has been
-- turned clockwise from how it was built; null = never touched. Everyone at the table may turn a part, one
-- place at a time and only on the board that is on the table; the DM may on any board.
alter table public.vtt_props add column if not exists dials int[];
create or replace function public.vtt_turn_dial(p_prop uuid, p_dial int, p_step int) returns int[]
language plpgsql security definer set search_path = '' as $$
declare p public.vtt_props; d int[];
begin
  if p_dial is null or p_dial not between 1 and 8 or p_step is null or p_step not in (-1, 1) then raise exception 'That part cannot turn that way'; end if;
  select * into p from public.vtt_props where id = p_prop for update;
  if p.id is null or not (public.is_gm(p.campaign_id) or (public.is_member(p.campaign_id) and not p.hidden and public.vtt_on_table(p.board_id))) then
    raise exception 'That piece is not on the table';
  end if;
  d := coalesce(p.dials, '{}');
  while cardinality(d) < p_dial loop d := d || 0; end loop;
  d[p_dial] := d[p_dial] + p_step;
  update public.vtt_props set dials = d where id = p.id;
  return d;
end $$;
revoke execute on function public.vtt_turn_dial(uuid, int, int) from public, anon;
grant execute on function public.vtt_turn_dial(uuid, int, int) to authenticated, service_role;

-- A door: open or closed, the same for everyone. Only the DM can change it, like the rest of a piece.
alter table public.vtt_props add column if not exists is_open boolean not null default false;
