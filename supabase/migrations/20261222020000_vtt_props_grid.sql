-- Placed scenery can show or hide the board's grid on its flat top. On by default, which is how
-- every piece already looks. Only the DM can change scenery (existing policy).
alter table public.vtt_props add column if not exists grid boolean not null default true;
