-- 7 Deadly Seas campaign platform: accounts, campaigns, membership, characters in campaigns,
-- chat, private messages, dice, sessions, journal, codex, handouts, encounters, adventure guide.
--
-- Every protected table uses row-level security. Anything a player must never see lives in a
-- table that only that campaign's Dungeon Masters can read (gm_notes, adventure_nodes,
-- encounters, combatants, monsters). Players get the safe parts through mirror tables or
-- security-definer functions that return only what they may see.
--
-- Safe to run more than once. Run it after 20261220000000_characters.sql.

create extension if not exists pgcrypto with schema extensions;

-- ============================================================================================
-- Profiles and platform administrators
-- ============================================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  pronouns text check (pronouns is null or char_length(pronouns) <= 40),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1), 'Sailor'), 60))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Existing accounts get a profile too.
insert into public.profiles (id, display_name)
select u.id, left(coalesce(split_part(u.email, '@', 1), 'Sailor'), 60) from auth.users u
on conflict (id) do nothing;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- ============================================================================================
-- Campaigns and membership
-- ============================================================================================
create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  art_url text check (art_url is null or char_length(art_url) <= 500),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  settings jsonb not null default '{"starting_level":3,"max_level":20,"require_approval":false,"allow_import":true,"godshards":true,"house_rules":""}'::jsonb,
  current_node uuid,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists campaigns_touch on public.campaigns;
create trigger campaigns_touch before update on public.campaigns for each row execute function public.touch_updated_at();

create table if not exists public.campaign_members (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'player' check (role in ('gm', 'player')),
  status text not null default 'active' check (status in ('active', 'pending')),
  char_id text,
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
create index if not exists campaign_members_user_idx on public.campaign_members(user_id);
-- A character can belong to one campaign at a time.
create unique index if not exists campaign_members_char_once on public.campaign_members(user_id, char_id) where char_id is not null;

-- Helper checks. Security definer so policies can call them without recursion.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members m
                 where m.campaign_id = cid and m.user_id = auth.uid() and m.status = 'active');
$$;

create or replace function public.is_gm(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members m
                 where m.campaign_id = cid and m.user_id = auth.uid() and m.status = 'active' and m.role = 'gm');
$$;

