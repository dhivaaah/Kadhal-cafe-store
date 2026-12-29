-- Run once in Supabase (SQL Editor) after schema.sql. Adds the atomic cancel + restock used by the admin page.
create or replace function admin_cancel_order(p_order text, p_restock boolean)
returns text language plpgsql security definer set search_path = public as $$
declare o orders; it record;
begin
  select * into o from orders where id = p_order for update;
  if not found then return 'not_found'; end if;
  if o.status = 'cancelled' then return 'already_cancelled'; end if;
  -- Stock is only taken when an order is paid, so only paid orders can be put back.
  if p_restock and o.paid_at is not null then
    for it in select sku, sum(qty)::int as q from order_items where order_id = o.id and kind = 'catalogue' group by sku loop
      update products set stock = stock + it.q where sku = it.sku;
    end loop;
  end if;
  update orders set status = 'cancelled' where id = o.id;
  return 'cancelled';
end $$;
revoke all on function admin_cancel_order(text, boolean) from public, anon, authenticated;
