import { z } from 'zod';
import { randomBytes } from 'crypto';
import { BUCKET, UUID, allow, clientIp, db, fail, ok, razorpay, razorpayKeyId } from '@/lib/server';
import { computeTotals, priceBundle, priceCustomPack, type PricedLine } from '@/lib/pricing';
import { loadSiteContent } from '@/lib/cms';

export const runtime = 'nodejs';

const Line = z.discriminatedUnion('k', [
  z.object({ k: z.literal('cat'), sku: z.string().max(40), sz: z.string().max(20), q: z.number().int().min(1).max(50) }),
  z.object({ k: z.literal('bnd'), sku: z.string().max(40), sz: z.enum(['A5', 'A4', 'A3']), q: z.number().int().min(1).max(20) }),
  z.object({
    k: z.literal('cus'),
    pack: z.union([z.literal(3), z.literal(5), z.literal(7)]),
    sizes: z.array(z.enum(['A5', 'A4', 'A3'])).min(3).max(7),
    ph: z.array(z.string().max(200)).min(3).max(7),
    q: z.literal(1),
  }),
]);
const Body = z.object({
  sid: z.string().regex(UUID),
  customer: z.object({ name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email().max(120), phone: z.string().regex(/^[6-9]\d{9}$/) }),
  address: z.object({ a: z.string().trim().min(6).max(200), c: z.string().trim().min(1).max(60), z: z.string().regex(/^\d{6}$/), s: z.string().trim().min(1).max(60) }),
  lines: z.array(Line).min(1).max(30),
});

