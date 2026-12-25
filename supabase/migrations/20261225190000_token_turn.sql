-- Tokens can face a direction, like scenery: turn is degrees clockwise, 0 = facing the bottom of the
-- map. The DM sets it directly (existing RLS); a player turns their own token through vtt_turn.
-- Everything already placed keeps facing the way it does now. Safe to run again.
alter table public.vtt_tokens add column if not exists turn real not null default 0
  check (turn >= 0 and turn < 360);

-- A player turns their own token on the board that is on the table (same rules as vtt_move).
create or replace function public.vtt_turn(p_token uuid, p_turn int) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.vtt_tokens;
begin
  select * into t from public.vtt_tokens where id = p_token;
  if not found or t.hidden or not public.vtt_on_table(t.board_id) then raise exception 'That token is not on the table'; end if;
  if t.member_user is distinct from auth.uid() and not public.is_gm(t.campaign_id) then raise exception 'You can only turn your own token'; end if;
  update public.vtt_tokens set turn = ((coalesce(p_turn, 0) % 360) + 360) % 360 where id = p_token;
end $$;
revoke execute on function public.vtt_turn(uuid, int) from public, anon;
grant execute on function public.vtt_turn(uuid, int) to authenticated, service_role;

-- Turning a board turns the tokens on it too, as it already did for scenery.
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
  update public.vtt_tokens set x = greatest(0, least(1, 1 - y)), y = x, turn = (turn + 90)::numeric % 360 where board_id = b.id;
  update public.vtt_props set x = greatest(0, least(1, 1 - y)), y = x, turn = (turn + 90)::numeric % 360 where board_id = b.id;
end $$;
