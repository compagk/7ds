-- Reference library and published adventures.
-- Books are stored as searchable sections. Player books can be read by anyone signed in; GM books,
-- the Godshard reference and adventure templates only by people who are a Dungeon Master in at
-- least one campaign. Content is loaded by a platform administrator from the Administration page.

create table if not exists public.library_docs (
  doc text primary key check (doc ~ '^[a-z0-9-]{1,60}$'),
  title text not null,
  kind text not null default 'book' check (kind in ('book', 'adventure')),
  audience text not null default 'gm' check (audience in ('player', 'gm')),
  summary text not null default '',
  pdf_path text,
  sort int not null default 0,
  toc jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.library_sections (
  doc text not null references public.library_docs(doc) on delete cascade,
  id text not null,
  ord int not null,
  level int not null default 1,
  title text not null,
  page int,
  pdf_page int,
  pages int[] not null default '{}',
  html text not null default '',
  body text not null default '',
  primary key (doc, id)
);
alter table public.library_sections add column if not exists pdf_page int;
create index if not exists library_sections_ord on public.library_sections(doc, ord);
create index if not exists library_sections_fts on public.library_sections using gin (to_tsvector('english', title || ' ' || body));

create table if not exists public.library_adventure (
  doc text not null references public.library_docs(doc) on delete cascade,
  id text not null,
  parent text,
  kind text not null check (kind in ('adventure', 'chapter', 'location', 'scene')),
  title text not null,
  sort int not null default 0,
  content jsonb not null default '{}'::jsonb,
  primary key (doc, id)
);

create table if not exists public.library_bookmarks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  doc text not null,
  section text not null,
  title text not null default '',
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_id, doc, section)
);

create or replace function public.is_any_gm() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members where user_id = auth.uid() and role = 'gm' and status = 'active') or public.is_admin();
$$;

create or replace function public.can_read_doc(d text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.library_docs x where x.doc = d and (x.audience = 'player' or public.is_any_gm()));
$$;

alter table public.library_docs enable row level security;
alter table public.library_sections enable row level security;
alter table public.library_adventure enable row level security;
alter table public.library_bookmarks enable row level security;

drop policy if exists "library docs: read" on public.library_docs;
drop policy if exists "library sections: read" on public.library_sections;
drop policy if exists "library adventure: gms" on public.library_adventure;
drop policy if exists "bookmarks: own" on public.library_bookmarks;
create policy "library docs: read" on public.library_docs for select to authenticated using (audience = 'player' or public.is_any_gm());
create policy "library sections: read" on public.library_sections for select to authenticated using (public.can_read_doc(doc));
create policy "library adventure: gms" on public.library_adventure for select to authenticated using (public.is_any_gm());
create policy "bookmarks: own" on public.library_bookmarks for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.library_docs, public.library_sections, public.library_adventure to authenticated;
grant select, insert, update, delete on public.library_bookmarks to authenticated;

-- Search inside the books you may read.
create or replace function public.library_search(p_query text, p_doc text default null) returns table (doc text, id text, title text, page int, snippet text, rank real)
language sql stable security definer set search_path = '' as $$
  select s.doc, s.id, s.title, s.page,
         ts_headline('english', s.body, websearch_to_tsquery('english', p_query), 'MaxWords=28, MinWords=12, StartSel=<mark>, StopSel=</mark>, MaxFragments=1'),
         ts_rank(to_tsvector('english', s.title || ' ' || s.body), websearch_to_tsquery('english', p_query)) + case when s.title ilike '%' || p_query || '%' then 1 else 0 end
  from public.library_sections s
  where public.can_read_doc(s.doc) and (p_doc is null or s.doc = p_doc)
    and (to_tsvector('english', s.title || ' ' || s.body) @@ websearch_to_tsquery('english', p_query) or s.title ilike '%' || p_query || '%')
  order by 6 desc limit 60;
$$;

create or replace function public.library_adventures() returns table (doc text, title text, summary text, scenes bigint)
language sql stable security definer set search_path = '' as $$
  select d.doc, d.title, d.summary, (select count(*) from public.library_adventure a where a.doc = d.doc and a.kind = 'scene')
  from public.library_docs d where d.kind = 'adventure' and public.is_any_gm() order by d.sort, d.title;
$$;

create or replace function public.library_pdf(p_doc text) returns text
language sql stable security definer set search_path = '' as $$
  select pdf_path from public.library_docs where doc = p_doc and public.can_read_doc(p_doc);
$$;

-- Copy a published adventure into a campaign's guide.
create or replace function public.import_adventure(p_campaign uuid, p_doc text) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; base int;
begin
  if not public.is_gm(p_campaign) then raise exception 'Only the Dungeon Master can do that'; end if;
  create temp table if not exists _map (old text primary key, new uuid) on commit drop;
  delete from _map where true;
  insert into _map select id, gen_random_uuid() from public.library_adventure where doc = p_doc;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'That adventure is not installed'; end if;
  select coalesce(max(sort) + 1, 0) into base from public.adventure_nodes where campaign_id = p_campaign and parent_id is null;
  insert into public.adventure_nodes (id, campaign_id, parent_id, kind, title, sort, content)
  select m.new, p_campaign, pm.new, a.kind, a.title, case when a.parent is null then a.sort + base else a.sort end,
         case when jsonb_typeof(a.content->'decisions') = 'array' then jsonb_set(a.content, '{decisions}', (
           select coalesce(jsonb_agg(case when d ? 'next' then jsonb_set(d, '{next}', coalesce(to_jsonb((select x.new from _map x where x.old = d->>'next')), 'null'::jsonb)) else d end), '[]'::jsonb)
           from jsonb_array_elements(a.content->'decisions') d)) else a.content end
  from public.library_adventure a join _map m on m.old = a.id left join _map pm on pm.old = a.parent
  where a.doc = p_doc
  order by (a.kind = 'adventure') desc, (a.kind = 'chapter') desc, (a.kind = 'location') desc;
  perform public.log_activity(p_campaign, 'adventure', 'Loaded the adventure ' || (select title from public.library_docs where doc = p_doc), true);
  return n;