export async function POST(req: Request) {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    return fail('Online checkout is temporarily unavailable while payment setup is being completed.', 503);
  }
  if (!(await allow(`checkout:${clientIp(req)}`, 10, 600))) return fail('Too many attempts. Wait a few minutes.', 429);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Check your name, mobile, address and pincode.');
  const { sid, customer, address, lines } = parsed.data;
  const supa = db();
  await supa.rpc('release_expired_holds');

  // 1. Catalogue lines: prices and stock come from the database, never from the browser.
  const skus = [...new Set(lines.flatMap((l) => (l.k === 'cat' ? [l.sku] : [])))];
  const prods = new Map<string, { name: string; price_up: number; stock: number; fulfilment_mode: string }>();
  if (skus.length) {
    const { data, error } = await supa.from('products').select('sku,name,price_up,stock,fulfilment_mode').in('sku', skus).eq('active', true);
    if (error) return fail('Could not check availability. Try again.', 500);
    for (const p of (data ?? []) as { sku: string; name: string; price_up: number; stock: number; fulfilment_mode: string }[]) prods.set(p.sku, p);
  }
  const wanted = new Map<string, number>();
  for (const l of lines) if (l.k === 'cat') wanted.set(l.sku, (wanted.get(l.sku) ?? 0) + l.q);
  for (const [sku, q] of wanted) {
    const p = prods.get(sku);
    if (!p) return fail('A poster in your bag is no longer available. Remove it and try again.', 409);
    if (p.fulfilment_mode === 'inventory_backed' && p.stock < q) {
      return fail(`Only ${p.stock} left of ${p.name}. Lower the quantity and try again.`, 409);
    }
  }

  // 2. Custom lines: price from the builder tables, and every photo must really be in storage.
  const stored = new Set<string>();
  if (lines.some((l) => l.k === 'cus')) {
    const { data } = await supa.storage.from(BUCKET).list(`incoming/${sid}`, { limit: 1000 });
    // Uploads close to the 7-day cleanup are refused so cleanup can never race a new order.
    for (const f of data ?? []) if (Date.now() - new Date(f.created_at ?? Date.now()).getTime() < 6 * 86400000) stored.add(`incoming/${sid}/${f.name}`);
  }
  const site = await loadSiteContent('published');
  const used = new Set<string>();
  const priced: (PricedLine & { photos: string[] })[] = [];
  for (const l of lines) {
    if (l.k === 'cat') {
      const size = site.pricing.sizes.find((z) => z.label === l.sz);
      if (!size) return fail('Unknown poster size. Remove the item and add it again.');
      const unit = size.price + prods.get(l.sku)!.price_up;
      priced.push({ kind: 'catalogue', sku: l.sku, label: `${prods.get(l.sku)!.name} · ${size.label}`, size: size.label, qty: l.q, unit, total: unit * l.q, photos: [] });
    } else if (l.k === 'bnd') {
      const { data: bnd } = await supa.from('bundles').select('sku,name,sizes,price,active,fulfilment_mode').eq('sku', l.sku.trim().toUpperCase()).eq('active', true).maybeSingle();
      if (!bnd) return fail('A bundle in your bag is no longer available. Remove it and try again.', 409);
      const b = bnd as { sku: string; name: string; sizes: string[]; price: number; fulfilment_mode: string };
      if (!b.sizes.includes(l.sz)) return fail(`Size ${l.sz} is not available for ${b.name}.`);
      const { data: bItems } = await supa.from('bundle_items').select('product_sku').eq('bundle_sku', b.sku).order('sort_order');
      const includedSkus = ((bItems ?? []) as { product_sku: string }[]).map((x) => x.product_sku);
      if (includedSkus.length < 2 || includedSkus.length > 3) return fail('This bundle is incomplete. Remove it and try again.', 409);
      const unitPrice = priceBundle(includedSkus.length, l.sz, site.pricing.sizes);
      if (unitPrice === null) return fail(`Could not price ${b.name} for size ${l.sz}.`);
      priced.push({
        kind: 'custom',
        sku: b.sku,
        label: `${b.name} · ${l.sz} (Bundle)`,
        size: l.sz,
        config: { bundle: true, bundle_sku: b.sku, included_skus: includedSkus },
        qty: l.q,
        unit: unitPrice,
        total: unitPrice * l.q,
        photos: [],
      });
    } else {
      const c = priceCustomPack({ pack: l.pack, sizes: l.sizes }, site.pricing.sizes);
      if (!c) return fail('That custom pack is not valid. Rebuild it and try again.');
      if (l.ph.length !== c.slots) return fail(`Add all ${c.slots} photos for your custom pack.`);
      for (const p of l.ph) {
        if (!stored.has(p) || used.has(p)) return fail('A photo is missing. Re-add your custom pack.');
        used.add(p);
      }
      priced.push({ kind: 'custom', label: c.label, size: 'Mixed', config: { pack: l.pack, sizes: l.sizes }, qty: 1, unit: c.price, total: c.price, photos: l.ph });
    }
  }
  const t = computeTotals(priced, site.pricing.discounts, 0);

  // 3. Save the order as pending, then ask Razorpay for a payment of exactly t.total.
  const id = 'KC' + Date.now().toString(36).toUpperCase() + randomBytes(2).toString('hex').toUpperCase();
  const { data: token, error: oErr } = await supa.rpc('create_order', {
    p_order: { id, name: customer.name, email: customer.email, phone: customer.phone, address, subtotal: t.subtotal, discount: t.discount, shipping: t.shipping, total: t.total },
    p_lines: priced,
  });
  if (oErr?.message.includes('OUT_OF_STOCK')) return fail('A poster in your bag just sold out. Refresh and try again.', 409);
  if (oErr || !token) {
    console.error('create_order failed', oErr);
    return fail('Could not create your order. Try again.', 500);
  }

  try {
    const rz = await razorpay().orders.create({ amount: t.total * 100, currency: 'INR', receipt: id, notes: { order_id: id } });
    const { error: linkErr } = await supa.from('orders').update({ rzp_order_id: rz.id }).eq('id', id);
    if (linkErr) throw linkErr;
    return ok({ orderId: id, token: token as string, razorpayOrderId: rz.id, keyId: razorpayKeyId(), total: t.total });
  } catch (e) {
    console.error('razorpay order create failed', e);
    await supa.rpc('expire_order', { p_order: id, p_note: 'razorpay order create failed' });
    return fail('Could not start the payment. Try again in a moment.', 502);
  }
}
