-- The immutable printed plate is installed by the project owner.
-- Campaign artwork uploaded by the DM uses the private Storage bucket.
create table public.atlas_plate (
  path text not null check (split_part(path,'/',1) in ('common','dm')),
  part integer not null check (part>=0),
  content text not null,
  primary key(path,part)
);
alter table public.atlas_plate enable row level security;
revoke all on public.atlas_plate from public,anon,authenticated;
grant select on public.atlas_plate to authenticated;
create policy read_original_plate on public.atlas_plate for select to authenticated using (
 (select atlas_private.member_role())='dm' or
 ((select atlas_private.member_role())='player' and split_part(path,'/',1)='common')
);
