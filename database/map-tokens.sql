-- Run as postgres on the existing Cormyr campaign. Safe to rerun.
begin;
select pg_advisory_xact_lock(1280251993, 380);
create table if not exists public.atlas_group_tokens (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  kind text not null check (kind in ('party','enemy','npc')),
  visibility text not null check (visibility in ('hidden','unidentified','revealed')),
  emblem text not null default 'default' check (emblem in ('default','star','blades','pennant','wolf','hand','custom')),
  image text check (length(image) <= 32000 and image ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
  check ((emblem = 'custom') = (image is not null)),
  x double precision not null check (x between 0 and 1),
  y double precision not null check (y between 0 and 1),
  version integer not null default 1
);
create or replace function atlas_private.bump_token_version() returns trigger
language plpgsql set search_path = '' as $$
begin new.version := old.version + 1; return new; end $$;
create or replace trigger token_version before update on public.atlas_group_tokens
for each row execute function atlas_private.bump_token_version();
alter table public.atlas_group_tokens enable row level security;
drop policy if exists dm_tokens on public.atlas_group_tokens;
create policy dm_tokens on public.atlas_group_tokens for all to authenticated
using ((select atlas_private.member_role())='dm') with check ((select atlas_private.member_role())='dm');
revoke all on public.atlas_group_tokens from public,anon,authenticated;
grant select,delete,insert(name,kind,visibility,emblem,image,x,y),update(name,kind,visibility,emblem,image,x,y)
on public.atlas_group_tokens to authenticated;

-- Owner-read projection: the player's API response never contains hidden rows or secret heraldry.
create or replace view public.atlas_visible_tokens with (security_barrier=true) as
select id,x,y,case when visibility='revealed' then name else 'Unidentified Group' end as name,
  case when visibility='revealed' then kind else 'unknown' end as kind,
  case when visibility='revealed' then emblem else 'default' end as emblem,
  case when visibility='revealed' then image end as image
from public.atlas_group_tokens
where (select atlas_private.member_role()) in ('dm','player') and visibility in ('unidentified','revealed');
revoke all on public.atlas_visible_tokens from public,anon,authenticated;
grant select on public.atlas_visible_tokens to authenticated;
notify pgrst,'reload schema';
commit;
