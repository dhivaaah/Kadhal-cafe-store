import { db, fail, ok } from '@/lib/server';
import { FULFILMENT, ORDER_STATUSES, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';
const PAGE = 30;

const GROUPS: Record<string, readonly string[]> = {
  todo: ['paid', 'printing', 'packed'],
  shipped: ['shipped'],
  delivered: ['delivered'],
  unpaid: ['pending_payment'],
  cancelled: ['cancelled'],
};

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const u = new URL(req.url);
  const view = u.searchParams.get('view') ?? 'todo';
  const status = u.searchParams.get('status') ?? '';
  const page = Math.max(0, Number(u.searchParams.get('page') ?? 0) || 0);
  // Strip characters that have meaning inside a PostgREST filter string.
  const q = (u.searchParams.get('q') ?? '').replace(/[,()%*\\"']/g, ' ').trim().slice(0, 60);

  let query = db()
    .from('orders')
    .select('id,status,customer_name,email,phone,address,total,created_at,paid_at,oversold,note,tracking_url', { count: 'exact' })
    // Oldest first for the to-do queue (first in, first out), newest first everywhere else.
    .order('created_at', { ascending: view === 'todo' })
    .range(page * PAGE, page * PAGE + PAGE - 1);

  if (status && (ORDER_STATUSES as readonly string[]).includes(status)) query = query.eq('status', status);
  else if (view === 'attention') query = query.or('refund_status.eq.due,and(oversold.eq.true,status.neq.cancelled)');
  else if (GROUPS[view]) query = query.in('status', GROUPS[view] as string[]);
  else if (view === 'paid') query = query.in('status', FULFILMENT as unknown as string[]);

  if (q) query = query.or(`id.ilike.%${q}%,customer_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);

  const { data, count, error } = await query;
  if (error) return fail('Could not load orders.', 500);
  return ok({ orders: data ?? [], total: count ?? 0, page, pageSize: PAGE });
}
