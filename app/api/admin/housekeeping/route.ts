import { z } from 'zod';
import { BUCKET, confirmPayment, db, fail, ok, razorpay } from '@/lib/server';
import { audit, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';
export const maxDuration = 60;

const HOUR = 3600000;

type Stale = { id: string; rzp_order_id: string | null; total: number };

async function staleUnpaid(): Promise<Stale[]> {
  const cutoff = new Date(Date.now() - 24 * HOUR).toISOString();
  const { data } = await db().from('orders').select('id,rzp_order_id,total').eq('status', 'pending_payment').lt('created_at', cutoff).limit(50);
  return (data ?? []) as Stale[];
}

/** Unused uploads older than 7 days, up to 1000 per run. */
async function orphanPhotos(): Promise<string[]> {
  const { data, error } = await db().rpc('orphan_photos', { p_limit: 1000 });
  if (error) throw error;
  return (data ?? []) as string[];
}

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  try {
    const [stale, orphans] = await Promise.all([staleUnpaid(), orphanPhotos()]);
    return ok({ staleUnpaid: stale.length, orphanPhotos: orphans.length });
  } catch (e) {
    console.error(e);
    return fail('Could not scan.', 500);
  }
}

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const parsed = z.object({ action: z.enum(['cancel_stale', 'delete_orphans']) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Unknown action.');
  const supa = db();

  if (parsed.data.action === 'delete_orphans') {
    const orphans = await orphanPhotos();
    let removed = 0;
    for (let i = 0; i < orphans.length; i += 100) {
      const chunk = orphans.slice(i, i + 100);
      const { error } = await supa.storage.from(BUCKET).remove(chunk);
      if (!error) removed += chunk.length;
    }
    await audit(req, 'delete_orphans', undefined, { removed });
    return ok({ removed });
  }

  // Never cancel blindly: a payment can land after the webhook failed. Ask Razorpay about each order first.
  const stale = await staleUnpaid();
  let cancelled = 0, recovered = 0, skipped = 0;
  for (const o of stale) {
    try {
      if (o.rzp_order_id) {
        const pays = (await razorpay().orders.fetchPayments(o.rzp_order_id)) as { items?: { id: string; status: string; amount: number }[] };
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
      console.error('stale order skipped', o.id, e);
      skipped++;
    }
  }
  await audit(req, 'cancel_stale', undefined, { cancelled, recovered, skipped });
  return ok({ cancelled, recovered, skipped });
}
