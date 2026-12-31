-- "Last here 2 hours ago": when each member last had the campaign open. Kept apart from
-- campaign_members so that writing it sends no live update to everyone. Idempotent.
create table if not exists public.campaign_seen (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
-- Read and written only through the function below: no policies, no grants.
alter table public.campaign_seen enable row level security;
revoke all on public.campaign_seen from anon, authenticated;

-- Notes that the caller is here, and answers with when everyone in the campaign was last here.
create or replace function public.seen(p_campaign uuid) returns table (user_id uuid, seen_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member(p_campaign) then raise exception 'You are not in this campaign'; end if;
  insert into public.campaign_seen as s (campaign_id, user_id, seen_at) values (p_campaign, auth.uid(), now())
    on conflict on constraint campaign_seen_pkey do update set seen_at = now();
  return query select s.user_id, s.seen_at from public.campaign_seen s
    join public.campaign_members m on m.campaign_id = s.campaign_id and m.user_id = s.user_id and m.status = 'active'
    where s.campaign_id = p_campaign;
end $$;
revoke all on function public.seen(uuid) from public, anon;
grant execute on function public.seen(uuid) to authenticated;
