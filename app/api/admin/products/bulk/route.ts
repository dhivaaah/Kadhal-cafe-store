import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { audit, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const COLS = ['sku', 'art', 'name', 'collection', 'kind', 'description', 'default_size', 'image_url', 'price_up', 'stock', 'active'] as const;
const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const { data, error } = await db().from('products').select(COLS.join(',')).order('art').order('sku');
  if (error) return fail('Could not export products.', 500);
  const out = [COLS.join(',')];
  for (const r of (data ?? []) as unknown as Record<string, unknown>[]) {
    out.push(COLS.map((c) => cell(r[c])).join(','));
  }
  return new Response(out.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="products.csv"',
      'Cache-Control': 'no-store',
    },
  });
}

const Item = z.object({
  sku: z.string().trim().regex(/^[A-Za-z0-9-]{2,30}$/).transform((s) => s.toUpperCase()),
  art: z.number().int().min(0).max(99).default(0),
  name: z.string().trim().min(1).max(80),
  collection: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/),
  kind: z.string().trim().min(1).max(40).default('Print'),
  description: z.string().trim().max(400).nullable().optional(),
  default_size: z.enum(['A5', 'A4', 'A3']).nullable().optional(),
  image_url: z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u)).nullable().optional(),
  price_up: z.number().int().min(0).max(5000).default(0),
  stock: z.number().int().min(0).max(100000).default(0),
});

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const parsed = z.object({ items: z.array(Item).min(1).max(100) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid import payload.');

  const rows = parsed.data.items.map((x) => ({ ...x, active: false }));
  const { error } = await db().from('products').upsert(rows, { onConflict: 'sku' });
  if (error) return fail('Bulk import failed: ' + error.message, 500);
  await audit(req, 'product_bulk_import', undefined, { count: rows.length });
  return ok({ imported: rows.length });
}
