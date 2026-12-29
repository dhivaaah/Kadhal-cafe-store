-- Migration 002: Real product catalogue image & metadata support.
-- Reversible: does not delete products, activate placeholders, or alter pricing.
begin;

alter table public.products
  add column if not exists image_url text,
  add column if not exists description text,
  add column if not exists default_size text check (default_size in ('A5', 'A4', 'A3', '13×19 in'));

-- Public bucket strictly for approved catalogue poster artwork (10 MiB max, images only).
-- Customer photos remain strictly in the private 'order-photos' bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-art', 'product-art', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

commit;

-- Rollback (if ever needed):
-- alter table public.products drop column if exists image_url, drop column if exists description, drop column if exists default_size;
