import { confirmPayment, db, webhookSigOk } from '@/lib/server';

export const runtime = 'nodejs';

type Ev = { event: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number } } } };

/**
 * Razorpay calls this when money actually lands. This is the source of truth for "paid".
 * Dashboard > Webhooks > URL https://YOURDOMAIN/api/webhooks/razorpay
 * Events: payment.captured, order.paid, payment.failed
 */
export async function POST(req: Request) {
  const raw = await req.text(); // the signature covers the exact raw bytes, so read text before parsing
  const sig = req.headers.get('x-razorpay-signature') ?? '';
  if (!sig) return new Response('bad signature', { status: 401 });
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) return new Response('webhook not configured', { status: 503 });
  if (!webhookSigOk(raw, sig)) return new Response('bad signature', { status: 401 });

  let ev: Ev;
  try {
    ev = JSON.parse(raw) as Ev;
  } catch {
    return new Response('invalid json', { status: 400 });
  }
  const eventId = req.headers.get('x-razorpay-event-id');
  const supa = db();

  // The event is recorded only after it succeeds, so a crash can never swallow it. Confirming twice is harmless.
  if (eventId) {
    const { data } = await supa.from('webhook_events').select('id').eq('id', eventId).maybeSingle();
    if (data) return new Response('duplicate', { status: 200 });
  }

  try {
    if (ev.event === 'payment.captured' || ev.event === 'order.paid') {
      const pay = ev.payload?.payment?.entity;
      if (pay?.order_id) {
        const result = await confirmPayment(pay.order_id, pay.id);
        if (result === 'not_captured') throw new Error('payment not captured yet');
        if (['amount_mismatch', 'mismatch', 'not_found', 'late_payment'].includes(result)) {
          console.error('webhook needs a human', ev.event, pay.order_id, result);
        }
      }
    } else if (ev.event === 'payment.failed') {
      // Do not cancel the order on payment.failed; Razorpay lets the customer retry on the same order_id.
      const pay = ev.payload?.payment?.entity;
      if (pay?.order_id) console.warn('razorpay payment.failed', pay.order_id, pay.id);
    }
    if (eventId) {
      const { error: evErr } = await supa.from('webhook_events').insert({ id: eventId, event: ev.event });
      if (evErr && evErr.code !== '23505') throw evErr;
    }
    return new Response('ok', { status: 200 });
  } catch (e) {
    console.error('webhook failed', e);
    return new Response('error', { status: 500 }); // Razorpay retries
  }
}
