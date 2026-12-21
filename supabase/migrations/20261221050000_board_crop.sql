-- Tabletop boards: the DM can crop what players see of a map to one part ({x,y,w,h}, fractions
-- of the picture). Like fog, it is a view. The DM edits boards directly (existing RLS: DM only);
-- players read it with the board while it is on the table. Safe to run again.

alter table public.vtt_boards add column if not exists crop jsonb
  check (crop is null or (jsonb_typeof(crop) = 'object'
    and (crop->>'x')::real between 0 and 1 and (crop->>'y')::real between 0 and 1
    and (crop->>'w')::real > 0 and (crop->>'w')::real <= 1
    and (crop->>'h')::real > 0 and (crop->>'h')::real <= 1));
