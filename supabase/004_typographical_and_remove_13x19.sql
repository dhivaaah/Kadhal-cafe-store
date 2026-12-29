-- Migration 004: Add 5th collection 'typographical' and remove '13×19 in' from products.default_size.
-- Preserves all historical orders and order_items untouched.
begin;

insert into public.collections (slug, name, sort_order, visible)
values ('typographical', 'Typographical', 4, true)
on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order;

update public.products set default_size = 'A4' where default_size = '13×19 in';

alter table public.products drop constraint if exists products_default_size_check;
alter table public.products
  add constraint products_default_size_check check (default_size in ('A5', 'A4', 'A3'));

commit;
