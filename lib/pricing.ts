/**
 * The ONLY source of truth for money. The browser shows prices for convenience,
 * but every rupee charged is recomputed here from these tables.
 */
export const SIZES = [
  { label: 'A5', price: 129 },
  { label: 'A4', price: 139 },
  { label: 'A3', price: 149 },
] as const;

export const SHIPPING = 0; // FREE shipping across India
export const PACK_COUNTS = [3, 5, 7] as const;
export const DISCOUNTS: ReadonlyArray<readonly [number, number]> = [];

export type CustomInput = { pack: 3 | 5 | 7; sizes: string[] };

export function priceCustomPack(
  i: CustomInput,
  sizeTable: ReadonlyArray<{ label: string; price: number }> = SIZES,
): { slots: number; price: number; label: string } | null {
  if (!PACK_COUNTS.includes(i.pack)) return null;
  if (!Array.isArray(i.sizes) || i.sizes.length !== i.pack) return null;
  let total = 0;
  for (const sz of i.sizes) {
    const found = sizeTable.find((s) => s.label === sz);
    if (!found) return null;
    total += found.price;
  }
  return {
    slots: i.pack,
    price: total,
    label: `Custom Pack of ${i.pack} (${i.sizes.join(', ')})`,
  };
}

export function priceBundle(
  posterCount: number,
  size: string,
  sizeTable: ReadonlyArray<{ label: string; price: number }> = SIZES,
): number | null {
  if (posterCount < 2 || posterCount > 3) return null;
  const found = sizeTable.find((s) => s.label === size);
  if (!found) return null;
  return found.price * posterCount;
}

export type PricedLine = {
  kind: 'catalogue' | 'custom';
  sku?: string; label: string; size?: string; config?: unknown;
  qty: number; unit: number; total: number;
};

export function computeTotals(
  lines: PricedLine[],
  discounts: ReadonlyArray<readonly [number, number]> = DISCOUNTS,
  shippingCost: number = SHIPPING,
) {
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const catLines = lines.filter((l) => l.kind === 'catalogue');
  const catQty = catLines.reduce((s, l) => s + l.qty, 0);
  const catSubtotal = catLines.reduce((s, l) => s + l.total, 0);
  const sorted = [...discounts].sort((a, b) => b[0] - a[0]);
  const pct = (sorted.find(([min]) => catQty >= min) ?? [0, 0])[1];
  const discount = Math.round((catSubtotal * pct) / 100);
  const shipping = shippingCost;
  return { subtotal, discount, shipping, total: subtotal - discount + shipping, pct };
}
