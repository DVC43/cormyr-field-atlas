-- Extend the existing inline badge constraint without modifying any saved tokens.
begin;
alter table public.atlas_group_tokens
  drop constraint if exists atlas_group_tokens_image_check,
  add constraint atlas_group_tokens_image_check
    check (length(image) <= 32000 and image ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$');
commit;
