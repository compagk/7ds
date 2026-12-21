-- Image rotation: the DM can turn a board's map or a handout's picture a quarter turn at a time.
-- rotation is 0, 90, 180 or 270 degrees clockwise. Like crop and fog, it is a view setting.
-- Handouts: the DM edits them directly (existing RLS: DM writes; players read what is shared).
-- Boards: vtt_rotate_board turns the map and moves fog, crop and tokens with it in one step, so
-- nothing slides off the spot it marked. DM only. Safe to run again.

alter table public.vtt_boards add column if not exists rotation smallint not null default 0
  check (rotation in (0, 90, 180, 270));
alter table public.handouts add column if not exists rotation smallint not null default 0
  check (rotation in (0, 90, 180, 270));

-- Turns a board a quarter turn clockwise. A point (x, y) on the map (fractions 0 to 1) ends up at
-- (1 - y, x); a box {x,y,w,h} at {1-y-h, x, h, w}. p_grid is the new squares-across count (the
-- browser knows the picture's shape; squares across the old height).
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
      jsonb_build_object('x', 1 - (r->>'y')::real - (r->>'h')::real, 'y', (r->>'x')::real, 'w', (r->>'h')::real, 'h', (r->>'w')::real)
      || case when r ? 'c' then jsonb_build_object('c', r->'c') else '{}'::jsonb end order by n)
      from jsonb_array_elements(b.reveals) with ordinality as e(r, n)), '[]'::jsonb)
  where id = b.id;
  update public.vtt_tokens set x = greatest(0, least(1, 1 - y)), y = x where board_id = b.id;
end $$;

revoke execute on function public.vtt_rotate_board(uuid, int) from public, anon;
grant execute on function public.vtt_rotate_board(uuid, int) to authenticated, service_role;
