-- Migration 006: Transactional email_outbox for idempotent, retryable notifications.
-- Reversible and non-destructive. RLS enabled with 0 public policies.
begin;

create table if not exists public.email_outbox (
  id            bigserial primary key,
  order_id      text not null references public.orders(id) on delete cascade,
  event_type    text not null check (event_type in ('order_confirmed', 'order_shipped', 'order_cancelled', 'order_refunded')),
  status        text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'permanent_fail', 'skipped')),
  attempts      int not null default 0,
  provider_id   text,
  last_error    text,
  next_retry_at timestamptz,
  sent_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (order_id, event_type)
);

create index if not exists email_outbox_retry_idx
  on public.email_outbox (status, next_retry_at)
  where status in ('pending', 'failed');

alter table public.email_outbox enable row level security;

grant all on table public.email_outbox to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;
