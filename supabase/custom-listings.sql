-- Annonces de figurines perso (photo) : migration à appliquer sur une base existante.
-- Une annonce perso a product_id = 'local:<uuid>', image_index = 0, plus un nom et une miniature JPEG (data URL).
-- Idempotent.

alter table public.listings add column if not exists custom_name text;
alter table public.listings add column if not exists thumb text;

alter table public.listings drop constraint if exists listings_product_id_check;
alter table public.listings add constraint listings_product_id_check
  check (product_id ~ '^(local:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

alter table public.listings drop constraint if exists listings_custom_name_check;
alter table public.listings add constraint listings_custom_name_check
  check (custom_name is null or char_length(custom_name) between 1 and 80);

alter table public.listings drop constraint if exists listings_thumb_check;
alter table public.listings add constraint listings_thumb_check
  -- JPEG ou WebP (le WebP, plus léger, permet des miniatures plus nettes pour le même plafond ; Safari retombe sur JPEG)
  check (thumb is null or (char_length(thumb) <= 40000 and (thumb like 'data:image/jpeg;base64,%' or thumb like 'data:image/webp;base64,%')));

alter table public.listings drop constraint if exists listings_custom_consistency;
alter table public.listings add constraint listings_custom_consistency
  check ((product_id like 'local:%') = (custom_name is not null and thumb is not null) and (custom_name is null) = (thumb is null));

grant insert (owner_id, product_id, image_index, kind, price, qty, note, custom_name, thumb) on public.listings to authenticated;
grant update (kind, price, qty, note, thumb) on public.listings to authenticated;
