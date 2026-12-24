begin;

alter table public.atlas_key_types
  add column if not exists show_in_player_legend boolean not null default true;

-- The existing key type policies restrict inserts and updates to the DM.
grant insert (show_in_player_legend), update (show_in_player_legend)
  on public.atlas_key_types to authenticated;

notify pgrst, 'reload schema';
commit;
