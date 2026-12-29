import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { audit, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const SIZES = ['A5', 'A4', 'A3'] as const;
const IMAGE_URL = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Image URL must use HTTPS');

const CreateBundle = z.object({
  sku: z.string().trim().regex(/^[A-Za-z0-9-]{2,30}$/, 'SKU: letters, numbers and dashes only').transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(80),
  theme: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().max(400).nullable().optional(),
  cover_url: IMAGE_URL.nullable().optional(),
  sizes: z.array(z.enum(SIZES)).min(1).max(3).default(['A5', 'A4', 'A3']),
  price: z.number().int().min(1).max(50000),
  sort_order: z.number().int().min(0).max(999).default(0),
  active: z.boolean().default(false),
  productSkus: z.array(z.string().trim().min(1).max(30)).min(2, 'A bundle must have 2 or 3 posters').max(3, 'A bundle must have 2 or 3 posters'),
});

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const supa = db();

  const [{ data: bundles, error: bErr }, { data: items, error: iErr }] = await Promise.all([
    supa.from('bundles').select('sku,name,theme,description,cover_url,sizes,price,active,sort_order,created_at,updated_at').order('sort_order').order('sku'),
    supa.from('bundle_items').select('bundle_sku,product_sku,sort_order').order('sort_order'),
  ]);
  if (bErr) return fail('Could not load bundles. Ensure migration 005 is applied.', 500);
  if (iErr) return fail('Could not load bundle items.', 500);

  const byBundle = new Map<string, string[]>();
  for (const it of (items ?? []) as { bundle_sku: string; product_sku: string }[]) {
    const arr = byBundle.get(it.bundle_sku) ?? [];
    arr.push(it.product_sku);
    byBundle.set(it.bundle_sku, arr);
  }

  return ok({
    bundles: (bundles ?? []).map((b) => ({ ...b, productSkus: byBundle.get(b.sku) ?? [] })),
  });
}

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const parsed = CreateBundle.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check bundle fields.');

  const d = parsed.data;
  const uniqueSkus = [...new Set(d.productSkus.map((s) => s.toUpperCase()))];
  if (uniqueSkus.length !== d.productSkus.length) return fail('Duplicate posters are not allowed in the same bundle.');

  const supa = db();
  const { data: prods, error: pErr } = await supa.from('products').select('sku,active').in('sku', uniqueSkus);
  if (pErr) return fail('Could not validate included posters.', 500);
  if ((prods ?? []).length !== uniqueSkus.length) return fail('One or more selected posters do not exist.', 400);
  if (d.active && (prods ?? []).some((p) => !p.active)) {
    return fail('All 2 or 3 posters must be active before publishing this bundle.', 400);
  }

  const uniqueSizes = [...new Set(d.sizes)];
  const { error: insErr } = await supa.from('bundles').insert({
    sku: d.sku,
    name: d.name,
    theme: d.theme || null,
    description: d.description || null,
    cover_url: d.cover_url || null,
    sizes: uniqueSizes,
    price: d.price,
    sort_order: d.sort_order,
    active: d.active,
  });
  if (insErr?.code === '23505') return fail('That bundle SKU already exists.', 409);
  if (insErr) return fail('Could not create bundle. Ensure migration 005 is applied.', 500);

  const { error: itemErr } = await supa.from('bundle_items').insert(
    uniqueSkus.map((product_sku, sort_order) => ({ bundle_sku: d.sku, product_sku, sort_order })),
  );
  if (itemErr) {
    await supa.from('bundles').delete().eq('sku', d.sku);
    return fail('Could not attach posters to bundle.', 500);
  }

  await audit(req, 'bundle_add', d.sku, { name: d.name, price: d.price, productSkus: uniqueSkus, active: d.active });
  return ok({ ok: true });
}
