import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { ART_BUCKET, audit, extractArtPath, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const SIZES = ['A5', 'A4', 'A3'] as const;
const IMAGE_URL = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Image URL must use HTTPS');

const PatchBundle = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  theme: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().max(400).nullable().optional(),
  cover_url: IMAGE_URL.nullable().optional(),
  sizes: z.array(z.enum(SIZES)).min(1).max(3).optional(),
  price: z.number().int().min(1).max(50000).optional(),
  sort_order: z.number().int().min(0).max(999).optional(),
  active: z.boolean().optional(),
  productSkus: z.array(z.string().trim().min(1).max(30)).min(2, 'A bundle must have 2 or 3 posters').max(3, 'A bundle must have 2 or 3 posters').optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ sku: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { sku } = await ctx.params;
  const normSku = sku.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,30}$/.test(normSku)) return fail('Invalid bundle SKU.', 400);

  const parsed = PatchBundle.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !Object.keys(parsed.data).length) return fail(parsed.error?.issues[0]?.message ?? 'Check bundle fields.');

  const d = parsed.data;
  const supa = db();

  const { data: prev } = await supa.from('bundles').select('sku,active,cover_url').eq('sku', normSku).maybeSingle();
  if (!prev) return fail('Bundle not found.', 404);

  const willBeActive = d.active ?? (prev as { active: boolean }).active;
  let uniqueSkus: string[] | null = null;

  if (d.productSkus) {
    uniqueSkus = [...new Set(d.productSkus.map((s) => s.toUpperCase()))];
    if (uniqueSkus.length !== d.productSkus.length) return fail('Duplicate posters are not allowed in the same bundle.');
  }

  // Validate active requirement if publishing or changing items on an active bundle
  if (willBeActive) {
    const checkSkus = uniqueSkus ?? (
      ((await supa.from('bundle_items').select('product_sku').eq('bundle_sku', normSku)).data ?? []) as { product_sku: string }[]
    ).map((x) => x.product_sku);

    if (checkSkus.length < 2 || checkSkus.length > 3) return fail('A published bundle must contain exactly 2 or 3 posters.', 400);
    const { data: prods } = await supa.from('products').select('sku,active').in('sku', checkSkus);
    if ((prods ?? []).length !== checkSkus.length || (prods ?? []).some((p) => !p.active)) {
      return fail('All included posters must be active before publishing this bundle.', 400);
    }
  } else if (uniqueSkus) {
    const { data: prods } = await supa.from('products').select('sku').in('sku', uniqueSkus);
    if ((prods ?? []).length !== uniqueSkus.length) return fail('One or more selected posters do not exist.', 400);
  }

  const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (d.name !== undefined) upd.name = d.name;
  if (d.theme !== undefined) upd.theme = d.theme || null;
  if (d.description !== undefined) upd.description = d.description || null;
  if (d.cover_url !== undefined) upd.cover_url = d.cover_url || null;
  if (d.sizes !== undefined) upd.sizes = [...new Set(d.sizes)];
  if (d.price !== undefined) upd.price = d.price;
  if (d.sort_order !== undefined) upd.sort_order = d.sort_order;
  if (d.active !== undefined) upd.active = d.active;

  const { error: uErr } = await supa.from('bundles').update(upd).eq('sku', normSku);
  if (uErr) return fail('Could not update bundle.', 500);

  if (uniqueSkus) {
    await supa.from('bundle_items').delete().eq('bundle_sku', normSku);
    const { error: iErr } = await supa.from('bundle_items').insert(
      uniqueSkus.map((product_sku, sort_order) => ({ bundle_sku: normSku, product_sku, sort_order })),
    );
    if (iErr) return fail('Could not update included posters.', 500);
  }

  const prevUrl = (prev as { cover_url?: string | null }).cover_url;
  if (d.cover_url !== undefined && prevUrl && prevUrl !== d.cover_url) {
    const oldPath = extractArtPath(prevUrl);
    if (oldPath) await supa.storage.from(ART_BUCKET).remove([oldPath]).catch(() => {});
  }

  await audit(req, 'bundle_edit', normSku, { ...d, productSkus: uniqueSkus ?? undefined });
  return ok({ ok: true });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ sku: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { sku } = await ctx.params;
  const normSku = sku.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,30}$/.test(normSku)) return fail('Invalid bundle SKU.', 400);

  const supa = db();
  const { data: prev } = await supa.from('bundles').select('sku,cover_url').eq('sku', normSku).maybeSingle();
  if (!prev) return fail('Bundle not found.', 404);

  const { error } = await supa.from('bundles').delete().eq('sku', normSku);
  if (error) return fail('Could not delete bundle.', 500);

  const prevUrl = (prev as { cover_url?: string | null }).cover_url;
  const oldPath = prevUrl ? extractArtPath(prevUrl) : null;
  if (oldPath) await supa.storage.from(ART_BUCKET).remove([oldPath]).catch(() => {});

  await audit(req, 'bundle_delete', normSku);
  return ok({ ok: true });
}
