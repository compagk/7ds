-- A token can show as a floating label only: its name above the spot, and no token under it.
-- null = the usual for its kind (a marker without a 3D model is a label, anything else a token),
-- true = label only, false = always a token. The DM sets it directly (existing RLS). No existing
-- token is changed. Safe to run again.
alter table public.vtt_tokens add column if not exists label_only boolean;
