-- Calendar invites from the Sessions page.
-- The DM of a campaign can read the sign-in email of its active members, so an invitation can be
-- addressed to them. Nobody else can: players, other DMs and people waiting for approval get nothing.
create or replace function public.campaign_emails(p_campaign uuid) returns table (user_id uuid, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  return query select m.user_id, u.email::text from public.campaign_members m join auth.users u on u.id = m.user_id
    where m.campaign_id = p_campaign and m.status = 'active' and m.user_id <> auth.uid() and u.email is not null;
end $$;
revoke all on function public.campaign_emails(uuid) from public, anon;
grant execute on function public.campaign_emails(uuid) to authenticated;
