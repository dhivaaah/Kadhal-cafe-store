import { z } from 'zod';
import { BUCKET, confirmPayment, db, fail, ok, razorpay } from '@/lib/server';
import { FULFILMENT, ORDER_STATUSES, audit, requireAdmin } from '@/lib/admin';
import { deliverOutboxItem, queueAndSendEmail } from '@/lib/email';

export const runtime = 'nodejs';

type Order = {
  id: string; status: string; paid_at: string | null; total: number; rzp_order_id: string | null; rzp_payment_id: string | null; oversold: boolean;
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { id } = await ctx.params;
  const supa = db();
  const [o, items, photos, events, emails] = await Promise.all([
    supa.from('orders').select('*').eq('id', id).maybeSingle(),
    supa.from('order_items').select('*').eq('order_id', id).order('position'),
    supa.from('order_photos').select('id,item_id,slot,path').eq('order_id', id).order('item_id').order('slot'),
    supa.from('order_events').select('status,at').eq('order_id', id).order('id'),
    supa.from('email_outbox').select('id,event_type,status,attempts,provider_id,last_error,sent_at,updated_at').eq('order_id', id).order('id'),
  ]);
  if (!o.data) return fail('Order not found.', 404);
  // Remove the customer's secret tracking token; the admin never needs it.
  const { public_token: _t, ...order } = o.data as Record<string, unknown>;
  void _t;

  const rows = (photos.data ?? []) as { id: number; item_id: number; slot: number; path: string }[];
  let urls: Record<string, string> = {};
  if (rows.length) {
    const { data } = await supa.storage.from(BUCKET).createSignedUrls(rows.map((p) => p.path), 3600);
    urls = Object.fromEntries((data ?? []).flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as [string, string]] : [])));
  }
  return ok({ events: events.data ?? [], emails: emails.data ?? [], order, items: items.data ?? [], photos: rows.map((p) => ({ ...p, url: urls[p.path] ?? null })) });
}

const Patch = z.object({
  action: z.enum(['update', 'cancel', 'recheck', 'refunded', 'retry_email']).default('update'),
  emailEvent: z.enum(['order_confirmed', 'order_shipped', 'order_cancelled', 'order_refunded']).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  tracking_url: z.string().trim().max(300).optional(),
  note: z.string().trim().max(1000).optional(),
  clear_oversold: z.boolean().optional(),
  restock: z.boolean().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { id } = await ctx.params;
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Check the values and try again.');
  const b = parsed.data;
  const supa = db();

  const { data } = await supa.from('orders').select('id,status,paid_at,total,rzp_order_id,rzp_payment_id,oversold').eq('id', id).maybeSingle();
  const o = data as Order | null;
  if (!o) return fail('Order not found.', 404);

  // Ask Razorpay directly whether a "pending" order was actually paid (for example a missed webhook).
  if (b.action === 'recheck') {
    if (o.status !== 'pending_payment' || !o.rzp_order_id) return fail('Only unpaid orders can be rechecked.');
    try {
      const pays = (await razorpay().orders.fetchPayments(o.rzp_order_id)) as { items?: { id: string; status: string; amount: number }[] };
      const hit = (pays.items ?? []).find((p) => p.status === 'captured');
      if (!hit) return ok({ result: 'no_payment' });
      const result = await confirmPayment(o.rzp_order_id, hit.id);
      await audit(req, 'recheck', id, { result });
      return ok({ result });
    } catch (e) {
      console.error('recheck failed', e);
      return fail('Could not reach Razorpay. Try again.', 502);
    }
  }

  if (b.action === 'retry_email') {
    if (!b.emailEvent) return fail('Missing email event type.');
    const r = await deliverOutboxItem(id, b.emailEvent);
    await audit(req, 'retry_email', id, { event: b.emailEvent, status: r.status });
    return ok({ result: r.status, error: r.error });
  }

  if (b.action === 'refunded') {
    const { data: done, error } = await supa.from('orders').update({ refund_status: 'refunded' }).eq('id', id).eq('refund_status', 'due').select('id');
    if (error || !done?.length) return fail('No refund is pending on this order.');
    await audit(req, 'refunded', id);
    await queueAndSendEmail(id, 'order_refunded').catch((e) => console.error('refund email failed', e));
    return ok({ result: 'saved' });
  }

  if (b.action === 'cancel') {
    if (o.status === 'cancelled') return fail('Already cancelled.');
    const { data: r, error } = await supa.rpc('admin_cancel_order', { p_order: id, p_restock: !!b.restock });
    if (error) {
      console.error('cancel failed', error);
      return fail('Could not cancel. Run supabase/hardening.sql in Supabase first.', 500);
    }
    if (r !== 'cancelled') return fail('Shipped, delivered or cancelled orders cannot be cancelled.', 409);
    await audit(req, 'cancel', id, { restock: !!b.restock });
    if (b.note !== undefined) await supa.from('orders').update({ note: b.note || null }).eq('id', id);
    await queueAndSendEmail(id, 'order_cancelled').catch((e) => console.error('cancel email failed', e));
    return ok({ result: r });
  }

  const upd: Record<string, unknown> = {};
  if (b.status && b.status !== o.status) {
    if (o.status === 'cancelled') return fail('A cancelled order cannot be reopened.');
    if (!(FULFILMENT as readonly string[]).includes(b.status)) return fail('That status is set automatically.');
    if (!o.paid_at || o.status === 'pending_payment') return fail('This order has not been paid yet.');
    if (FULFILMENT.indexOf(b.status as (typeof FULFILMENT)[number]) < FULFILMENT.indexOf(o.status as (typeof FULFILMENT)[number])) return fail('An order cannot move backwards.');
    upd.status = b.status;
  }
  if (b.tracking_url !== undefined) {
    if (b.tracking_url && !/^https?:\/\//i.test(b.tracking_url)) return fail('Tracking link must start with http:// or https://');
    upd.tracking_url = b.tracking_url || null;
  }
  if (b.note !== undefined) upd.note = b.note || null;
  if (b.clear_oversold) upd.oversold = false;
  if (!Object.keys(upd).length) return ok({ result: 'unchanged' });

  const { data: saved, error } = await supa.from('orders').update(upd).eq('id', id).eq('status', o.status).select('id');
  if (error) return fail('Could not save.', 500);
  if (!saved?.length) return fail('This order just changed. Reload and try again.', 409);
  await audit(req, 'update', id, upd);
  if (upd.status === 'shipped') {
    await queueAndSendEmail(id, 'order_shipped').catch((e) => console.error('shipped email failed', e));
  }
  return ok({ result: 'saved' });
}
