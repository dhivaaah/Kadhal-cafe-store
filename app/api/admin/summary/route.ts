import { db, fail, ok } from '@/lib/server';
import { ORDER_STATUSES, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const DAY = 86400000;
/** India has no DST, so a fixed +05:30 offset gives the shop's calendar day. */
const istDay = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 10);

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const supa = db();

  const [counts, paid, low, attention] = await Promise.all([
    Promise.all(ORDER_STATUSES.map((s) => supa.from('orders').select('id', { count: 'exact', head: true }).eq('status', s))),
    supa.rpc('revenue_by_day'),
    supa.from('products').select('sku,name,stock').eq('active', true).lte('stock', 3).order('stock').order('sku').limit(20),
    supa.from('orders').select('id,customer_name,status,total,note,oversold').or('refund_status.eq.due,and(status.neq.cancelled,or(oversold.eq.true,note.not.is.null))').order('created_at', { ascending: false }).limit(15),
  ]);
  if (paid.error || low.error || attention.error) return fail('Could not load the summary.', 500);

  const byStatus: Record<string, number> = {};
  ORDER_STATUSES.forEach((s, i) => { byStatus[s] = counts[i].count ?? 0; });

  const rows = (paid.data ?? []) as { day: string; revenue: number; orders: number }[];
  const days: { day: string; revenue: number; orders: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const day = istDay(new Date(Date.now() - i * DAY).toISOString());
    const r = rows.find((x) => x.day === day);
    days.push({ day, revenue: Number(r?.revenue ?? 0), orders: Number(r?.orders ?? 0) });
  }

  return ok({
    byStatus,
    revenue30: rows.reduce((s, r) => s + Number(r.revenue), 0),
    orders30: rows.reduce((s, r) => s + Number(r.orders), 0),
    days,
    lowStock: low.data ?? [],
    attention: attention.data ?? [],
  });
}
