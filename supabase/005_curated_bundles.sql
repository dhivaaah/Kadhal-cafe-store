-- Migration 005: Curated Bundles (fixed 2-3 poster products at admin-configured price).
-- Idempotent and non-destructive. Keeps Custom Build Yours (3/5/7 packs) separate.
begin;

create table if not exists public.bundles (
  sku         text primary key check (sku ~ '^[A-Z0-9-]{2,30}$'),
  name        text not null,
  theme       text,
  description text,
  cover_url   text,
  sizes       text[] not null default array['A5', 'A4', 'A3']
              check (cardinality(sizes) >= 1 and sizes <@ array['A5', 'A4', 'A3']),
  price       int not null check (price > 0),
  active      boolean not null default false,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.bundle_items (
  bundle_sku  text not null references public.bundles(sku) on delete cascade,
  product_sku text not null references public.products(sku) on delete restrict,
  sort_order  int not null default 0,
  primary key (bundle_sku, product_sku)
);

create index if not exists bundle_items_bundle_idx on public.bundle_items (bundle_sku, sort_order);

alter table public.bundles enable row level security;
alter table public.bundle_items enable row level security;

grant all on table public.bundles, public.bundle_items to service_role;

commit;
