-- Migration 003: Complete CMS, Collections, Store Settings & Revision Rollback.
-- Reversible: preserves all existing products (KC-101..KC-108 remain inactive) and orders.
begin;

-- 1. Collections table
create table if not exists public.collections (
  slug        text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name        text not null,
  description text,
  cover_url   text,
  sort_order  int not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.collections enable row level security;

insert into public.collections (slug, name, sort_order, visible) values
  ('tamil', 'Tamil cinema', 0, true),
  ('indian', 'Indian cinema', 1, true),
  ('world', 'World cinema', 2, true),
  ('romance', 'Romance and nostalgia', 3, true)
on conflict (slug) do nothing;

-- 2. Allow products to reference dynamic collections
alter table public.products drop constraint if exists products_collection_check;
do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_collection_fkey'
  ) then
    alter table public.products
      add constraint products_collection_fkey
      foreign key (collection) references public.collections(slug)
      on update cascade on delete restrict;
  end if;
end $$;

-- 3. Storefront CMS content (draft + published) & revision history for rollback
create table if not exists public.site_content (
  id         text primary key,
  draft      jsonb not null,
  published  jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;

create table if not exists public.site_revisions (
  id         bigserial primary key,
  kind       text not null check (kind in ('publish', 'rollback')),
  snapshot   jsonb not null,
  note       text,
  created_at timestamptz not null default now()
);
alter table public.site_revisions enable row level security;

-- 4. Service-role-only grants (0 public RLS policies)
grant all on table public.collections, public.site_content, public.site_revisions to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;
