import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { ART_BUCKET, audit, extractArtPath, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const IMAGE_URL = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Image URL must use HTTPS');

const Patch = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  cover_url: IMAGE_URL.nullable().optional(),
  sort_order: z.number().int().min(0).max(999).optional(),
  visible: z.boolean().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { slug } = await ctx.params;
  const norm = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(norm)) return fail('Invalid slug.', 400);

  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !Object.keys(parsed.data).length) return fail('Check the fields.');

  const supa = db();
  let oldPath: string | null = null;
  if (parsed.data.cover_url !== undefined) {
    const { data: prev } = await supa.from('collections').select('cover_url').eq('slug', norm).maybeSingle();
    const prevUrl = (prev as { cover_url?: string | null } | null)?.cover_url;
    if (prevUrl && prevUrl !== parsed.data.cover_url) oldPath = extractArtPath(prevUrl);
  }

  const { data, error } = await supa.from('collections').update(parsed.data).eq('slug', norm).select('slug');
  if (error) return fail('Could not save collection.', 500);
  if (!data?.length) return fail('Collection not found.', 404);
  if (oldPath) await supa.storage.from(ART_BUCKET).remove([oldPath]).catch(() => {});
  await audit(req, 'collection_edit', norm, parsed.data);
  return ok({ ok: true });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const no = requireAdmin(req);
  if (no) return no;
  const { slug } = await ctx.params;
  const norm = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(norm)) return fail('Invalid slug.', 400);

  const supa = db();
  const { count } = await supa.from('products').select('sku', { count: 'exact', head: true }).eq('collection', norm);
  if ((count ?? 0) > 0) return fail('Reassign or delete products in this collection first.', 409);

  const { data: prev } = await supa.from('collections').select('cover_url').eq('slug', norm).maybeSingle();
  if (!prev) return fail('Collection not found.', 404);

  const { error } = await supa.from('collections').delete().eq('slug', norm);
  if (error) return fail('Could not delete collection.', 500);

  const oldPath = prev.cover_url ? extractArtPath(prev.cover_url) : null;
  if (oldPath) await supa.storage.from(ART_BUCKET).remove([oldPath]).catch(() => {});
  await audit(req, 'collection_delete', norm);
  return ok({ ok: true });
}
