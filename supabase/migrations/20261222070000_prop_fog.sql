-- Fog of war per scenery piece: 'hide' (default) keeps each part of the model invisible to players
-- until the fog over it is revealed; 'shape' shows its outline darkened under the fog.
-- Idempotent.
alter table public.vtt_props add column if not exists fog_mode text not null default 'hide';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'vtt_props_fog_mode_check') then
    alter table public.vtt_props add constraint vtt_props_fog_mode_check check (fog_mode in ('hide', 'shape'));
  end if;
end $$;
