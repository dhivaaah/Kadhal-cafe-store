import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { audit, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const COLLECTION_SLUG = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, 'Invalid collection');
const SIZES = ['A5', 'A4', 'A3'] as const;
const IMAGE_URL = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Image URL must use HTTPS');

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const { data, error } = await db()
    .from('products')
    .select('sku,art,name,collection,kind,description,default_size,image_url,price_up,stock,active,created_at')
    .order('art')
    .order('sku');
  if (error) return fail('Could not load products.', 500);
  return ok({ products: data ?? [] });
}

const Create = z.object({
  sku: z.string().trim().regex(/^[A-Za-z0-9-]{2,30}$/, 'SKU: letters, numbers and dashes only'),
  art: z.number().int().min(0).max(99),
  name: z.string().trim().min(1).max(80),
  collection: COLLECTION_SLUG,
  kind: z.string().trim().min(1).max(40).default('Print'),
  description: z.string().trim().max(400).nullable().optional(),
  default_size: z.enum(SIZES).nullable().optional(),
  image_url: IMAGE_URL.nullable().optional(),
  price_up: z.number().int().min(0).max(5000).default(0),
  stock: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(false),
});

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const parsed = Create.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the fields.');
  const { error } = await db().from('products').insert({ ...parsed.data, sku: parsed.data.sku.toUpperCase() });
  if (error?.code === '23505') return fail('That SKU already exists.', 409);
  if (error) return fail('Could not add the product.', 500);
  await audit(req, 'product_add', parsed.data.sku.toUpperCase(), parsed.data);
  return ok({ ok: true });
}
