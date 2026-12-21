-- 3D tabletop: let signed-in users reach the model and scenery tables. The hosted project does not
-- grant table access by default, so without this every request was refused before row-level
-- security ran. Row-level security still decides what each person can see or change (DM writes;
-- players read only what is in play). Safe to run again.
grant select, insert, update, delete on public.vtt_models, public.vtt_props to authenticated;
grant all on public.vtt_models, public.vtt_props to service_role;
