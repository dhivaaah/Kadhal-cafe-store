import { ok } from '@/lib/server';
import { requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  return ok({ ok: true });
}
