-- Apply once on the atlas QNAP before deploying the viewer. Safe to reapply.
begin;

alter table public.atlas_places
  add column if not exists icon_min_px smallint,
  add column if not exists icon_max_px smallint;

alter table public.atlas_places drop constraint if exists atlas_place_icon_size_range;
alter table public.atlas_places add constraint atlas_place_icon_size_range check (
  (icon_min_px is null and icon_max_px is null) or
  (icon_min_px is not null and icon_max_px is not null and
   icon_min_px between 12 and 192 and icon_max_px between icon_min_px and 192)
);

-- Keep using the installed DM row policy, version trigger and allowed proxy route.
grant update (icon_min_px, icon_max_px) on public.atlas_places to authenticated;
create or replace function public.atlas_save_place(
  place_id uuid, expected_version integer, zoomed_out_px smallint, zoomed_in_px smallint
) returns integer language plpgsql security invoker set search_path = '' as $$
declare saved_version integer;
begin
  if atlas_private.member_role() is distinct from 'dm' then
    raise exception 'Only the DM can adjust a map icon size.' using errcode='42501';
  end if;
  update public.atlas_places set icon_min_px=zoomed_out_px, icon_max_px=zoomed_in_px
    where id=place_id and version=expected_version returning version into saved_version;
  if not found then
    raise exception 'This location changed or was removed. Cancel and reopen Adjust Map Icon Size.';
  end if;
  return saved_version;
end $$;
revoke all on function public.atlas_save_place(uuid,integer,smallint,smallint) from public, anon;
grant execute on function public.atlas_save_place(uuid,integer,smallint,smallint) to authenticated;

notify pgrst, 'reload schema';
commit;
