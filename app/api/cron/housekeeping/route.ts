import { timingSafeEqual } from 'crypto';
import { BUCKET, confirmPayment, db, fail, ok, razorpay } from '@/lib/server';
import { processEmailRetries } from '@/lib/email';

export const runtime = 'nodejs';
export const maxDuration = 60;

const HOUR = 3600000;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const auth = req.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(auth), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Automated housekeeping endpoint for Vercel Cron.
 * Protected by CRON_SECRET via Authorization: Bearer <CRON_SECRET>.
 * Idempotent and safe to run repeatedly: never cancels an order without checking Razorpay first.
 */
export async function GET(req: Request) {
  if (!authorized(req)) return fail('Unauthorized.', 401);
  const supa = db();

  // 1. Release expired 30-minute unpaid stock reservations
  const { error: holdErr } = await supa.rpc('release_expired_holds');
  if (holdErr) console.error('cron release_expired_holds failed', holdErr);

  // 2. Check stale pending orders (>24h) against Razorpay before cancelling
  const cutoff = new Date(Date.now() - 24 * HOUR).toISOString();
  const { data: stale } = await supa
    .from('orders')
    .select('id,rzp_order_id')
    .eq('status', 'pending_payment')
    .lt('created_at', cutoff)
    .limit(50);

  let cancelled = 0, recovered = 0, skipped = 0;
  const hasRazorpay = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

  for (const o of (stale ?? []) as { id: string; rzp_order_id: string | null }[]) {
    try {
      if (o.rzp_order_id) {
        if (!hasRazorpay) { skipped++; continue; }
        const pays = (await razorpay().orders.fetchPayments(o.rzp_order_id)) as { items?: { id: string; status: string }[] };
        const hit = (pays.items ?? []).find((p) => p.status === 'captured');
        if (hit) {
          await confirmPayment(o.rzp_order_id, hit.id);
          recovered++;
          continue;
        }
        if ((pays.items ?? []).some((p) => p.status === 'authorized')) { skipped++; continue; }
      }
      const { data: done, error } = await supa.rpc('expire_order', { p_order: o.id, p_note: 'Auto-cancelled: unpaid after 24 hours' });
      if (error) throw error;
      if (done) cancelled++; else skipped++;
    } catch (e) {
      console.error('cron stale order skipped', o.id, e);
      skipped++;
    }
  }

  // 3. Delete abandoned photo uploads (>7 days, unreferenced in order_photos)
  let removedPhotos = 0;
  const { data: orphans, error: orphErr } = await supa.rpc('orphan_photos', { p_limit: 1000 });
  if (orphErr) {
    console.error('cron orphan_photos failed', orphErr);
  } else if (Array.isArray(orphans) && orphans.length) {
    for (let i = 0; i < orphans.length; i += 100) {
      const chunk = orphans.slice(i, i + 100) as string[];
      const { error } = await supa.storage.from(BUCKET).remove(chunk);
      if (!error) removedPhotos += chunk.length;
    }
  }

  const emailRetries = await processEmailRetries().catch(() => ({ retried: 0, sent: 0 }));

  return ok({ ok: true, cancelled, recovered, skipped, removedPhotos, emailRetries });
}
