-- Migration 007: Bundle inventory architecture + made_to_order / inventory_backed fulfilment modes.
-- Safe to re-run. Does NOT invent stock quantities or alter existing prices, bundles, or active flags.
begin;

alter table public.products
  add column if not exists fulfilment_mode text not null default 'made_to_order'
  check (fulfilment_mode in ('made_to_order', 'inventory_backed'));

alter table public.bundles
  add column if not exists fulfilment_mode text not null default 'made_to_order'
  check (fulfilment_mode in ('made_to_order', 'inventory_backed'));

-- Shared SKU expansion:
--   1. Catalogue lines (kind = 'catalogue'): sku × qty
--   2. Bundle lines (config->>'bundle' = 'true'): each SKU in order-time snapshot config->'included_skus' × qty
-- Locks inventory rows in deterministic SKU order to prevent deadlocks and overselling.
-- Only touches products with fulfilment_mode = 'inventory_backed'.
create or replace function public.take_stock(p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  it record;
  held_any boolean := false;
begin
  perform 1 from public.orders where id = p_order and stock_held for update;
  if found then return; end if; -- idempotent guard

  perform set_config('app.reason', 'reserved ' || p_order, true);

  for it in
    with expanded as (
      select oi.sku, oi.qty::int as q
      from public.order_items oi
      where oi.order_id = p_order and oi.kind = 'catalogue' and oi.sku is not null
      union all
      select b_sku.value as sku, oi.qty::int as q
      from public.order_items oi
      cross join lateral jsonb_array_elements_text(coalesce(oi.config->'included_skus', '[]'::jsonb)) as b_sku(value)
      where oi.order_id = p_order and coalesce(oi.config->>'bundle', 'false') = 'true'
    )
    select e.sku, sum(e.q)::int as q
    from expanded e
    join public.products p on p.sku = e.sku
    where p.fulfilment_mode = 'inventory_backed'
    group by e.sku
    order by e.sku
  loop
    update public.products
    set stock = stock - it.q
    where sku = it.sku
      and fulfilment_mode = 'inventory_backed'
      and stock >= it.q;
    if not found then
      raise exception 'OUT_OF_STOCK:%', it.sku;
    end if;
    held_any := true;
  end loop;

  if held_any then
    update public.orders set stock_held = true where id = p_order;
  end if;
end $$;

create or replace function public.release_stock(p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  it record;
begin
  perform 1 from public.orders where id = p_order and stock_held for update;
  if not found then return; end if; -- prevents double restoration

  perform set_config('app.reason', 'released ' || p_order, true);

  for it in
    with expanded as (
      select oi.sku, oi.qty::int as q
      from public.order_items oi
      where oi.order_id = p_order and oi.kind = 'catalogue' and oi.sku is not null
      union all
      select b_sku.value as sku, oi.qty::int as q
      from public.order_items oi
      cross join lateral jsonb_array_elements_text(coalesce(oi.config->'included_skus', '[]'::jsonb)) as b_sku(value)
      where oi.order_id = p_order and coalesce(oi.config->>'bundle', 'false') = 'true'
    )
    select e.sku, sum(e.q)::int as q
    from expanded e
    join public.products p on p.sku = e.sku
    where p.fulfilment_mode = 'inventory_backed'
    group by e.sku
    order by e.sku
  loop
    update public.products
    set stock = stock + it.q
    where sku = it.sku
      and fulfilment_mode = 'inventory_backed';
  end loop;

  update public.orders set stock_held = false where id = p_order;
end $$;

revoke all on function public.take_stock(text) from public, anon, authenticated;
revoke all on function public.release_stock(text) from public, anon, authenticated;
grant execute on function public.take_stock(text) to service_role;
grant execute on function public.release_stock(text) to service_role;

commit;
