-- Character rules that people upload (characters/#/rules). The owner manages them. Players may read a set when a
-- campaign they belong to plays it (campaigns.settings.game = 'own:<id>') and its owner is a GM of that campaign.
create table if not exists public.rulesets (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 6500000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rulesets_owner on public.rulesets (owner);
create index if not exists campaigns_game on public.campaigns ((settings->>'game'));
alter table public.rulesets enable row level security;

create or replace function public.can_read_rules(p_rules uuid, p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.campaigns c
    join public.campaign_members me on me.campaign_id = c.id and me.user_id = auth.uid() and me.status = 'active'
    join public.campaign_members gm on gm.campaign_id = c.id and gm.user_id = p_owner and gm.role = 'gm' and gm.status = 'active'
    where c.settings->>'game' = 'own:' || p_rules::text);
$$;

-- Nobody can fill the database with them: at most 40 sets per person.
create or replace function public.rulesets_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.rulesets where owner = new.owner) >= 40 then raise exception 'You can keep up to 40 sets of rules. Delete one first.'; end if;
  return new;
end $$;
drop trigger if exists rulesets_limit on public.rulesets;
create trigger rulesets_limit before insert on public.rulesets for each row execute function public.rulesets_limit();

drop policy if exists rulesets_read on public.rulesets;
create policy rulesets_read on public.rulesets for select to authenticated using (owner = (select auth.uid()) or public.can_read_rules(id, owner));
drop policy if exists rulesets_add on public.rulesets;
create policy rulesets_add on public.rulesets for insert to authenticated with check (owner = (select auth.uid()));
drop policy if exists rulesets_change on public.rulesets;
create policy rulesets_change on public.rulesets for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists rulesets_remove on public.rulesets;
create policy rulesets_remove on public.rulesets for delete to authenticated using (owner = (select auth.uid()));

revoke all on public.rulesets from anon, authenticated;
grant select, insert, update, delete on public.rulesets to authenticated;
revoke all on function public.can_read_rules(uuid, uuid) from public, anon;
grant execute on function public.can_read_rules(uuid, uuid) to authenticated;
revoke all on function public.rulesets_limit() from public, anon, authenticated;
