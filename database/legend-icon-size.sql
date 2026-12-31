-- Apply to the atlas database before deploying the updated Map Legend editor.
begin;

alter table public.atlas_key_types
  add column if not exists icon_min_px smallint,
  add column if not exists icon_max_px smallint;

alter table public.atlas_key_types drop constraint if exists atlas_key_icon_size_range;
alter table public.atlas_key_types add constraint atlas_key_icon_size_range check (
  (icon_min_px is null and icon_max_px is null) or
  (icon_min_px is not null and icon_max_px is not null and
   icon_min_px between 12 and 192 and icon_max_px between icon_min_px and 192)
);

-- The key type's existing row policies govern visibility and restrict writes to DMs.
grant select (icon_min_px, icon_max_px), insert (icon_min_px, icon_max_px),
      update (icon_min_px, icon_max_px) on public.atlas_key_types to authenticated;

notify pgrst, 'reload schema';
commit;