create or replace function public.shares_campaign(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select other = auth.uid() or exists (
    select 1 from public.campaign_members a join public.campaign_members b on a.campaign_id = b.campaign_id
    where a.user_id = auth.uid() and a.status = 'active' and b.user_id = other);
$$;

-- Can the current user see something shared with an audience?
create or replace function public.can_see(cid uuid, aud text, users uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_gm(cid) or (public.is_member(cid) and (aud = 'party' or (aud = 'some' and auth.uid() = any(coalesce(users, '{}')))));
$$;

create table if not exists public.campaign_invites (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  code text not null unique default upper(substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=0O1Il', ''), 1, 10)),
  label text not null default '' check (char_length(label) <= 80),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0,
  require_approval boolean,
  revoked_at timestamptz
);

create table if not exists public.campaign_activity (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  kind text not null,
  summary text not null check (char_length(summary) <= 500),
  gm_only boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists campaign_activity_idx on public.campaign_activity(campaign_id, created_at desc);

create or replace function public.log_activity(cid uuid, k text, s text, gm boolean default false) returns void
language sql security definer set search_path = '' as $$
  insert into public.campaign_activity (campaign_id, actor, kind, summary, gm_only) values (cid, auth.uid(), k, left(s, 500), gm);
$$;
revoke execute on function public.log_activity(uuid, text, text, boolean) from public, anon, authenticated;

-- Characters (table from the first migration) gain GM visibility and a history for recovery.
alter table public.characters add column if not exists version int not null default 1;

create table if not exists public.character_history (
  id bigint generated always as identity primary key,
  owner uuid not null,
  char_id text not null,
  data jsonb not null,
  changed_by uuid,
  reason text,
  saved_at timestamptz not null default now()
);
create index if not exists character_history_idx on public.character_history(owner, char_id, saved_at desc);

create or replace function public.character_versioning() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.data is distinct from old.data then
      new.version := old.version + 1;
      -- keep one snapshot per 10 minutes of editing, plus every GM change
      if current_setting('sevends.reason', true) is not null and current_setting('sevends.reason', true) <> ''
         or not exists (select 1 from public.character_history h where h.owner = old.owner and h.char_id = old.id and h.saved_at > now() - interval '10 minutes') then
        insert into public.character_history (owner, char_id, data, changed_by, reason)
        values (old.owner, old.id, old.data, auth.uid(), nullif(current_setting('sevends.reason', true), ''));
        delete from public.character_history h where h.owner = old.owner and h.char_id = old.id
          and h.id not in (select id from public.character_history h2 where h2.owner = old.owner and h2.char_id = old.id order by saved_at desc limit 60);
      end if;
    end if;
  elsif tg_op = 'DELETE' then
    insert into public.character_history (owner, char_id, data, changed_by, reason) values (old.owner, old.id, old.data, auth.uid(), 'deleted');
    update public.campaign_members set char_id = null where user_id = old.owner and char_id = old.id;
    return old;
  end if;
  return new;
end $$;
drop trigger if exists characters_versioning on public.characters;
create trigger characters_versioning before update or delete on public.characters for each row execute function public.character_versioning();

create or replace function public.gm_sees_character(o uuid, cid_text text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members m where m.user_id = o and m.char_id = cid_text and m.status = 'active' and public.is_gm(m.campaign_id));
$$;

drop policy if exists "campaign gm: read" on public.characters;
create policy "campaign gm: read" on public.characters for select using (public.gm_sees_character(owner, id));

alter table public.character_history enable row level security;
drop policy if exists "own history: read" on public.character_history;
create policy "own history: read" on public.character_history for select using (owner = (select auth.uid()));

-- ============================================================================================
-- Sessions, codex (quests, NPCs, factions, locations, events, items, lore), GM notes,
-- journal, handouts
-- ============================================================================================
create table if not exists public.campaign_sessions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  number int,
  title text not null default '' check (char_length(title) <= 160),
  starts_at timestamptz,
  duration_min int check (duration_min is null or duration_min between 0 and 1440),
  place text not null default '' check (char_length(place) <= 300),
  objectives text not null default '' check (char_length(objectives) <= 4000),
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  recap text not null default '' check (char_length(recap) <= 20000),
  recap_published boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaign_sessions_idx on public.campaign_sessions(campaign_id, starts_at);
drop trigger if exists sessions_touch on public.campaign_sessions;
create trigger sessions_touch before update on public.campaign_sessions for each row execute function public.touch_updated_at();

create table if not exists public.session_rsvps (
  session_id uuid not null references public.campaign_sessions(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null check (status in ('yes', 'no', 'maybe')),
  note text not null default '' check (char_length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

create table if not exists public.codex (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  kind text not null check (kind in ('quest', 'npc', 'faction', 'location', 'event', 'item', 'lore')),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  summary text not null default '' check (char_length(summary) <= 8000),
  status text not null default '' check (char_length(status) <= 40),
  value int,
  data jsonb not null default '{}'::jsonb,
  audience text not null default 'gm' check (audience in ('gm', 'party', 'some')),
  audience_users uuid[] not null default '{}',
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists codex_idx on public.codex(campaign_id, kind);
drop trigger if exists codex_touch on public.codex;
create trigger codex_touch before update on public.codex for each row execute function public.touch_updated_at();

create table if not exists public.gm_notes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  subject_type text not null default 'campaign' check (subject_type in ('campaign', 'session', 'codex', 'member', 'node', 'encounter')),
  subject_id text not null default '',
  title text not null default '' check (char_length(title) <= 160),
  body text not null default '' check (char_length(body) <= 50000),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists gm_notes_idx on public.gm_notes(campaign_id, subject_type, subject_id);
drop trigger if exists gm_notes_touch on public.gm_notes;
create trigger gm_notes_touch before update on public.gm_notes for each row execute function public.touch_updated_at();

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  author uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'note' check (kind in ('note', 'discovery', 'location', 'npc', 'quest', 'item', 'summary', 'map', 'lore')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null default '' check (char_length(body) <= 20000),
  image_url text check (image_url is null or char_length(image_url) <= 500),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'published', 'gm')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists journal_idx on public.journal_entries(campaign_id, updated_at desc);
drop trigger if exists journal_touch on public.journal_entries;
create trigger journal_touch before update on public.journal_entries for each row execute function public.touch_updated_at();

create or replace function public.journal_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_gm(new.campaign_id) then
    if new.status in ('published', 'gm') and (tg_op = 'INSERT' or new.status is distinct from old.status
        or new.body is distinct from old.body or new.title is distinct from old.title) then
      -- a player editing a published entry sends it back for approval
      if tg_op = 'UPDATE' and old.status = 'published' and new.status = 'published' then new.status := 'submitted';
      else raise exception 'Only the Dungeon Master can publish journal entries'; end if;
    end if;
    if tg_op = 'UPDATE' and (new.author <> old.author or new.campaign_id <> old.campaign_id) then raise exception 'Not allowed'; end if;
  end if;
  return new;
end $$;
drop trigger if exists journal_guard on public.journal_entries;
create trigger journal_guard before insert or update on public.journal_entries for each row execute function public.journal_guard();

create table if not exists public.handouts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'image', 'map')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null default '' check (char_length(body) <= 20000),
  file_path text check (file_path is null or char_length(file_path) <= 400),
  audience text not null default 'gm' check (audience in ('gm', 'party', 'some')),
  audience_users uuid[] not null default '{}',
  revealed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists handouts_idx on public.handouts(campaign_id);

-- ============================================================================================
-- Chat channels, messages, reactions, read markers
-- ============================================================================================
create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  topic text not null default '' check (char_length(topic) <= 200),
  gm_post_only boolean not null default false,
  sort int not null default 0,
  unique (campaign_id, key)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  author uuid references auth.users(id) on delete set null,
  as_name text check (as_name is null or char_length(as_name) <= 80),
  body text not null default '' check (char_length(body) <= 4000),
  reply_to uuid references public.messages(id) on delete set null,
  roll_id uuid,
  attachment_path text check (attachment_path is null or char_length(attachment_path) <= 400),
  handout_id uuid references public.handouts(id) on delete set null,
  mentions uuid[] not null default '{}',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists messages_idx on public.messages(channel_id, created_at desc);
create index if not exists messages_campaign_idx on public.messages(campaign_id, created_at desc);

create or replace function public.message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ch public.channels;
begin
  -- rows written by trusted functions (dice, handouts) set this flag
  if current_setting('sevends.trusted', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    select * into ch from public.channels where id = new.channel_id;
    if ch.campaign_id is distinct from new.campaign_id then raise exception 'Channel is not in this campaign'; end if;
    if ch.gm_post_only and not public.is_gm(new.campaign_id) then raise exception 'Only the Dungeon Master can post in %', ch.name; end if;
    if new.roll_id is not null or new.handout_id is not null or new.pinned then raise exception 'Not allowed'; end if;
    new.author := auth.uid(); new.created_at := now(); new.edited_at := null;
  else
    if new.author is distinct from old.author or new.channel_id <> old.channel_id or new.campaign_id <> old.campaign_id
       or new.roll_id is distinct from old.roll_id or new.handout_id is distinct from old.handout_id or new.created_at <> old.created_at then
      raise exception 'Not allowed';
    end if;
    if new.pinned is distinct from old.pinned and not public.is_gm(new.campaign_id) then raise exception 'Only the Dungeon Master can pin messages'; end if;
    if (new.body is distinct from old.body or new.attachment_path is distinct from old.attachment_path) then
      if old.author is distinct from auth.uid() then raise exception 'You can only edit your own messages'; end if;
      new.edited_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists message_guard on public.messages;
create trigger message_guard before insert or update on public.messages for each row execute function public.message_guard();

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create table if not exists public.channel_reads (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, channel_id)
);

create or replace function public.default_channels() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.channels (campaign_id, key, name, topic, gm_post_only, sort) values
    (new.id, 'general', 'General', 'Anything about the campaign', false, 0),
    (new.id, 'in-character', 'In character', 'Speak as your sailor', false, 1),
    (new.id, 'out-of-character', 'Out of character', 'Table talk, scheduling, rules questions', false, 2),
    (new.id, 'dice', 'Dice rolls', 'Every public roll lands here', true, 3),
    (new.id, 'recaps', 'Session recaps', 'What happened last time', true, 4),
    (new.id, 'announcements', 'Announcements', 'From the Dungeon Master', true, 5)
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists campaign_channels on public.campaigns;
create trigger campaign_channels after insert on public.campaigns for each row execute function public.default_channels();

-- ============================================================================================
-- Private messages
-- ============================================================================================
create table if not exists public.dm_threads (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create table if not exists public.dm_members (
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default '-infinity',
  primary key (thread_id, user_id)
);
create index if not exists dm_members_user_idx on public.dm_members(user_id);
create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  author uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 4000),
  attachment_path text check (attachment_path is null or char_length(attachment_path) <= 400),
  created_at timestamptz not null default now()
);
create index if not exists dm_messages_idx on public.dm_messages(thread_id, created_at desc);

create or replace function public.in_dm(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dm_members d join public.dm_threads th on th.id = d.thread_id
                 where d.thread_id = t and d.user_id = auth.uid() and public.is_member(th.campaign_id));
$$;

create or replace function public.dm_message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select campaign_id from public.dm_threads where id = new.thread_id) is distinct from new.campaign_id then raise exception 'Wrong campaign'; end if;
  new.author := auth.uid(); new.created_at := now();
  update public.dm_threads set last_message_at = now() where id = new.thread_id;
  update public.dm_members set last_read_at = now() where thread_id = new.thread_id and user_id = auth.uid();
  return new;
end $$;
drop trigger if exists dm_message_guard on public.dm_messages;
create trigger dm_message_guard before insert on public.dm_messages for each row execute function public.dm_message_guard();

-- ============================================================================================
-- Dice: rolled on the server, written only by roll_dice(), never editable
-- ============================================================================================
create table if not exists public.dice_rolls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  roller uuid not null references auth.users(id) on delete cascade,
  as_name text not null default '',
  label text not null default '',
  expression text not null,
  mode text not null default 'normal' check (mode in ('normal', 'advantage', 'disadvantage')),
  visibility text not null check (visibility in ('public', 'private', 'gm', 'whisper')),
  whisper_to uuid[] not null default '{}',
  detail jsonb not null,
  total int not null,
  created_at timestamptz not null default now()
);
create index if not exists dice_rolls_idx on public.dice_rolls(campaign_id, created_at desc);

create or replace function public.rand_int(n int) returns int
language plpgsql volatile set search_path = '' as $$
declare v bigint; lim bigint;
begin
  if n < 1 then return 0; end if;
  lim := (4294967296 / n) * n;
  loop
    v := ('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint;
    if v < lim then return (v % n)::int + 1; end if;
  end loop;
end $$;
revoke execute on function public.rand_int(int) from public, anon, authenticated;

-- Expression grammar: terms joined by + or -. A term is NdS (optionally khK / klK / ! for nothing else)
-- or a whole number. Example: 1d20+5, 2d6+1d4+3, 4d6kh3. Mode advantage/disadvantage turns the
-- first d20 term into 2d20 keep highest / lowest.
create or replace function public.roll_dice(
  p_campaign uuid, p_expression text, p_label text default '', p_visibility text default 'public',
  p_whisper_to uuid[] default '{}', p_as_name text default '', p_mode text default 'normal', p_channel text default null
) returns public.dice_rolls
language plpgsql volatile security definer set search_path = '' as $$
declare
  expr text := lower(regexp_replace(coalesce(p_expression, ''), '\s+', '', 'g'));
  m text[]; sign int; cnt int; sides int; keep text; kn int; rolls int[]; kept int[]; i int;
  terms jsonb := '[]'::jsonb; total int := 0; mods int := 0; dice_used int := 0; adv_done boolean := false;
  r public.dice_rolls; ch uuid; who text; mtext text; parts text[] := '{}';
begin
  if auth.uid() is null or not public.is_member(p_campaign) then raise exception 'You are not in this campaign'; end if;
  if p_visibility not in ('public', 'private', 'gm', 'whisper') then raise exception 'Unknown visibility'; end if;
  if p_mode not in ('normal', 'advantage', 'disadvantage') then raise exception 'Unknown mode'; end if;
  if expr = '' or char_length(expr) > 80 or expr !~ '^[+-]?(\d*d\d+(k[hl]\d+)?|\d+)([+-](\d*d\d+(k[hl]\d+)?|\d+))*$' then
    raise exception 'Could not read the dice expression "%"', p_expression;
  end if;
  if p_visibility = 'whisper' and coalesce(array_length(p_whisper_to, 1), 0) = 0 then raise exception 'Choose who the whisper goes to'; end if;
  if p_visibility = 'whisper' and exists (select 1 from unnest(p_whisper_to) u where not exists (
      select 1 from public.campaign_members cm where cm.campaign_id = p_campaign and cm.user_id = u and cm.status = 'active')) then
    raise exception 'Whispers can only go to members of this campaign';
  end if;

  for m in select regexp_matches(expr, '([+-]?)(?:(\d*)d(\d+)(k[hl]\d+)?|(\d+))', 'g') loop
    sign := case when m[1] = '-' then -1 else 1 end;
    if m[3] is not null then
      cnt := coalesce(nullif(m[2], '')::int, 1); sides := m[3]::int; keep := m[4];
      if cnt < 1 or cnt > 100 or sides < 2 or sides > 1000 then raise exception 'Dice must be 1-100 dice of 2-1000 sides'; end if;
      if p_mode <> 'normal' and not adv_done and sides = 20 and cnt = 1 and keep is null then
        cnt := 2; keep := case when p_mode = 'advantage' then 'kh1' else 'kl1' end; adv_done := true;
      end if;
      dice_used := dice_used + cnt; if dice_used > 200 then raise exception 'Too many dice'; end if;
      rolls := '{}';
      for i in 1..cnt loop rolls := rolls || public.rand_int(sides); end loop;
      if keep is not null then
        kn := least(cnt, greatest(1, substr(keep, 3)::int));
        if substr(keep, 2, 1) = 'h' then select array_agg(x order by x desc) into kept from unnest(rolls) x;
        else select array_agg(x order by x asc) into kept from unnest(rolls) x; end if;
        kept := kept[1:kn];
      else kept := rolls; end if;
      total := total + sign * (select coalesce(sum(x), 0) from unnest(kept) x);
      terms := terms || jsonb_build_object('sign', sign, 'count', cnt, 'sides', sides, 'keep', keep, 'rolls', to_jsonb(rolls), 'kept', to_jsonb(kept),
        'subtotal', sign * (select coalesce(sum(x), 0) from unnest(kept) x));
      parts := parts || ((case when sign < 0 then '-' else '' end) || cnt || 'd' || sides || coalesce(keep, '') || ' [' || array_to_string(rolls, ', ') || ']');
    else
      total := total + sign * m[5]::int; mods := mods + sign * m[5]::int;
      terms := terms || jsonb_build_object('sign', sign, 'flat', m[5]::int);
    end if;
  end loop;

  insert into public.dice_rolls (campaign_id, roller, as_name, label, expression, mode, visibility, whisper_to, detail, total)
  values (p_campaign, auth.uid(), left(coalesce(p_as_name, ''), 80), left(coalesce(p_label, ''), 120), expr, p_mode, p_visibility,
          case when p_visibility = 'whisper' then p_whisper_to else '{}' end,
          jsonb_build_object('terms', terms, 'modifier', mods), total)
  returning * into r;

  if p_visibility = 'public' then
    select display_name into who from public.profiles where id = auth.uid();
    mtext := coalesce(nullif(r.as_name, ''), who, 'Someone') || ' rolled ' || coalesce(nullif(r.label, ''), r.expression) || ': '
             || array_to_string(parts, ' + ') || case when mods <> 0 then (case when mods > 0 then ' + ' else ' - ' end) || abs(mods) else '' end
             || ' = ' || total;
    perform set_config('sevends.trusted', 'on', true);
    for ch in select id from public.channels where campaign_id = p_campaign and (key = 'dice' or key = p_channel) loop
      insert into public.messages (campaign_id, channel_id, author, as_name, body, roll_id) values (p_campaign, ch, auth.uid(), nullif(r.as_name, ''), left(mtext, 4000), r.id);
    end loop;
    perform set_config('sevends.trusted', 'off', true);
  end if;
  return r;
end $$;

-- ============================================================================================
-- Monsters, encounters and combatants (GM only), with a player-safe mirror
-- ============================================================================================
create table if not exists public.monsters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists monsters_touch on public.monsters;
create trigger monsters_touch before update on public.monsters for each row execute function public.touch_updated_at();

create table if not exists public.encounters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  node_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  status text not null default 'prepared' check (status in ('prepared', 'active', 'ended')),
  round int not null default 0,
  turn int not null default 0,
  difficulty text not null default '' check (char_length(difficulty) <= 40),
  notes text not null default '' check (char_length(notes) <= 8000),
  rewards jsonb not null default '{}'::jsonb,
  outcome text not null default '' check (char_length(outcome) <= 4000),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
create index if not exists encounters_idx on public.encounters(campaign_id, status);

create table if not exists public.combatants (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.encounters(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  public_name text check (public_name is null or char_length(public_name) <= 120),
  kind text not null default 'monster' check (kind in ('pc', 'ally', 'npc', 'monster')),
  member_user uuid references auth.users(id) on delete set null,
  initiative numeric,
  init_bonus int not null default 0,
  hp int, hp_max int, temp int not null default 0, ac int,
  conditions text[] not null default '{}',
  hidden boolean not null default false,
  defeated boolean not null default false,
  statblock jsonb not null default '{}'::jsonb,
  uses jsonb not null default '{}'::jsonb,
  notes text not null default '' check (char_length(notes) <= 4000),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists combatants_idx on public.combatants(encounter_id);

create table if not exists public.encounter_public (
  encounter_id uuid primary key references public.encounters(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null,
  status text not null,
  round int not null,
  current uuid,
  updated_at timestamptz not null default now()
);
create table if not exists public.combatant_public (
  id uuid primary key references public.combatants(id) on delete cascade,
  encounter_id uuid not null references public.encounters(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null,
  kind text not null,
  member_user uuid,
  initiative numeric,
  health text not null,
  hp int, hp_max int, temp int,
  conditions text[] not null default '{}',
  defeated boolean not null default false,
  ord int not null default 0
);
create index if not exists combatant_public_idx on public.combatant_public(encounter_id);

-- Rebuild the player view of one encounter. Called after any change by the GM.
create or replace function public.sync_encounter_public(eid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.encounters; cur uuid;
begin
  select * into e from public.encounters where id = eid;
  if not found or e.status = 'prepared' then
    delete from public.encounter_public where encounter_id = eid;
    delete from public.combatant_public where encounter_id = eid;
    return;
  end if;
  with ordered as (
    select c.*, row_number() over (order by c.initiative desc nulls last, c.init_bonus desc, c.sort, c.created_at) - 1 as ord
    from public.combatants c where c.encounter_id = eid and not c.hidden)
  select id into cur from ordered where ord = e.turn;
  insert into public.encounter_public (encounter_id, campaign_id, name, status, round, current, updated_at)
  values (eid, e.campaign_id, e.name, e.status, e.round, case when e.status = 'active' then cur end, now())
  on conflict (encounter_id) do update set name = excluded.name, status = excluded.status, round = excluded.round, current = excluded.current, updated_at = now();
  delete from public.combatant_public p where p.encounter_id = eid and not exists (select 1 from public.combatants c where c.id = p.id and not c.hidden);
  insert into public.combatant_public (id, encounter_id, campaign_id, name, kind, member_user, initiative, health, hp, hp_max, temp, conditions, defeated, ord)
  select c.id, c.encounter_id, c.campaign_id, coalesce(nullif(c.public_name, ''), c.name), c.kind, c.member_user,
         c.initiative,
         case when c.defeated or coalesce(c.hp, 1) <= 0 then 'Down'
              when c.hp is null or c.hp_max is null or c.hp_max <= 0 then 'Unknown'
              when c.hp >= c.hp_max then 'Unhurt'
              when c.hp * 2 > c.hp_max then 'Hurt'
              when c.hp * 4 > c.hp_max then 'Bloodied'
              else 'Near death' end,
         case when c.kind in ('pc', 'ally') then c.hp end, case when c.kind in ('pc', 'ally') then c.hp_max end, case when c.kind in ('pc', 'ally') then c.temp end,
         c.conditions, c.defeated,
         (row_number() over (order by c.initiative desc nulls last, c.init_bonus desc, c.sort, c.created_at) - 1)::int
  from public.combatants c where c.encounter_id = eid and not c.hidden
  on conflict (id) do update set name = excluded.name, kind = excluded.kind, initiative = excluded.initiative, health = excluded.health,
    hp = excluded.hp, hp_max = excluded.hp_max, temp = excluded.temp, conditions = excluded.conditions, defeated = excluded.defeated, ord = excluded.ord;
end $$;
revoke execute on function public.sync_encounter_public(uuid) from public, anon, authenticated;

create or replace function public.encounter_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'encounters' then
    if tg_op = 'DELETE' then return old; end if;
    perform public.sync_encounter_public(new.id);
  else
    perform public.sync_encounter_public(case when tg_op = 'DELETE' then old.encounter_id else new.encounter_id end);
  end if;
  return null;
end $$;
drop trigger if exists encounters_sync on public.encounters;
create trigger encounters_sync after insert or update on public.encounters for each row execute function public.encounter_changed();
drop trigger if exists combatants_sync on public.combatants;
create trigger combatants_sync after insert or update or delete on public.combatants for each row execute function public.encounter_changed();

-- ============================================================================================
-- Adventure guide: Adventure > Chapter > Location > Scene, with progress (GM only)
-- ============================================================================================
create table if not exists public.adventure_nodes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  parent_id uuid references public.adventure_nodes(id) on delete cascade,
  kind text not null check (kind in ('adventure', 'chapter', 'location', 'scene')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  sort int not null default 0,
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists adventure_nodes_idx on public.adventure_nodes(campaign_id, parent_id, sort);
drop trigger if exists adventure_nodes_touch on public.adventure_nodes;
create trigger adventure_nodes_touch before update on public.adventure_nodes for each row execute function public.touch_updated_at();

create table if not exists public.scene_progress (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  node_id uuid not null references public.adventure_nodes(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'skipped')),
  decisions jsonb not null default '[]'::jsonb,
  outcome text not null default '' check (char_length(outcome) <= 8000),
  discoveries text not null default '' check (char_length(discoveries) <= 8000),
  bookmarked boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, node_id)
);
drop trigger if exists scene_progress_touch on public.scene_progress;
create trigger scene_progress_touch before update on public.scene_progress for each row execute function public.touch_updated_at();

-- ============================================================================================
-- Row-level security
-- ============================================================================================
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.campaign_invites enable row level security;
alter table public.campaign_activity enable row level security;
alter table public.campaign_sessions enable row level security;
alter table public.session_rsvps enable row level security;
alter table public.codex enable row level security;
alter table public.gm_notes enable row level security;
alter table public.journal_entries enable row level security;
alter table public.handouts enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.channel_reads enable row level security;
alter table public.dm_threads enable row level security;
alter table public.dm_members enable row level security;
alter table public.dm_messages enable row level security;
alter table public.dice_rolls enable row level security;
alter table public.monsters enable row level security;
alter table public.encounters enable row level security;
alter table public.combatants enable row level security;
alter table public.encounter_public enable row level security;
alter table public.combatant_public enable row level security;
alter table public.adventure_nodes enable row level security;
alter table public.scene_progress enable row level security;

do $$
declare r record;
begin
  -- start clean so re-running this file replaces every policy
  for r in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in (
    'profiles','platform_admins','campaigns','campaign_members','campaign_invites','campaign_activity','campaign_sessions','session_rsvps',
    'codex','gm_notes','journal_entries','handouts','channels','messages','message_reactions','channel_reads','dm_threads','dm_members',
    'dm_messages','dice_rolls','monsters','encounters','combatants','encounter_public','combatant_public','adventure_nodes','scene_progress')
  loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop;
end $$;

create policy "profiles: read people you play with" on public.profiles for select using (public.shares_campaign(id) or public.is_admin());
create policy "profiles: edit own" on public.profiles for update using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "admins: read" on public.platform_admins for select using (public.is_admin());

create policy "campaigns: members read" on public.campaigns for select using (public.is_member(id) or public.is_admin()
  or exists (select 1 from public.campaign_members m where m.campaign_id = id and m.user_id = (select auth.uid())));
create policy "campaigns: gm edits" on public.campaigns for update using (public.is_gm(id)) with check (public.is_gm(id));
create policy "campaigns: owner deletes" on public.campaigns for delete using (owner = (select auth.uid()) or public.is_admin());

create policy "members: read roster" on public.campaign_members for select using (
  user_id = (select auth.uid()) or public.is_gm(campaign_id) or (public.is_member(campaign_id) and status = 'active') or public.is_admin());

create policy "invites: gm" on public.campaign_invites for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

create policy "activity: members read" on public.campaign_activity for select using (public.is_member(campaign_id) and (not gm_only or public.is_gm(campaign_id)));

create policy "sessions: members read" on public.campaign_sessions for select using (public.is_member(campaign_id));
create policy "sessions: gm writes" on public.campaign_sessions for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

create policy "rsvp: members read" on public.session_rsvps for select using (public.is_member(campaign_id));
create policy "rsvp: own add" on public.session_rsvps for insert with check (user_id = (select auth.uid()) and public.is_member(campaign_id)
  and exists (select 1 from public.campaign_sessions s where s.id = session_id and s.campaign_id = session_rsvps.campaign_id));
create policy "rsvp: own change" on public.session_rsvps for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.is_member(campaign_id));
create policy "rsvp: own remove" on public.session_rsvps for delete using (user_id = (select auth.uid()));

create policy "codex: see what is shared" on public.codex for select using (public.can_see(campaign_id, audience, audience_users));
create policy "codex: gm writes" on public.codex for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

create policy "gm notes: gm only" on public.gm_notes for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

create policy "journal: read" on public.journal_entries for select using (
  public.is_member(campaign_id) and (author = (select auth.uid()) or public.is_gm(campaign_id) or status = 'published'));
create policy "journal: add" on public.journal_entries for insert with check (author = (select auth.uid()) and public.is_member(campaign_id));
create policy "journal: edit" on public.journal_entries for update using (public.is_member(campaign_id) and (author = (select auth.uid()) or public.is_gm(campaign_id)))
  with check (public.is_member(campaign_id));
create policy "journal: delete" on public.journal_entries for delete using (author = (select auth.uid()) or public.is_gm(campaign_id));

create policy "handouts: see what is shared" on public.handouts for select using (public.can_see(campaign_id, audience, audience_users));
create policy "handouts: gm writes" on public.handouts for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

create policy "channels: members read" on public.channels for select using (public.is_member(campaign_id));
create policy "channels: gm writes" on public.channels for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

create policy "messages: members read" on public.messages for select using (public.is_member(campaign_id));
create policy "messages: members post" on public.messages for insert with check (public.is_member(campaign_id));
create policy "messages: author or gm edits" on public.messages for update using (public.is_member(campaign_id) and (author = (select auth.uid()) or public.is_gm(campaign_id)))
  with check (public.is_member(campaign_id));
create policy "messages: author or gm deletes" on public.messages for delete using (public.is_member(campaign_id) and ((author = (select auth.uid()) and roll_id is null) or public.is_gm(campaign_id)));

create policy "reactions: members read" on public.message_reactions for select using (public.is_member(campaign_id));
create policy "reactions: own add" on public.message_reactions for insert with check (user_id = (select auth.uid()) and public.is_member(campaign_id)
  and exists (select 1 from public.messages m where m.id = message_id and m.campaign_id = message_reactions.campaign_id));
create policy "reactions: own remove" on public.message_reactions for delete using (user_id = (select auth.uid()));

create policy "reads: own" on public.channel_reads for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "dm threads: participants read" on public.dm_threads for select using (public.in_dm(id));
create policy "dm members: participants read" on public.dm_members for select using (public.in_dm(thread_id));
create policy "dm members: mark own read" on public.dm_members for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dm messages: participants read" on public.dm_messages for select using (public.in_dm(thread_id));
create policy "dm messages: participants write" on public.dm_messages for insert with check (public.in_dm(thread_id) and author = (select auth.uid()));

create policy "dice: who may see" on public.dice_rolls for select using (public.is_member(campaign_id) and (
  roller = (select auth.uid()) or visibility = 'public' or (visibility = 'gm' and public.is_gm(campaign_id))
  or (visibility = 'whisper' and (select auth.uid()) = any(whisper_to))));

create policy "monsters: gm" on public.monsters for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "encounters: gm" on public.encounters for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "combatants: gm" on public.combatants for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id)
  and exists (select 1 from public.encounters e where e.id = encounter_id and e.campaign_id = combatants.campaign_id));
create policy "encounter view: members" on public.encounter_public for select using (public.is_member(campaign_id));
create policy "combatant view: members" on public.combatant_public for select using (public.is_member(campaign_id));
create policy "adventure: gm" on public.adventure_nodes for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));
create policy "progress: gm" on public.scene_progress for all using (public.is_gm(campaign_id)) with check (public.is_gm(campaign_id));

-- ============================================================================================
-- Functions the app calls
-- ============================================================================================

create or replace function public.create_campaign(p_name text, p_description text default '', p_settings jsonb default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from public.campaigns where owner = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That is a lot of new campaigns for one day. Try again tomorrow.';
  end if;
  insert into public.campaigns (name, description, owner, settings)
  values (btrim(p_name), coalesce(p_description, ''), auth.uid(),
          '{"starting_level":3,"max_level":20,"require_approval":false,"allow_import":true,"godshards":true,"house_rules":""}'::jsonb || coalesce(p_settings, '{}'::jsonb))
  returning id into cid;
  insert into public.campaign_members (campaign_id, user_id, role, status) values (cid, auth.uid(), 'gm', 'active');
  perform public.log_activity(cid, 'campaign', 'The campaign was created');
  return cid;
end $$;

-- What an invite link shows before joining. Only safe, public facts.
create or replace function public.invite_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare i public.campaign_invites; c public.campaigns; gm text; state text;
begin
  select * into i from public.campaign_invites where code = upper(btrim(p_code));
  if not found then return jsonb_build_object('valid', false, 'reason', 'This invitation does not exist.'); end if;
  select * into c from public.campaigns where id = i.campaign_id;
  state := case when i.revoked_at is not null then 'This invitation was cancelled by the Dungeon Master.'
                when i.expires_at is not null and i.expires_at < now() then 'This invitation has expired.'
                when i.max_uses is not null and i.uses >= i.max_uses then 'This invitation has been used up.'
                when c.status <> 'active' then 'This campaign is archived.' end;
  select p.display_name into gm from public.profiles p where p.id = c.owner;
  return jsonb_build_object('valid', state is null, 'reason', state, 'campaign_id', c.id, 'name', c.name, 'description', left(c.description, 600),
    'art_url', c.art_url, 'gm', gm, 'approval', coalesce(i.require_approval, (c.settings->>'require_approval')::boolean, false),
    'membership', (select status from public.campaign_members where campaign_id = c.id and user_id = auth.uid()));
end $$;

create or replace function public.join_campaign(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.campaign_invites; c public.campaigns; st text; existing text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into i from public.campaign_invites where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'This invitation does not exist.'; end if;
  select * into c from public.campaigns where id = i.campaign_id;
  select status into existing from public.campaign_members where campaign_id = c.id and user_id = auth.uid();
  if existing is not null then return jsonb_build_object('campaign_id', c.id, 'status', existing); end if;
  if i.revoked_at is not null or (i.expires_at is not null and i.expires_at < now()) or (i.max_uses is not null and i.uses >= i.max_uses) or c.status <> 'active' then
    raise exception 'This invitation is no longer valid.';
  end if;
  st := case when coalesce(i.require_approval, (c.settings->>'require_approval')::boolean, false) then 'pending' else 'active' end;
  insert into public.campaign_members (campaign_id, user_id, role, status) values (c.id, auth.uid(), 'player', st);
  update public.campaign_invites set uses = uses + 1 where id = i.id;
  perform public.log_activity(c.id, 'member', coalesce((select display_name from public.profiles where id = auth.uid()), 'A sailor')
    || case when st = 'pending' then ' asked to join' else ' joined the crew' end, st = 'pending');
  return jsonb_build_object('campaign_id', c.id, 'status', st);
end $$;

create or replace function public.manage_member(p_campaign uuid, p_user uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare who text; c public.campaigns;
begin
  select * into c from public.campaigns where id = p_campaign;
  if p_action = 'leave' then
    if p_user <> auth.uid() then raise exception 'Not allowed'; end if;
    if c.owner = auth.uid() then raise exception 'The campaign owner cannot leave. Archive the campaign instead.'; end if;
  elsif not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that';
  end if;
  if p_user = c.owner and p_action in ('remove', 'demote') then raise exception 'The campaign owner keeps the Dungeon Master seat'; end if;
  select display_name into who from public.profiles where id = p_user;
  if p_action = 'approve' then
    update public.campaign_members set status = 'active', joined_at = now() where campaign_id = p_campaign and user_id = p_user and status = 'pending';
    perform public.log_activity(p_campaign, 'member', coalesce(who, 'A sailor') || ' joined the crew');
  elsif p_action in ('remove', 'reject', 'leave') then
    delete from public.campaign_members where campaign_id = p_campaign and user_id = p_user;
    delete from public.dm_members d using public.dm_threads t where t.id = d.thread_id and t.campaign_id = p_campaign and d.user_id = p_user;
    if p_action <> 'reject' then perform public.log_activity(p_campaign, 'member', coalesce(who, 'A sailor') || ' left the crew'); end if;
  elsif p_action = 'promote' then
    update public.campaign_members set role = 'gm' where campaign_id = p_campaign and user_id = p_user and status = 'active';
    perform public.log_activity(p_campaign, 'member', coalesce(who, 'A sailor') || ' is now a Dungeon Master', true);
  elsif p_action = 'demote' then
    update public.campaign_members set role = 'player' where campaign_id = p_campaign and user_id = p_user;
  else raise exception 'Unknown action'; end if;
end $$;

-- A player chooses which of their characters plays in a campaign.
create or replace function public.select_character(p_campaign uuid, p_char text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.campaigns; ch public.characters; lvl int; startl int; maxl int; nm text;
begin
  if not public.is_member(p_campaign) then raise exception 'You are not in this campaign'; end if;
  select * into c from public.campaigns where id = p_campaign;
  if p_char is null then
    update public.campaign_members set char_id = null where campaign_id = p_campaign and user_id = auth.uid();
    return;
  end if;
  select * into ch from public.characters where owner = auth.uid() and id = p_char;
  if not found then raise exception 'That character is not saved to your account yet. Open it in the character builder while signed in, then try again.'; end if;
  if exists (select 1 from public.campaign_members where user_id = auth.uid() and char_id = p_char and campaign_id <> p_campaign) then
    raise exception 'That character already sails in another campaign';
  end if;
  lvl := coalesce((ch.data->>'level')::int, 1);
  startl := coalesce((c.settings->>'starting_level')::int, 3);
  maxl := coalesce((c.settings->>'max_level')::int, 20);
  if lvl > maxl then raise exception 'This campaign allows characters up to level %', maxl; end if;
  if not coalesce((c.settings->>'allow_import')::boolean, true) and lvl <> startl then
    raise exception 'This campaign needs a new character at level %', startl;
  end if;
  if jsonb_typeof(c.settings->'allowed_peoples') = 'array' and jsonb_array_length(c.settings->'allowed_peoples') > 0
     and not (c.settings->'allowed_peoples') ? coalesce(ch.data->>'people', '') then
    raise exception 'This campaign does not allow % characters', ch.data->>'people';
  end if;
  if not coalesce((c.settings->>'godshards')::boolean, true) and coalesce((ch.data->'godshard'->>'bound')::boolean, false) then
    raise exception 'Godshards are not used in this campaign';
  end if;
  update public.campaign_members set char_id = p_char where campaign_id = p_campaign and user_id = auth.uid();
  nm := coalesce(ch.data->>'name', ch.name, 'A sailor');
  perform public.log_activity(p_campaign, 'character', nm || ' joined the party');
end $$;

-- Party roster that every member may see. Full sheets go only to the GM (policy on characters).
create or replace function public.party(p_campaign uuid) returns table (
  user_id uuid, display_name text, avatar_url text, role text, status text, char_id text, char_name text, people text, level int,
  portrait text, crew_role text, home text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, p.avatar_url, m.role, m.status, m.char_id,
         coalesce(ch.data->>'name', ch.name), ch.data->>'people', (ch.data->>'level')::int,
         case when ch.data->>'portrait' like 'data:image/%' and char_length(ch.data->>'portrait') < 400000 then ch.data->>'portrait' end,
         ch.data->>'crewRole', ch.data->>'home'
  from public.campaign_members m
  join public.profiles p on p.id = m.user_id
  left join public.characters ch on ch.owner = m.user_id and ch.id = m.char_id
  where m.campaign_id = p_campaign and public.is_member(p_campaign) and (m.status = 'active' or public.is_gm(p_campaign))
  order by m.role, p.display_name;
$$;

-- GM changes to a player's sheet. patch keys replace top-level keys of the character.
create or replace function public.gm_update_character(p_campaign uuid, p_user uuid, p_patch jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cid text; d jsonb; nm text;
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  select char_id into cid from public.campaign_members where campaign_id = p_campaign and user_id = p_user and status = 'active';
  if cid is null then raise exception 'That player has not chosen a character yet'; end if;
  if jsonb_typeof(p_patch) <> 'object' or p_patch ? 'id' then raise exception 'Bad change'; end if;
  perform set_config('sevends.reason', left(coalesce(nullif(p_reason, ''), 'Dungeon Master change'), 200), true);
  update public.characters set data = data || p_patch, name = coalesce(p_patch->>'name', name), updated_at = now()
   where owner = p_user and id = cid returning data into d;
  perform set_config('sevends.reason', '', true);
  nm := coalesce(d->>'name', 'A sailor');
  if coalesce(p_reason, '') <> '' then perform public.log_activity(p_campaign, 'character', p_reason, true); end if;
  return d;
end $$;

-- Rewards: experience, coins and items for one or more characters, applied on the server.
create or replace function public.gm_award(p_campaign uuid, p_users uuid[], p_xp int default 0, p_coins jsonb default '{}', p_items jsonb default '[]', p_reason text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid; cid text; d jsonb; n int := 0; k text; it jsonb; gear jsonb; found_it boolean; i int; names text[] := '{}';
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  perform set_config('sevends.reason', left(coalesce(nullif(p_reason, ''), 'Reward'), 200), true);
  foreach u in array p_users loop
    select char_id into cid from public.campaign_members where campaign_id = p_campaign and user_id = u and status = 'active';
    continue when cid is null;
    select data into d from public.characters where owner = u and id = cid for update;
    continue when d is null;
    if coalesce(p_xp, 0) <> 0 then d := jsonb_set(d, '{xp}', to_jsonb(greatest(0, coalesce((d->>'xp')::int, 0) + p_xp))); end if;
    for k in select jsonb_object_keys(coalesce(p_coins, '{}'::jsonb)) loop
      if k in ('star', 'crown', 'sail', 'shell') then
        d := jsonb_set(d, array['coins', k], to_jsonb(greatest(0, coalesce((d->'coins'->>k)::int, 0) + coalesce((p_coins->>k)::int, 0))), true);
      end if;
    end loop;
    gear := coalesce(d->'gear', '[]'::jsonb);
    for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      continue when coalesce(btrim(it->>'item'), '') = '';
      found_it := false;
      for i in 0 .. jsonb_array_length(gear) - 1 loop
        if gear->i->>'item' = it->>'item' then
          gear := jsonb_set(gear, array[i::text, 'qty'], to_jsonb(coalesce((gear->i->>'qty')::int, 0) + coalesce((it->>'qty')::int, 1)));
          found_it := true; exit;
        end if;
      end loop;
      if not found_it then
        gear := gear || jsonb_build_object('item', left(it->>'item', 120), 'qty', coalesce((it->>'qty')::int, 1), 'uses', '', 'loc', 'Pack', 'note', left(coalesce(it->>'note', ''), 300));
      end if;
    end loop;
    d := jsonb_set(d, '{gear}', gear);
    update public.characters set data = d, updated_at = now() where owner = u and id = cid;
    names := names || coalesce(d->>'name', 'a sailor'); n := n + 1;
  end loop;
  perform set_config('sevends.reason', '', true);
  if n > 0 then perform public.log_activity(p_campaign, 'reward', 'Rewards for ' || array_to_string(names, ', ') || coalesce(': ' || nullif(p_reason, ''), '')); end if;
  return n;
end $$;

-- Start a private conversation with other members of the same campaign.
create or replace function public.start_dm(p_campaign uuid, p_users uuid[], p_title text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid; u uuid; everyone uuid[];
begin
  if not public.is_member(p_campaign) then raise exception 'You are not in this campaign'; end if;
  everyone := array(select distinct x from unnest(p_users || auth.uid()) x where x is not null);
  if array_length(everyone, 1) < 2 then raise exception 'Choose who to message'; end if;
  foreach u in array everyone loop
    if not exists (select 1 from public.campaign_members where campaign_id = p_campaign and user_id = u and status = 'active') then
      raise exception 'Everyone in a private conversation must be in this campaign';
    end if;
  end loop;
  -- reuse an existing untitled conversation with exactly these people
  if coalesce(p_title, '') = '' then
    select th.id into t from public.dm_threads th where th.campaign_id = p_campaign and th.title = ''
      and (select array_agg(user_id order by user_id) from public.dm_members where thread_id = th.id) = (select array_agg(x order by x) from unnest(everyone) x)
    limit 1;
    if t is not null then return t; end if;
  end if;
  insert into public.dm_threads (campaign_id, created_by, title) values (p_campaign, auth.uid(), left(coalesce(p_title, ''), 120)) returning id into t;
  insert into public.dm_members (thread_id, user_id) select t, x from unnest(everyone) x;
  return t;
end $$;

-- Mark a channel read.
create or replace function public.mark_read(p_channel uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.channel_reads (user_id, channel_id, last_read_at)
  select auth.uid(), p_channel, now() where exists (select 1 from public.channels c where c.id = p_channel and public.is_member(c.campaign_id))
  on conflict (user_id, channel_id) do update set last_read_at = now();
$$;

-- Unread counts for one campaign: per channel, plus private conversations.
create or replace function public.unread(p_campaign uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'channels', coalesce((select jsonb_object_agg(c.id, n) from (
        select c.id, (select count(*) from public.messages m where m.channel_id = c.id and m.author is distinct from auth.uid()
                      and m.created_at > coalesce((select last_read_at from public.channel_reads r where r.channel_id = c.id and r.user_id = auth.uid()), '-infinity')) n
        from public.channels c where c.campaign_id = p_campaign) c where n > 0), '{}'::jsonb),
    'mentions', (select count(*) from public.messages m where m.campaign_id = p_campaign and auth.uid() = any(m.mentions)
                 and m.created_at > coalesce((select last_read_at from public.channel_reads r where r.channel_id = m.channel_id and r.user_id = auth.uid()), '-infinity')),
    'dms', coalesce((select jsonb_object_agg(d.thread_id, n) from (
        select d.thread_id, (select count(*) from public.dm_messages x where x.thread_id = d.thread_id and x.author <> auth.uid() and x.created_at > d.last_read_at) n
        from public.dm_members d join public.dm_threads t on t.id = d.thread_id where d.user_id = auth.uid() and t.campaign_id = p_campaign) d where n > 0), '{}'::jsonb))
  where public.is_member(p_campaign);
$$;

-- Everything the dashboard needs in one call.
create or replace function public.my_campaigns() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'sort_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'description', c.description, 'art_url', c.art_url, 'status', c.status, 'settings', c.settings,
      'role', m.role, 'membership', m.status, 'owner', c.owner,
      'sort_at', greatest(c.updated_at, (select max(created_at) from public.messages where campaign_id = c.id)),
      'gms', (select coalesce(jsonb_agg(p.display_name), '[]') from public.campaign_members g join public.profiles p on p.id = g.user_id where g.campaign_id = c.id and g.role = 'gm' and g.status = 'active'),
      'roster', case when m.status = 'active' then (select coalesce(jsonb_agg(jsonb_build_object('name', p.display_name, 'character', coalesce(ch.data->>'name', ch.name), 'level', (ch.data->>'level')::int)), '[]')
                  from public.campaign_members g join public.profiles p on p.id = g.user_id left join public.characters ch on ch.owner = g.user_id and ch.id = g.char_id
                  where g.campaign_id = c.id and g.role = 'player' and g.status = 'active') else '[]'::jsonb end,
      'pending', case when m.role = 'gm' then (select count(*) from public.campaign_members g where g.campaign_id = c.id and g.status = 'pending') else 0 end,
      'character', (select jsonb_build_object('id', ch.id, 'name', coalesce(ch.data->>'name', ch.name), 'level', (ch.data->>'level')::int, 'people', ch.data->>'people')
                    from public.characters ch where ch.owner = auth.uid() and ch.id = m.char_id),
      'next_session', case when m.status = 'active' then (select jsonb_build_object('id', s.id, 'title', s.title, 'starts_at', s.starts_at, 'status', s.status)
                    from public.campaign_sessions s where s.campaign_id = c.id and s.status in ('scheduled', 'live') and (s.starts_at is null or s.starts_at > now() - interval '12 hours')
                    order by s.status = 'live' desc, s.starts_at nulls last limit 1) end,
      'unread', case when m.status = 'active' then
                  (select count(*) from public.messages x join public.channels ch2 on ch2.id = x.channel_id where x.campaign_id = c.id and x.author is distinct from auth.uid()
                    and x.created_at > coalesce((select last_read_at from public.channel_reads r where r.channel_id = ch2.id and r.user_id = auth.uid()), '-infinity'))
                + (select count(*) from public.dm_messages x join public.dm_members d on d.thread_id = x.thread_id and d.user_id = auth.uid()
                    where x.campaign_id = c.id and x.author <> auth.uid() and x.created_at > d.last_read_at) else 0 end,
      'activity', case when m.status = 'active' then (select coalesce(jsonb_agg(a), '[]') from (select jsonb_build_object('summary', summary, 'at', created_at) a from public.campaign_activity
                    where campaign_id = c.id and (not gm_only or m.role = 'gm') order by created_at desc limit 4) q) else '[]'::jsonb end
    ) x
    from public.campaign_members m join public.campaigns c on c.id = m.campaign_id
    where m.user_id = auth.uid()
  ) q;
$$;

-- Reveal a handout to players and drop a note in chat.
create or replace function public.reveal_handout(p_handout uuid, p_audience text, p_users uuid[] default '{}', p_announce boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.handouts; ch uuid;
begin
  select * into h from public.handouts where id = p_handout;
  if not found or not public.is_gm(h.campaign_id) then raise exception 'Only the Dungeon Master can do that'; end if;
  if p_audience not in ('gm', 'party', 'some') then raise exception 'Unknown audience'; end if;
  update public.handouts set audience = p_audience, audience_users = coalesce(p_users, '{}'), revealed_at = case when p_audience = 'gm' then null else now() end where id = p_handout;
  if p_announce and p_audience = 'party' then
    select id into ch from public.channels where campaign_id = h.campaign_id and key = 'general';
    perform set_config('sevends.trusted', 'on', true);
    insert into public.messages (campaign_id, channel_id, author, body, handout_id) values (h.campaign_id, ch, auth.uid(), 'Shared a handout: ' || h.title, h.id);
    perform set_config('sevends.trusted', 'off', true);
    perform public.log_activity(h.campaign_id, 'handout', 'New handout: ' || h.title);
  end if;
end $$;

-- Publish a session recap to the recap channel.
create or replace function public.publish_recap(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.campaign_sessions; ch uuid;
begin
  select * into s from public.campaign_sessions where id = p_session;
  if not found or not public.is_gm(s.campaign_id) then raise exception 'Only the Dungeon Master can do that'; end if;
  update public.campaign_sessions set recap_published = true where id = p_session;
  select id into ch from public.channels where campaign_id = s.campaign_id and key = 'recaps';
  perform set_config('sevends.trusted', 'on', true);
  insert into public.messages (campaign_id, channel_id, author, body) values (s.campaign_id, ch, auth.uid(),
    left('Recap' || coalesce(' of session ' || s.number, '') || coalesce(': ' || nullif(s.title, ''), '') || E'\n\n' || s.recap, 4000));
  perform set_config('sevends.trusted', 'off', true);
  perform public.log_activity(s.campaign_id, 'session', 'Recap published' || coalesce(' for session ' || s.number, ''));
end $$;

-- Copy a whole campaign out as JSON (GM backup). Includes GM-only material, so GM only.
create or replace function public.export_campaign(p_campaign uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can export a campaign'; end if;
  return jsonb_build_object(
    'exported_at', now(), 'format', '7ds-campaign-1',
    'campaign', (select to_jsonb(c) from public.campaigns c where id = p_campaign),
    'members', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from public.campaign_members m where campaign_id = p_campaign),
    'characters', (select coalesce(jsonb_agg(jsonb_build_object('owner', ch.owner, 'id', ch.id, 'data', ch.data)), '[]') from public.characters ch
                   join public.campaign_members m on m.user_id = ch.owner and m.char_id = ch.id and m.campaign_id = p_campaign),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.campaign_sessions s where campaign_id = p_campaign),
    'codex', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.codex x where campaign_id = p_campaign),
    'gm_notes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gm_notes x where campaign_id = p_campaign),
    'journal', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.journal_entries x where campaign_id = p_campaign),
    'handouts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.handouts x where campaign_id = p_campaign),
    'adventure', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.adventure_nodes x where campaign_id = p_campaign),
    'progress', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.scene_progress x where campaign_id = p_campaign),
    'monsters', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.monsters x where campaign_id = p_campaign),
    'encounters', (select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('combatants', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.combatants c where c.encounter_id = e.id))), '[]')
                   from public.encounters e where campaign_id = p_campaign),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by created_at), '[]') from public.messages x where campaign_id = p_campaign));
end $$;

-- Restore an earlier version of your own character.
create or replace function public.restore_character(p_history bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.character_history;
begin
  select * into h from public.character_history where id = p_history and owner = auth.uid();
  if not found then raise exception 'Not found'; end if;
  perform set_config('sevends.reason', 'Restored an earlier version', true);
  insert into public.characters (owner, id, name, data, updated_at) values (h.owner, h.char_id, h.data->>'name', h.data, now())
  on conflict (owner, id) do update set data = excluded.data, name = excluded.name, updated_at = now();
end $$;

-- ============================================================================================
-- Storage: public bucket for campaign art and avatars; private bucket for handouts, maps and chat images
-- Paths: art/<campaign id>/..., avatar/<user id>/..., files/<campaign id>/gm/..., files/<campaign id>/shared/<user id>/...
-- ============================================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('art', 'art', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 26214400, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 26214400, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'];

create or replace function public.storage_cid(path text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin return split_part(path, '/', 1)::uuid; exception when others then return null; end $$;

create or replace function public.can_read_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(path, '/', 2) = 'shared' then public.is_member(public.storage_cid(path))
    when split_part(path, '/', 2) = 'gm' then public.is_gm(public.storage_cid(path))
      or exists (select 1 from public.handouts h where h.file_path = path and public.can_see(h.campaign_id, h.audience, h.audience_users))
    else false end;
$$;

drop policy if exists "7ds art: read" on storage.objects;
drop policy if exists "7ds art: upload" on storage.objects;
drop policy if exists "7ds art: change" on storage.objects;
drop policy if exists "7ds art: delete" on storage.objects;
drop policy if exists "7ds files: read" on storage.objects;
drop policy if exists "7ds files: upload" on storage.objects;
drop policy if exists "7ds files: delete" on storage.objects;

create policy "7ds art: read" on storage.objects for select using (bucket_id = 'art');
create policy "7ds art: upload" on storage.objects for insert to authenticated with check (bucket_id = 'art' and (
  (split_part(name, '/', 1) = 'campaign' and public.is_gm(public.storage_cid(split_part(name, '/', 2) || '/x')))
  or (split_part(name, '/', 1) = 'avatar' and split_part(name, '/', 2) = (select auth.uid())::text)));
create policy "7ds art: change" on storage.objects for update to authenticated using (bucket_id = 'art' and owner_id = (select auth.uid())::text);
create policy "7ds art: delete" on storage.objects for delete to authenticated using (bucket_id = 'art' and owner_id = (select auth.uid())::text);
create policy "7ds files: read" on storage.objects for select to authenticated using (bucket_id = 'files' and public.can_read_file(name));
create policy "7ds files: upload" on storage.objects for insert to authenticated with check (bucket_id = 'files' and (
  (split_part(name, '/', 2) = 'gm' and public.is_gm(public.storage_cid(name)))
  or (split_part(name, '/', 2) = 'shared' and split_part(name, '/', 3) = (select auth.uid())::text and public.is_member(public.storage_cid(name)))));
create policy "7ds files: delete" on storage.objects for delete to authenticated using (bucket_id = 'files' and (owner_id = (select auth.uid())::text
  or (split_part(name, '/', 2) = 'gm' and public.is_gm(public.storage_cid(name)))));

-- ============================================================================================
-- Grants (new Supabase projects do not expose tables automatically)
-- ============================================================================================
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.platform_admins to authenticated;
grant select, update, delete on public.campaigns to authenticated;
grant select on public.campaign_members to authenticated;
grant select, insert, update, delete on public.campaign_invites to authenticated;
grant select on public.campaign_activity to authenticated;
grant select, insert, update, delete on public.campaign_sessions, public.session_rsvps, public.codex, public.gm_notes,
  public.journal_entries, public.handouts, public.channels, public.messages, public.message_reactions, public.channel_reads,
  public.monsters, public.encounters, public.combatants, public.adventure_nodes, public.scene_progress to authenticated;
grant select on public.dm_threads to authenticated;
grant select, update (last_read_at) on public.dm_members to authenticated;
grant select, insert on public.dm_messages to authenticated;
grant select on public.dice_rolls, public.encounter_public, public.combatant_public, public.character_history to authenticated;
grant select, insert, update, delete on public.characters to authenticated;

revoke execute on all functions in schema public from anon;
grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.create_campaign(text, text, jsonb), public.join_campaign(text), public.manage_member(uuid, uuid, text),
  public.select_character(uuid, text), public.party(uuid), public.gm_update_character(uuid, uuid, jsonb, text),
  public.gm_award(uuid, uuid[], int, jsonb, jsonb, text), public.start_dm(uuid, uuid[], text), public.mark_read(uuid), public.unread(uuid),
  public.my_campaigns(), public.reveal_handout(uuid, text, uuid[], boolean), public.publish_recap(uuid), public.export_campaign(uuid),
  public.restore_character(bigint), public.roll_dice(uuid, text, text, text, uuid[], text, text, text),
  public.is_member(uuid), public.is_gm(uuid), public.is_admin() to authenticated;

-- ============================================================================================
-- Realtime: these tables stream changes to the people allowed to read them
-- ============================================================================================
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
  foreach t in array array['messages','message_reactions','dm_messages','dm_threads','dice_rolls','encounter_public','combatant_public',
                           'campaign_members','campaign_sessions','session_rsvps','handouts','codex','journal_entries','characters','campaign_activity',
                           'encounters','combatants']
  loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
