-- Run AFTER schema.sql and admin.sql (safe to re-run). Replaces their functions: do not re-run those two afterwards.
begin;

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='orders' and column_name='stock_held') then
    alter table orders add column stock_held boolean not null default false;
    update orders set stock_held = true where paid_at is not null and status <> 'cancelled';
  end if;
end $$;
alter table orders add column if not exists refund_status text check (refund_status in ('due','refunded'));

create table if not exists order_events (id bigserial primary key, order_id text not null references orders(id) on delete cascade, status text not null, at timestamptz not null default now());
create table if not exists stock_movements (id bigserial primary key, sku text not null, delta int not null, stock_after int not null, reason text, at timestamptz not null default now());
create table if not exists admin_log (id bigserial primary key, action text not null, target text, detail jsonb, ip text, at timestamptz not null default now());
create table if not exists rate_limits (key text primary key, n int not null, reset_at timestamptz not null);
alter table order_events enable row level security;
alter table stock_movements enable row level security;
alter table admin_log enable row level security;
alter table rate_limits enable row level security;

-- Status can only move forward. Also writes the timeline.
create or replace function order_status_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.status = old.status then return new; end if;
    if not ((old.status = 'pending_payment' and new.status in ('paid','cancelled'))
      or (old.status in ('paid','printing','packed') and (new.status = 'cancelled' or (new.status > old.status and new.status <= 'delivered')))
      or (old.status = 'shipped' and new.status = 'delivered')) then
      raise exception 'BAD_TRANSITION % -> %', old.status, new.status;
    end if;
  end if;
  insert into order_events (order_id, status) values (new.id, new.status::text);
  return new;
end $$;
drop trigger if exists order_status_ins on orders;
create trigger order_status_ins after insert on orders for each row execute function order_status_guard();
drop trigger if exists order_status_upd on orders;
create trigger order_status_upd before update of status on orders for each row execute function order_status_guard();

create or replace function log_stock() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stock <> old.stock then
    insert into stock_movements (sku, delta, stock_after, reason)
    values (new.sku, new.stock - old.stock, new.stock, coalesce(nullif(current_setting('app.reason', true), ''), 'manual edit'));
  end if;
  return new;
end $$;
drop trigger if exists products_stock_log on products;
create trigger products_stock_log after update of stock on products for each row execute function log_stock();

-- All-or-nothing: takes every catalogue item of an order from stock, or nothing (raises).
create or replace function take_stock(p_order text) returns void language plpgsql security definer set search_path = public as $$
declare it record;
begin
  perform set_config('app.reason', 'reserved ' || p_order, true);
  for it in select sku, sum(qty)::int as q from order_items where order_id = p_order and kind = 'catalogue' group by sku order by sku loop
    update products set stock = stock - it.q where sku = it.sku and stock >= it.q;
    if not found then raise exception 'OUT_OF_STOCK:%', it.sku; end if;
  end loop;
  update orders set stock_held = true where id = p_order;
end $$;

create or replace function release_stock(p_order text) returns void language plpgsql security definer set search_path = public as $$
declare it record;
begin
  perform 1 from orders where id = p_order and stock_held for update;
  if not found then return; end if;
  perform set_config('app.reason', 'released ' || p_order, true);
  for it in select sku, sum(qty)::int as q from order_items where order_id = p_order and kind = 'catalogue' group by sku order by sku loop
    update products set stock = stock + it.q where sku = it.sku;
  end loop;
  update orders set stock_held = false where id = p_order;
end $$;

-- Unpaid reservations lapse after 30 minutes. The order stays payable.
create or replace function release_expired_holds() returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from orders where status = 'pending_payment' and stock_held and created_at < now() - interval '30 minutes' for update skip locked loop
    perform release_stock(r.id);
  end loop;
end $$;

