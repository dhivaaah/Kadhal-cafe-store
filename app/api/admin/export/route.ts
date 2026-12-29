import { db, fail } from '@/lib/server';
import { requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const COLS = ['id', 'created_at', 'paid_at', 'status', 'refund_status', 'customer_name', 'email', 'phone', 'address', 'subtotal', 'discount', 'shipping', 'total', 'rzp_payment_id', 'tracking_url'];
/** Quotes every cell and defuses values a spreadsheet would run as a formula. */
const cell = (v: unknown) => {
  const s = v == null ? '' : typeof v === 'object' ? Object.values(v).join(', ') : String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const out = [COLS.join(',')];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('orders').select(COLS.join(',')).order('created_at').order('id').range(from, from + 999);
    if (error) return fail('Could not export.', 500);
    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    for (const r of rows) out.push(COLS.map((c) => cell(r[c])).join(','));
    if (rows.length < 1000) break;
  }
  return new Response(out.join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"', 'Cache-Control': 'no-store' } });
}
