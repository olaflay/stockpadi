-- Product photos are optional binary assets and stay outside the offline
-- mutation payload. Only the authenticated Node API uses the service role to
-- upload or sign assets from this tenant-scoped private bucket.
alter table public.products add column if not exists image_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', false, 350000, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Product sync does not include image metadata. The authorized image API is
-- its only writer, so ordinary offline product edits cannot clear a photo.
