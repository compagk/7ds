-- Fog brushes: a board's reveals can now hold brush strokes as well as boxes.
--   box:    {x, y, w, h}        stroke: {p: [x0, y0, x1, y1, ...], r}
-- (fractions of the map; r is the brush radius as a fraction of sqrt(width x height), so it does
-- not change when the map turns). c = true paints fog back on. vtt_rotate_board now turns strokes
-- too. No new permissions: the DM still edits boards directly (existing RLS). Safe to run again.

-- A fog shape after the map turns a quarter turn clockwise: (x, y) -> (1 - y, x).
create or replace function public.vtt_turn_shape(r jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when r ? 'p' then
      jsonb_build_object('p', coalesce((
        select jsonb_agg(case when j % 2 = 0 then round(1 - (r->'p'->>(j + 1))::numeric, 4)
                              else (r->'p'->>(j - 1))::numeric end order by j)
        from generate_series(0, jsonb_array_length(r->'p') - 1) as j), '[]'::jsonb), 'r', r->'r')
    else jsonb_build_object('x', 1 - (r->>'y')::real - (r->>'h')::real, 'y', (r->>'x')::real,
                            'w', (r->>'h')::real, 'h', (r->>'w')::real) end
    || case when r ? 'c' then jsonb_build_object('c', r->'c') else '{}'::jsonb end
$$;
revoke execute on function public.vtt_turn_shape(jsonb) from public, anon;
grant execute on function public.vtt_turn_shape(jsonb) to authenticated, service_role;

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
    reveals = coalesce((select jsonb_agg(public.vtt_turn_shape(r) order by n)
      from jsonb_array_elements(b.reveals) with ordinality as e(r, n)), '[]'::jsonb)
  where id = b.id;
  update public.vtt_tokens set x = greatest(0, least(1, 1 - y)), y = x where board_id = b.id;
end $$;

revoke execute on function public.vtt_rotate_board(uuid, int) from public, anon;
grant execute on function public.vtt_rotate_board(uuid, int) to authenticated, service_role;
