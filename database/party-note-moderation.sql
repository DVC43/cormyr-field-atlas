begin;

-- Player ownership and reveal policies continue to apply to player accounts.
-- The existing column grant permits updates to the body only.
drop policy if exists notes_dm_edit on public.atlas_place_notes;
create policy notes_dm_edit on public.atlas_place_notes for update to authenticated
  using ((select atlas_private.member_role()) = 'dm')
  with check ((select atlas_private.member_role()) = 'dm');

drop policy if exists notes_dm_remove on public.atlas_place_notes;
create policy notes_dm_remove on public.atlas_place_notes for delete to authenticated
  using ((select atlas_private.member_role()) = 'dm');

commit;
