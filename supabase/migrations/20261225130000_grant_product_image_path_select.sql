-- Allow authenticated workers and owners to read optional product image paths
-- during sync pull while keeping cost_price restricted from authenticated clients.
-- Fixes 42501 permission denied on products pull introduced when image_path was
-- added in 20261221150000_product_image_storage.sql without a column SELECT grant.
grant select (image_path) on public.products to authenticated;
