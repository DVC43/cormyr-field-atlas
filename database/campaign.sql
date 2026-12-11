-- Install once in a dedicated Supabase project, using the SQL Editor.
begin;
create schema atlas_private;
revoke all on schema atlas_private from public;
grant usage on schema atlas_private to authenticated;

create table public.atlas_members (
  email text primary key check (email = lower(trim(email)) and length(email) between 3 and 320),
  role text not null check (role in ('dm','player'))
);
create function atlas_private.member_role() returns text language sql stable security definer
set search_path = '' as $$
  select role from public.atlas_members where email = lower(auth.jwt()->>'email')
    and auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
$$;
revoke all on function atlas_private.member_role() from public;
grant execute on function atlas_private.member_role() to authenticated;

create table public.atlas_categories (
  id text primary key, visible boolean not null default true
);
insert into public.atlas_categories(id) values ('settlements'),('sites'),('regions'),('waters'),('routes'),('borders');
create table public.atlas_sites (
  id text primary key, category text not null references public.atlas_categories,
  name text not null check(length(trim(name)) between 1 and 150), kind text not null, symbol text not null,
  point jsonb not null check(jsonb_typeof(point)='array' and jsonb_array_length(point)=2 and
    jsonb_typeof(point->0)='number' and jsonb_typeof(point->1)='number'),
  player_note text not null default '' check(length(player_note)<=15000),
  revealed boolean not null default false, version integer not null default 1
);
create table public.atlas_dm_notes (
  site_id text primary key references public.atlas_sites on delete cascade,
  note text not null default '' check(length(note)<=30000), version integer not null default 1
);
create table public.atlas_journal (
  id uuid primary key, owner_id uuid not null default auth.uid() references auth.users(id),
  owner_email text not null default lower(auth.jwt()->>'email'),
  kind text not null check(kind in ('markers','routes','notes')),
  data jsonb not null check(jsonb_typeof(data)='object' and jsonb_typeof(data->'name')='string'
    and coalesce(length(trim(data->>'name')) between 1 and 150,false) and octet_length(data::text)<=200000),
  version integer not null default 1
);
create table public.atlas_artwork (
  id uuid primary key, path text not null unique check(path ~ '^uploads/[0-9a-f-]{36}\.(png|jpg|webp)$'),
  name text not null check(length(trim(name)) between 1 and 150), revealed boolean not null default false,
  x real not null default 0 check(x between -100 and 100), y real not null default 0 check(y between -100 and 100),
  width real not null default 100 check(width between 0.1 and 300), height real not null default 100 check(height between 0.1 and 300),
  opacity real not null default 1 check(opacity between 0 and 1), version integer not null default 1
);
create index atlas_journal_owner on public.atlas_journal(owner_id);
create index atlas_site_category on public.atlas_sites(category);
create function atlas_private.bump_version() returns trigger language plpgsql set search_path='' as $$
begin new.version := old.version+1; return new; end $$;
create trigger sites_version before update on public.atlas_sites for each row execute function atlas_private.bump_version();
create trigger notes_version before update on public.atlas_dm_notes for each row execute function atlas_private.bump_version();
create trigger journal_version before update on public.atlas_journal for each row execute function atlas_private.bump_version();
create trigger art_version before update on public.atlas_artwork for each row execute function atlas_private.bump_version();

alter table public.atlas_members enable row level security;
alter table public.atlas_categories enable row level security;
alter table public.atlas_sites enable row level security;
alter table public.atlas_dm_notes enable row level security;
alter table public.atlas_journal enable row level security;
alter table public.atlas_artwork enable row level security;
revoke all on public.atlas_members, public.atlas_categories, public.atlas_sites, public.atlas_dm_notes,
 public.atlas_journal, public.atlas_artwork from public, anon, authenticated;
grant select on public.atlas_members,public.atlas_categories,public.atlas_sites,public.atlas_dm_notes,
 public.atlas_journal,public.atlas_artwork to authenticated;
grant insert(email,role),delete on public.atlas_members to authenticated;
grant update(visible) on public.atlas_categories to authenticated;
grant insert,update on public.atlas_sites,public.atlas_dm_notes to authenticated;
grant insert(id,kind,data),update(data),delete on public.atlas_journal to authenticated;
grant insert, update(name,revealed,x,y,width,height,opacity),delete on public.atlas_artwork to authenticated;

create policy member_read on public.atlas_members for select to authenticated using
 (atlas_private.member_role()='dm' or email=lower(auth.jwt()->>'email'));
create policy player_invite on public.atlas_members for insert to authenticated with check
 (atlas_private.member_role()='dm' and role='player');
create policy player_remove on public.atlas_members for delete to authenticated using
 (atlas_private.member_role()='dm' and role='player');
create policy category_read on public.atlas_categories for select to authenticated using (atlas_private.member_role() is not null);
create policy category_edit on public.atlas_categories for update to authenticated using (atlas_private.member_role()='dm');
create policy site_read on public.atlas_sites for select to authenticated using
 (atlas_private.member_role()='dm' or (atlas_private.member_role()='player' and revealed and
  exists(select 1 from public.atlas_categories c where c.id=category and c.visible)));
create policy site_add on public.atlas_sites for insert to authenticated with check(atlas_private.member_role()='dm');
create policy site_edit on public.atlas_sites for update to authenticated using(atlas_private.member_role()='dm');
create policy dm_notes on public.atlas_dm_notes for all to authenticated using(atlas_private.member_role()='dm')
 with check(atlas_private.member_role()='dm');
create policy journal_read on public.atlas_journal for select to authenticated using
 (atlas_private.member_role()='dm' or (atlas_private.member_role()='player' and owner_id=auth.uid()));
create policy journal_create on public.atlas_journal for insert to authenticated with check
 (atlas_private.member_role() is not null and owner_id=auth.uid());
create policy journal_edit on public.atlas_journal for update to authenticated using
 (atlas_private.member_role()='dm' or (atlas_private.member_role()='player' and owner_id=auth.uid()));
create policy journal_delete on public.atlas_journal for delete to authenticated using
 (atlas_private.member_role()='dm' or (atlas_private.member_role()='player' and owner_id=auth.uid()));
create policy art_read on public.atlas_artwork for select to authenticated using
 (atlas_private.member_role()='dm' or (atlas_private.member_role()='player' and revealed));
create policy art_write on public.atlas_artwork for all to authenticated using(atlas_private.member_role()='dm')
 with check(atlas_private.member_role()='dm');

insert into storage.buckets(id,name,public,file_size_limit) values ('atlas','atlas',false,26214400);
create policy atlas_file_read on storage.objects for select to authenticated using
 (bucket_id='atlas' and (atlas_private.member_role()='dm' or (atlas_private.member_role()='player' and (
 split_part(name,'/',1)='common' or exists(select 1 from public.atlas_artwork art where art.path=storage.objects.name and art.revealed)))));
create policy atlas_file_upload on storage.objects for insert to authenticated with check
 (bucket_id='atlas' and atlas_private.member_role()='dm');
create policy atlas_file_replace on storage.objects for update to authenticated using
 (bucket_id='atlas' and atlas_private.member_role()='dm') with check(bucket_id='atlas' and atlas_private.member_role()='dm');
create policy atlas_file_remove on storage.objects for delete to authenticated using
 (bucket_id='atlas' and atlas_private.member_role()='dm');
commit;
