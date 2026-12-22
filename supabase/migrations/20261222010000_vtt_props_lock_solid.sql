-- Placed scenery can be locked (the DM can't drag, turn, resize or remove it by accident until
-- they unlock it) and solid (in the 3D view tokens stand on its top surface, like a ship's deck).
-- Both start off, so nothing already placed changes. Only the DM can change scenery (existing policy).
alter table public.vtt_props add column if not exists locked boolean not null default false;
alter table public.vtt_props add column if not exists solid boolean not null default false;
