import { db, fail, ok } from '@/lib/server';
import { isAdmin } from '@/lib/admin';
import { loadSiteContent } from '@/lib/cms';
import { priceBundle } from '@/lib/pricing';

export const runtime = 'nodejs';

const FALLBACK_COLLECTIONS = [
  { slug: 'tamil', name: 'Tamil cinema', description: null, cover_url: null, sort_order: 0 },
  { slug: 'indian', name: 'Indian cinema', description: null, cover_url: null, sort_order: 1 },
  { slug: 'world', name: 'World cinema', description: null, cover_url: null, sort_order: 2 },
  { slug: 'romance', name: 'Romance and nostalgia', description: null, cover_url: null, sort_order: 3 },
  { slug: 'typographical', name: 'Typographical', description: null, cover_url: null, sort_order: 4 },
];

export async function GET(req: Request) {
  const supa = db();
  await supa.rpc('release_expired_holds');

  const wantPreview = new URL(req.url).searchParams.get('preview') === '1';
  let preview = false;
  if (wantPreview) {
    try { preview = isAdmin(req); } catch { preview = false; }
  }

  const [{ data: products, error: pErr }, { data: cols, error: cErr }, { data: rawBundles, error: bErr }, { data: rawBundleItems }, cms] = await Promise.all([
    supa.from('products').select('sku,art,name,collection,kind,description,default_size,image_url,price_up,stock').eq('active', true).order('art'),
    supa.from('collections').select('slug,name,description,cover_url,sort_order,visible').eq('visible', true).order('sort_order').order('slug'),
    supa.from('bundles').select('sku,name,theme,description,cover_url,sizes,price,sort_order').eq('active', true).order('sort_order').order('sku'),
    supa.from('bundle_items').select('bundle_sku,product_sku,sort_order').order('sort_order'),
    loadSiteContent(preview ? 'draft' : 'published'),
  ]);

  if (pErr) return fail('Could not load the catalogue.', 500);

  const activeList = (products ?? []) as { sku: string; art: number; name: string; collection: string; image_url?: string | null }[];
  const activeBySku = new Map(activeList.map((p) => [p.sku, p]));

  const baseCols = cErr || !cols ? FALLBACK_COLLECTIONS : cols;
  const collections = baseCols.map((c) => ({
    slug: c.slug,
    name: c.name,
    description: c.description ?? null,
    cover_url: c.cover_url ?? null,
    sort_order: c.sort_order ?? 0,
    count: activeList.filter((p) => p.collection === c.slug).length,
  }));

  const bundles = bErr || !rawBundles ? [] : (rawBundles as { sku: string; name: string; theme: string | null; description: string | null; cover_url: string | null; sizes: string[]; price: number; sort_order: number }[])
    .map((b) => {
      const items = ((rawBundleItems ?? []) as { bundle_sku: string; product_sku: string; sort_order: number }[])
        .filter((it) => it.bundle_sku === b.sku)
        .map((it) => activeBySku.get(it.product_sku))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((p) => ({ sku: p.sku, name: p.name, art: p.art, image_url: p.image_url ?? null }));
      return {
        ...b,
        size_prices: Object.fromEntries(
          b.sizes
            .map((sz) => [sz, priceBundle(items.length, sz, cms.pricing.sizes)])
            .filter((entry): entry is [string, number] => entry[1] !== null),
        ),
        items,
      };
    })
    .filter((b) => b.items.length >= 2 && b.items.length <= 3);

  return ok(
    {
      sizes: cms.pricing.sizes,
      shipping: cms.pricing.shipping,
      discounts: cms.pricing.discounts,
      products: products ?? [],
      collections,
      bundles,
      cms,
      preview,
    },
    preview ? 'no-store' : 'public, s-maxage=15, stale-while-revalidate=60',
  );
}
