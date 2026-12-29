import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'About Us · Kadhal Cafe',
  description: 'Learn about Kadhal Cafe, an independent cinema poster shop operated by Divakar Venky in Arani, Tamil Nadu.',
};

export default function AboutPage() {
  return (
    <PolicyPage
      eyebrow="About Kadhal Cafe"
      title="Cinema posters, printed to order."
      lead="Kadhal Cafe is an independent online poster storefront operated by Divakar Venky, focused on Tamil, Indian, and world cinema artwork and custom photo packs."
    >
      <Section heading="Business details">
        <p><strong>Brand name:</strong> Kadhal Cafe</p>
        <p><strong>Proprietor:</strong> Divakar Venky (Individual / Sole Proprietor)</p>
        <p><strong>Location:</strong> Arani, Tamil Nadu 632512, India</p>
        <p><strong>GST registration:</strong> Not currently registered for GST.</p>
      </Section>

      <Section heading="What we sell">
        <p>We offer cinema-inspired physical posters, curated poster bundles, and custom photo packs in A5, A4, and A3 sizes. Orders are printed to order and shipped free across India.</p>
      </Section>

      <Section heading="How to reach us">
        <p>Questions about an order, product, or policy can be sent to <a href="mailto:Divflixx@gmail.com" style={{ color: '#FF3D6E', fontWeight: 600 }}>Divflixx@gmail.com</a> or via phone/WhatsApp at <a href="tel:+919597696972" style={{ color: '#FF3D6E', fontWeight: 600 }}>+91 95976 96972</a> (Monday–Friday, 9 AM–10 PM).</p>
      </Section>
    </PolicyPage>
  );
}
