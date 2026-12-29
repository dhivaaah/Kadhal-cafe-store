import { z } from 'zod';
import { db } from '@/lib/server';
import { DISCOUNTS, SHIPPING, SIZES } from '@/lib/pricing';

export const SECTION_IDS = ['collections', 'shop', 'bundles', 'build', 'process', 'ig'] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export const SiteContentSchema = z.object({
  hero: z.object({
    eyebrow: z.string().trim().min(1).max(60),
    subtitle: z.string().trim().min(1).max(200),
    statusLine: z.string().trim().min(1).max(80),
    titleTop: z.string().trim().min(1).max(40),
    titleBottom: z.string().trim().min(1).max(40),
    tagline: z.string().trim().min(1).max(240),
    primaryCta: z.string().trim().min(1).max(40),
    secondaryCta: z.string().trim().min(1).max(40),
    bannerUrl: z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u)).nullable(),
    announcement: z.string().trim().max(160),
  }),
  sections: z.array(z.object({ id: z.enum(SECTION_IDS), visible: z.boolean() })).min(1).max(10),
  featuredSkus: z.array(z.string().trim().max(40)).max(24),
  featuredCollections: z.array(z.string().trim().max(40)).max(20),
  settings: z.object({
    supportEmail: z.string().trim().email().max(120),
    instagramHandle: z.string().trim().min(1).max(60),
    instagramUrl: z.string().trim().url().max(240).refine((u) => /^https:\/\//i.test(u)),
    whatsapp: z.string().trim().max(20),
    shippingText: z.string().trim().min(1).max(120),
    claims: z.array(z.string().trim().min(1).max(120)).min(1).max(6),
    policies: z.object({
      shipping: z.string().trim().min(1).max(1500),
      returns: z.string().trim().min(1).max(1500),
      specs: z.string().trim().min(1).max(1500),
      privacy: z.string().trim().min(1).max(1500),
      terms: z.string().trim().min(1).max(1500),
    }),
  }),
  pricing: z.object({
    sizes: z.array(z.object({ label: z.string().trim().min(1).max(20), price: z.number().int().min(1).max(50000) })).min(1).max(8),
    shipping: z.literal(0), // FREE SHIPPING across India preserved
    discounts: z.array(z.tuple([z.number().int().min(2).max(100), z.number().int().min(1).max(80)])).max(8),
  }),
});

export type SiteContent = z.infer<typeof SiteContentSchema>;

export const DEFAULT_SITE_CONTENT: SiteContent = {
  hero: {
    eyebrow: 'Cinema poster shop',
    subtitle: 'Original artwork for people who love films. Tamil, Indian and world cinema.',
    statusLine: 'Printed to order',
    titleTop: 'Kadhal',
    titleBottom: 'Cafe',
    tagline: 'Posters drawn from the films you quote, rewatch and never quite get over.',
    primaryCta: 'Shop posters',
    secondaryCta: 'Browse collections',
    bannerUrl: null,
    announcement: '',
  },
  sections: [
    { id: 'collections', visible: true },
    { id: 'shop', visible: true },
    { id: 'bundles', visible: true },
    { id: 'build', visible: true },
    { id: 'process', visible: true },
    { id: 'ig', visible: true },
  ],
  featuredSkus: [],
  featuredCollections: [],
  settings: {
    supportEmail: 'Divflixx@gmail.com',
    instagramHandle: '@kadhal_cafe_',
    instagramUrl: 'https://www.instagram.com/kadhal_cafe_/',
    whatsapp: '',
    shippingText: 'FREE SHIPPING across India',
    claims: ['FREE SHIPPING across India', 'Printed to order', 'Packed to protect your prints'],
    policies: {
      shipping: 'FREE SHIPPING across India on every order. Orders are printed to order. Dispatch and delivery timelines are shared with your tracking link once your order ships.',
      returns: 'Prints are made to order, so we cannot accept returns for change of mind. If your order arrives damaged or incorrect, write to us with photos and your order ID for a reprint or refund to the original payment method.',
      specs: 'Available in A5, A4 and A3. Colours may vary slightly between screens and print.',
      privacy: 'We use your name, email, mobile number and delivery address solely to process and deliver your order and respond to support requests. Details saved in your browser stay on your device. Customer photos uploaded for custom prints are stored privately and used only to fulfil your order. We do not sell your data.',
      terms: 'All prices are in Indian Rupees (INR). Orders are confirmed only after payment verification. Custom uploaded photos must be owned or authorized by you. These terms are governed by the laws of India.',
    },
  },
  pricing: {
    sizes: SIZES.map((s) => ({ label: s.label, price: s.price })),
    shipping: SHIPPING as 0,
    discounts: DISCOUNTS.map(([m, p]) => [m, p] as [number, number]),
  },
};

export async function loadSiteContent(mode: 'published' | 'draft' = 'published'): Promise<SiteContent> {
  try {
    const { data, error } = await db().from('site_content').select('draft,published').eq('id', 'storefront').maybeSingle();
    if (error || !data) return DEFAULT_SITE_CONTENT;
    const raw = mode === 'draft' ? data.draft : data.published;
    const parsed = SiteContentSchema.safeParse(raw);
    return parsed.success ? parsed.data : DEFAULT_SITE_CONTENT;
  } catch {
    return DEFAULT_SITE_CONTENT;
  }
}
