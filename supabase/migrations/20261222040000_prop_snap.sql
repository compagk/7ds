-- Scenery can lock to the board's grid (DM's choice per piece, from its right-click menu).
-- Off for everything already placed, so nothing moves.
alter table public.vtt_props add column if not exists snap boolean not null default false;
