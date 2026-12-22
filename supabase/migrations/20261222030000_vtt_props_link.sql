-- A placed piece of scenery (stairs, a hatch, a door) can link to another board of the same
-- campaign; the DM uses it to move the table there. Empty by default, so nothing changes.
alter table public.vtt_props add column if not exists link_board uuid references public.vtt_boards(id) on delete set null;

create or replace function public.vtt_prop_link_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.link_board is not null and not exists (select 1 from public.vtt_boards b where b.id = new.link_board and b.campaign_id = new.campaign_id) then
    raise exception 'A link must point to a board in the same campaign';
  end if;
  return new;
end $$;
drop trigger if exists vtt_props_link_guard on public.vtt_props;
create trigger vtt_props_link_guard before insert or update of link_board, campaign_id on public.vtt_props for each row execute function public.vtt_prop_link_guard();
