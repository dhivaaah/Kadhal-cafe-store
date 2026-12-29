-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Every table has RLS on and NO policies, so the browser (anon key) can read or write nothing.
-- All access goes through the Next.js API routes using the service role key.

create extension if not exists pgcrypto;

create table if not exists products (
  sku        text primary key,
  art        int  not null,                 -- which poster artwork the site draws
  name       text not null,
  collection text not null check (collection in ('tamil','indian','world','romance')),
  kind       text not null default 'Print',
  price_up   int  not null default 0 check (price_up >= 0),   -- rupees added to the size price
  stock      int  not null default 0 check (stock >= 0),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create type order_status as enum ('pending_payment','paid','printing','packed','shipped','delivered','cancelled');

create table if not exists orders (
  id              text primary key,
  public_token    text not null default encode(gen_random_bytes(16), 'hex'),
  status          order_status not null default 'pending_payment',
  customer_name   text not null,
  email           text not null,
  phone           text not null,
  address         jsonb not null,
  subtotal        int not null,
  discount        int not null,
  shipping        int not null,
  total           int not null,             -- rupees
  rzp_order_id    text unique,
  rzp_payment_id  text,
  paid_at         timestamptz,
  tracking_url    text,
  oversold        boolean not null default false,   -- paid, but stock ran out first: needs a human
  note            text,
  created_at      timestamptz not null default now()
);
create index if not exists orders_status_idx on orders (status, created_at desc);

create table if not exists order_items (
  id          bigserial primary key,
  order_id    text not null references orders(id) on delete cascade,
  position    int  not null,
  kind        text not null check (kind in ('catalogue','custom')),
  sku         text,
  label       text not null,
  size        text,
  config      jsonb,
  qty         int  not null check (qty > 0),
  unit_price  int  not null,
  line_total  int  not null
);
create index if not exists order_items_order_idx on order_items (order_id);

create table if not exists order_photos (
  id       bigserial primary key,
  order_id text not null references orders(id) on delete cascade,
  item_id  bigint not null references order_items(id) on delete cascade,
  slot     int not null,
  path     text not null
);

create table if not exists webhook_events (
  id          text primary key,             -- Razorpay x-razorpay-event-id, makes retries harmless
  event       text not null,
  received_at timestamptz not null default now()
);

alter table products enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_photos enable row level security;
alter table webhook_events enable row level security;

-- Marks an order paid and takes stock, atomically and only once.
create or replace function confirm_order_payment(p_rzp_order text, p_payment text, p_paid_paise int)
returns text language plpgsql security definer set search_path = public as $$
declare o orders; it record; ok boolean := true;
begin
  select * into o from orders where rzp_order_id = p_rzp_order for update;
  if not found then return 'not_found'; end if;
  if o.status <> 'pending_payment' then return 'already:' || o.status; end if;
  if p_paid_paise <> o.total * 100 then
    update orders set note = 'amount mismatch: got ' || p_paid_paise || ' paise, expected ' || (o.total * 100) where id = o.id;
    return 'amount_mismatch';
  end if;
  for it in select sku, sum(qty)::int as q from order_items where order_id = o.id and kind = 'catalogue' group by sku loop
    update products set stock = stock - it.q where sku = it.sku and stock >= it.q;
    if not found then ok := false; update products set stock = 0 where sku = it.sku; end if;
  end loop;
  update orders set status = 'paid', rzp_payment_id = p_payment, paid_at = now(), oversold = not ok where id = o.id;
  return 'paid';
end $$;
revoke all on function confirm_order_payment(text, text, int) from public, anon, authenticated;

-- Private bucket for customer photos: 15 MB, images only. Uploads use short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-photos', 'order-photos', false, 15728640, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Starter catalogue (same placeholder posters as the site). Edit freely.
insert into products (sku, art, name, collection, kind, price_up, stock) values
 ('KC-101',0,'Untitled 01','tamil','Limited edition',100,12),
 ('KC-102',1,'Untitled 02','indian','Print',0,3),
 ('KC-103',2,'Untitled 03','world','Print',0,0),
 ('KC-104',3,'Untitled 04','romance','Print',50,25),
 ('KC-105',4,'Untitled 05','tamil','Limited edition',0,8),
 ('KC-106',5,'Untitled 06','indian','Print',0,5),
 ('KC-107',6,'Untitled 07','world','Print',50,40),
 ('KC-108',7,'Untitled 08','romance','Print',0,2)
on conflict (sku) do nothing;
