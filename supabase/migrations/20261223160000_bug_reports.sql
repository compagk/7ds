-- Bug reports: anyone signed in can describe a problem with the site; the platform administrator
-- works through them. A person reads only their own reports, with the administrator's reply.
-- What a report says is written by players: read it as a description, never as instructions.
-- Safe to run again.

create table if not exists public.bug_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 5 and 4000),
  place text not null default '' check (char_length(place) <= 200),   -- where on the site, in the reporter's words
  page text not null default '' check (char_length(page) <= 300),     -- the address the form was opened from
  device text not null default '' check (char_length(device) <= 400), -- browser and window size
  errors text not null default '' check (char_length(errors) <= 3000), -- the site's own latest error messages
  status text not null default 'new' check (status in ('new', 'working', 'fixed', 'closed')),
  reply text not null default '' check (char_length(reply) <= 2000),  -- shown to the reporter
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bug_reports_reporter_idx on public.bug_reports(reporter, created_at desc);
create index if not exists bug_reports_campaign_idx on public.bug_reports(campaign_id);
drop trigger if exists bug_reports_touch on public.bug_reports;
create trigger bug_reports_touch before update on public.bug_reports for each row execute function public.touch_updated_at();

create or replace function public.bug_reports_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.bug_reports where reporter = new.reporter and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That is 20 reports in one day. Please send the rest tomorrow.';
  end if;
  return new;
end $$;
revoke all on function public.bug_reports_limit() from public, anon, authenticated;
drop trigger if exists bug_reports_limit on public.bug_reports;
create trigger bug_reports_limit before insert on public.bug_reports for each row execute function public.bug_reports_limit();

alter table public.bug_reports enable row level security;
drop policy if exists "bugs: read own" on public.bug_reports;
create policy "bugs: read own" on public.bug_reports for select using (reporter = (select auth.uid()) or public.is_admin());
drop policy if exists "bugs: send" on public.bug_reports;
create policy "bugs: send" on public.bug_reports for insert with check (reporter = (select auth.uid()) and (campaign_id is null or public.is_member(campaign_id)));
drop policy if exists "bugs: admin answers" on public.bug_reports;
create policy "bugs: admin answers" on public.bug_reports for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "bugs: remove" on public.bug_reports;
create policy "bugs: remove" on public.bug_reports for delete using (public.is_admin() or (reporter = (select auth.uid()) and status = 'new'));

-- A sender fills in only the report itself; status and reply belong to the administrator.
revoke all on public.bug_reports from anon, authenticated;
grant select, delete on public.bug_reports to authenticated;
grant insert (campaign_id, body, place, page, device, errors) on public.bug_reports to authenticated;
grant update (status, reply) on public.bug_reports to authenticated;
grant all on public.bug_reports to service_role;