-- Order, items, photo references and stock reservation in ONE transaction.
create or replace function create_order(p_order jsonb, p_lines jsonb) returns text language plpgsql security definer set search_path = public as $$
declare l jsonb; item bigint; pos int := 0; oid text := p_order->>'id'; tok text;
begin
  perform release_expired_holds();
  insert into orders (id, customer_name, email, phone, address, subtotal, discount, shipping, total)
  values (oid, p_order->>'name', p_order->>'email', p_order->>'phone', p_order->'address',
    (p_order->>'subtotal')::int, (p_order->>'discount')::int, (p_order->>'shipping')::int, (p_order->>'total')::int)
  returning public_token into tok;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into order_items (order_id, position, kind, sku, label, size, config, qty, unit_price, line_total)
    values (oid, pos, l->>'kind', l->>'sku', l->>'label', l->>'size', l->'config', (l->>'qty')::int, (l->>'unit')::int, (l->>'total')::int)
    returning id into item;
    insert into order_photos (order_id, item_id, slot, path)
    select oid, item, (p.ord - 1)::int, p.path from jsonb_array_elements_text(coalesce(l->'photos', '[]')) with ordinality as p(path, ord);
    pos := pos + 1;
  end loop;
  perform take_stock(oid);
  return tok;
end $$;

create or replace function confirm_order_payment(p_rzp_order text, p_payment text, p_paid_paise int)
returns text language plpgsql security definer set search_path = public as $$
declare o orders; short boolean := false;
begin
  select * into o from orders where rzp_order_id = p_rzp_order for update;
  if not found then return 'not_found'; end if;
  -- Money for an order that was already cancelled: record it and flag a refund.
  if o.status = 'cancelled' and o.paid_at is null then
    update orders set rzp_payment_id = p_payment, paid_at = now(), refund_status = 'due',
      note = 'Late payment of Rs ' || (p_paid_paise / 100.0) || ' on a cancelled order. Refund it.' where id = o.id;
    return 'late_payment';
  end if;
  if o.status <> 'pending_payment' then return 'already:' || o.status; end if;
  if p_paid_paise is distinct from o.total * 100 then
    update orders set note = 'amount mismatch: got ' || p_paid_paise || ' paise, expected ' || (o.total * 100) where id = o.id;
    return 'amount_mismatch';
  end if;
  if not o.stock_held then
    begin perform take_stock(o.id);
    exception when raise_exception then short := true;
    end;
  end if;
  update orders set status = 'paid', rzp_payment_id = p_payment, paid_at = now(), oversold = short where id = o.id;
  return 'paid';
end $$;

-- Cancel an unpaid order (auto-expiry, failed checkout). Does nothing if it got paid first.
create or replace function expire_order(p_order text, p_note text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from orders where id = p_order and status = 'pending_payment' for update;
  if not found then return false; end if;
  perform release_stock(p_order);
  update orders set status = 'cancelled', note = p_note where id = p_order;
  return true;
end $$;

create or replace function admin_cancel_order(p_order text, p_restock boolean)
returns text language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if not found then return 'not_found'; end if;
  if o.status = 'cancelled' then return 'already_cancelled'; end if;
  if o.status in ('shipped','delivered') then return 'not_cancellable'; end if;
  if o.status = 'pending_payment' or p_restock then perform release_stock(o.id); end if;
  update orders set status = 'cancelled', stock_held = false,
    refund_status = case when o.paid_at is not null then 'due' else refund_status end where id = o.id;
  return 'cancelled';
end $$;

create or replace function rate_hit(p_key text, p_max int, p_seconds int) returns boolean language sql security definer set search_path = public as $$
  insert into rate_limits as r (key, n, reset_at) values (p_key, 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    n = case when r.reset_at < now() then 1 else r.n + 1 end,
    reset_at = case when r.reset_at < now() then excluded.reset_at else r.reset_at end
  returning n <= p_max;
$$;

-- Unused uploads older than 7 days. Done in SQL so there are no listing caps.
create or replace function orphan_photos(p_limit int) returns setof text language sql security definer set search_path = public as $$
  select o.name from storage.objects o
  where o.bucket_id = 'order-photos' and o.name like 'incoming/%' and o.created_at < now() - interval '7 days'
    and not exists (select 1 from order_photos p where p.path = o.name)
  order by o.created_at limit p_limit;
$$;

create or replace function revenue_by_day() returns table (day text, revenue bigint, orders bigint) language sql security definer set search_path = public as $$
  select to_char(paid_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), sum(total), count(*)
  from orders where paid_at >= now() - interval '30 days' and status <> 'cancelled' group by 1;
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('order_status_guard','log_stock','take_stock','release_stock','release_expired_holds','create_order','confirm_order_payment','expire_order','admin_cancel_order','rate_hit','orphan_photos','revenue_by_day') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
grant all on order_events, stock_movements, admin_log, rate_limits to service_role;
grant usage, select on all sequences in schema public to service_role;
commit;