end $$;

-- Administrators load books and adventures in batches from the Administration page.
create or replace function public.admin_library_doc(p_doc jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  insert into public.library_docs (doc, title, kind, audience, summary, pdf_path, sort, toc, updated_at)
  values (p_doc->>'doc', p_doc->>'title', coalesce(p_doc->>'kind', 'book'), coalesce(p_doc->>'audience', 'gm'), coalesce(p_doc->>'summary', ''),
          p_doc->>'pdf_path', coalesce((p_doc->>'sort')::int, 0), coalesce(p_doc->'toc', '[]'::jsonb), now())
  on conflict (doc) do update set title = excluded.title, kind = excluded.kind, audience = excluded.audience, summary = excluded.summary,
    pdf_path = coalesce(excluded.pdf_path, public.library_docs.pdf_path), sort = excluded.sort, toc = excluded.toc, updated_at = now();
  if coalesce((p_doc->>'replace')::boolean, true) then
    delete from public.library_sections where doc = p_doc->>'doc';
    delete from public.library_adventure where doc = p_doc->>'doc';
  end if;
end $$;

create or replace function public.admin_library_sections(p_doc text, p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  insert into public.library_sections (doc, id, ord, level, title, page, pdf_page, pages, html, body)
  select p_doc, r->>'id', (r->>'ord')::int, coalesce((r->>'level')::int, 1), r->>'title', (r->>'page')::int, (r->>'pdf_page')::int,
         coalesce(array(select jsonb_array_elements_text(r->'pages')::int), '{}'), coalesce(r->>'html', ''), coalesce(r->>'body', '')
  from jsonb_array_elements(p_rows) r
  on conflict (doc, id) do update set ord = excluded.ord, level = excluded.level, title = excluded.title, page = excluded.page, pdf_page = excluded.pdf_page, pages = excluded.pages, html = excluded.html, body = excluded.body;
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.admin_library_adventure(p_doc text, p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  insert into public.library_adventure (doc, id, parent, kind, title, sort, content)
  select p_doc, r->>'id', r->>'parent', r->>'kind', r->>'title', coalesce((r->>'sort')::int, 0), coalesce(r->'content', '{}'::jsonb)
  from jsonb_array_elements(p_rows) r
  on conflict (doc, id) do update set parent = excluded.parent, kind = excluded.kind, title = excluded.title, sort = excluded.sort, content = excluded.content;
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.admin_set_pdf(p_doc text, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  update public.library_docs set pdf_path = p_path, updated_at = now() where doc = p_doc;
end $$;

-- Platform-wide overview for administrators.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'campaigns', (select count(*) from public.campaigns),
    'characters', (select count(*) from public.characters),
    'messages', (select count(*) from public.messages),
    'docs', (select coalesce(jsonb_agg(jsonb_build_object('doc', d.doc, 'title', d.title, 'audience', d.audience, 'kind', d.kind, 'pdf', d.pdf_path is not null,
        'sections', (select count(*) from public.library_sections s where s.doc = d.doc), 'nodes', (select count(*) from public.library_adventure a where a.doc = d.doc), 'updated_at', d.updated_at) order by d.sort), '[]')
      from public.library_docs d),
    'recent_campaigns', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('name', c.name, 'created_at', c.created_at, 'members', (select count(*) from public.campaign_members m where m.campaign_id = c.id)) x
      from public.campaigns c order by c.created_at desc limit 20) q));
end $$;

-- Storage for book PDFs and book images: <doc>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library', 'library', false, 52428800, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "7ds library: read" on storage.objects;
drop policy if exists "7ds library: admin upload" on storage.objects;
drop policy if exists "7ds library: admin change" on storage.objects;
drop policy if exists "7ds library: admin delete" on storage.objects;
create policy "7ds library: read" on storage.objects for select to authenticated using (bucket_id = 'library' and public.can_read_doc(split_part(name, '/', 1)));
create policy "7ds library: admin upload" on storage.objects for insert to authenticated with check (bucket_id = 'library' and public.is_admin());
create policy "7ds library: admin change" on storage.objects for update to authenticated using (bucket_id = 'library' and public.is_admin());
create policy "7ds library: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'library' and public.is_admin());

revoke execute on all functions in schema public from anon;
grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.library_search(text, text), public.library_adventures(), public.library_pdf(text), public.import_adventure(uuid, text),
  public.admin_library_doc(jsonb), public.admin_library_sections(text, jsonb), public.admin_library_adventure(text, jsonb), public.admin_set_pdf(text, text),
  public.admin_overview(), public.is_any_gm() to authenticated;

-- Functions are callable only by signed-in users (plus the invitation preview for visitors).
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.log_activity(uuid, text, text, boolean), public.rand_int(int), public.sync_encounter_public(uuid) from authenticated;
grant execute on function public.invite_info(text) to anon;
