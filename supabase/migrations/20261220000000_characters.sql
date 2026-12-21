-- 7 Deadly Seas character sheets: one-time database setup.
-- Paste all of this into Supabase > SQL Editor > New query, then press Run.

create table if not exists public.characters (
  id text not null,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);

create index if not exists characters_owner_idx on public.characters(owner);

-- Each player can only see and change their own sailors.
alter table public.characters enable row level security;

drop policy if exists "own rows: read" on public.characters;
drop policy if exists "own rows: add" on public.characters;
drop policy if exists "own rows: change" on public.characters;
drop policy if exists "own rows: delete" on public.characters;

create policy "own rows: read"   on public.characters for select using (owner = auth.uid());
create policy "own rows: add"    on public.characters for insert with check (owner = auth.uid());
create policy "own rows: change" on public.characters for update using (owner = auth.uid()) with check (owner = auth.uid());
create policy "own rows: delete" on public.characters for delete using (owner = auth.uid());

-- Let signed-in players use the table (the policies above still limit them to their own rows).
grant select, insert, update, delete on public.characters to authenticated;
