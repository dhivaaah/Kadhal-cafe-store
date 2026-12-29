import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { audit, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const IMAGE_URL = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Image URL must use HTTPS');

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const supa = db();
  const [{ data: cols, error }, { data: prods }] = await Promise.all([
    supa.from('collections').select('slug,name,description,cover_url,sort_order,visible,created_at').order('sort_order').order('slug'),
    supa.from('products').select('collection,active'),
  ]);
  if (error) return fail('Could not load collections. Ensure migration 003 is applied.', 500);
  const rows = (prods ?? []) as { collection: string; active: boolean }[];
  const collections = (cols ?? []).map((c) => ({
    ...c,
    activeCount: rows.filter((p) => p.collection === c.slug && p.active).length,
    totalCount: rows.filter((p) => p.collection === c.slug).length,
  }));
  return ok({ collections });
}

const Create = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, 'Slug: lowercase letters, numbers and dashes only'),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).nullable().optional(),
  cover_url: IMAGE_URL.nullable().optional(),
  sort_order: z.number().int().min(0).max(999).default(0),
  visible: z.boolean().default(true),
});

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const parsed = Create.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the fields.');

  const { error } = await db().from('collections').insert(parsed.data);
  if (error?.code === '23505') return fail('That collection slug already exists.', 409);
  if (error) return fail('Could not add collection.', 500);
  await audit(req, 'collection_add', parsed.data.slug, parsed.data);
  return ok({ ok: true });
}
