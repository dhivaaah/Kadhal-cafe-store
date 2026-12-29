import { db, fail, ok } from '@/lib/server';

export const runtime = 'nodejs';

/** Order status for the customer. The secret token from checkout is the key, so ids cannot be guessed. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const t = new URL(req.url).searchParams.get('t') ?? '';
  if (!id || id.length > 40 || !/^[0-9a-f]{32}$/i.test(t)) return fail('Order not found.', 404);
  const { data } = await db().from('orders').select('status,total,tracking_url').eq('id', id).eq('public_token', t).maybeSingle();
  const o = data as { status: string; total: number; tracking_url: string | null } | null;
  if (!o) return fail('Order not found.', 404);
  return ok({ status: o.status, total: o.total, tracking: o.tracking_url });
}
