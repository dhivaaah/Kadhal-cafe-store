import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { ART_BUCKET, audit, extractArtPath, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const SIZES = ['A5', 'A4', 'A3'] as const;
const IMAGE_URL = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Image URL must use HTTPS');

const Patch = z.object({
  art: z.number().int().min(0).max(99).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  collection: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/).optional(),
  kind: z.string().trim().min(1).max(40).optional(),
  description: z.string().trim().max(400).nullable().optional(),
  default_size: z.enum(SIZES).nullable().optional(),
  image_url: IMAGE_URL.nullable().optional(),
  price_up: z.number().int().min(0).max(5000).optional(),
  stock: z.number().int().min(0).max(100000).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ sku: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { sku } = await ctx.params;
  const normSku = sku.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,30}$/.test(normSku)) return fail('Invalid SKU.', 400);
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !Object.keys(parsed.data).length) return fail('Check the fields.');

  const supa = db();
  let oldImagePath: string | null = null;
  if (parsed.data.image_url !== undefined) {
    const { data: prev } = await supa.from('products').select('image_url').eq('sku', normSku).maybeSingle();
    const prevUrl = (prev as { image_url?: string | null } | null)?.image_url;
    if (prevUrl && prevUrl !== parsed.data.image_url) oldImagePath = extractArtPath(prevUrl);
  }

  const { data, error } = await supa.from('products').update(parsed.data).eq('sku', normSku).select('sku');
  if (error) return fail('Could not save.', 500);
  if (!data?.length) return fail('Product not found.', 404);
  if (oldImagePath) await supa.storage.from(ART_BUCKET).remove([oldImagePath]).catch(() => {});
  await audit(req, 'product_edit', normSku, parsed.data);
  return ok({ ok: true });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ sku: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { sku } = await ctx.params;
  const normSku = sku.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,30}$/.test(normSku)) return fail('Invalid SKU.', 400);

  const supa = db();
  const { data: prev } = await supa.from('products').select('sku,image_url').eq('sku', normSku).maybeSingle();
  if (!prev) return fail('Product not found.', 404);

  const { error } = await supa.from('products').delete().eq('sku', normSku);
  if (error) return fail('Could not delete product.', 500);

  const prevUrl = (prev as { image_url?: string | null }).image_url;
  const oldPath = prevUrl ? extractArtPath(prevUrl) : null;
  if (oldPath) {
    const { count } = await supa.from('products').select('sku', { count: 'exact', head: true }).eq('image_url', prevUrl!);
    if ((count ?? 0) === 0) await supa.storage.from(ART_BUCKET).remove([oldPath]).catch(() => {});
  }
  await audit(req, 'product_delete', normSku);
  return ok({ ok: true });
}
