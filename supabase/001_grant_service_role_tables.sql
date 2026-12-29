-- Migration 001: Grant service_role table privileges on the 5 tables from schema.sql.
-- hardening.sql granted service_role on order_events, stock_movements, admin_log, rate_limits,
-- but omitted products, orders, order_items, order_photos, webhook_events.
-- RLS remains enabled on all tables with 0 public policies (anon/authenticated still have no access).
begin;

grant all on table
  public.products,
  public.orders,
  public.order_items,
  public.order_photos,
  public.webhook_events
to service_role;

grant usage, select on all sequences in schema public to service_role;

commit;
