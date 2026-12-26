-- Pictures on item cards. The DM's upload sits with the campaign's private files (<campaign>/gm/...) and its
-- path is kept in homebrew.data.pic, which homebrew_give and the edit trigger already copy to the sheets.
-- New here: a player may open the picture of a piece of homebrew that is on one of their characters, and no
-- longer once the DM takes it back. The rule looks at the DM's own row, so a sheet that merely names a path
-- opens nothing. The rest of can_read_file is as it was in 20261221080000_vtt3d.sql. Safe to run again.
create or replace function public.can_read_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(path, '/', 2) = 'shared' then public.is_member(public.storage_cid(path))
    when split_part(path, '/', 2) = 'gm' then public.is_gm(public.storage_cid(path))
      or exists (select 1 from public.handouts h where h.file_path = path and public.can_see(h.campaign_id, h.audience, h.audience_users))
      or exists (select 1 from public.vtt_state s join public.vtt_boards b on b.id = s.board_id
                 where b.map_path = path and b.campaign_id = public.storage_cid(path) and public.is_member(b.campaign_id))
      or exists (select 1 from public.vtt_models m where m.path = path and m.campaign_id = public.storage_cid(path) and public.vtt_model_in_play(m.id))
      or exists (select 1 from public.homebrew h join public.characters c on c.owner = (select auth.uid())
                   and c.data->'homebrew' @> jsonb_build_array(jsonb_build_object('id', h.id))
                 where h.campaign_id = public.storage_cid(path) and h.data->>'pic' = path)
    else false end;
$$;
