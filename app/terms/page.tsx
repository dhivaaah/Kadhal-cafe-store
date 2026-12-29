import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'Terms & Conditions · Kadhal Cafe',
  description: 'Terms governing purchases, pricing, payments, and customer responsibilities at Kadhal Cafe.',
};

export default function TermsPage() {
  return (
    <PolicyPage
      eyebrow="Legal Terms"
      title="Terms & Conditions"
      lead="These terms govern your use of the Kadhal Cafe storefront and purchases made through it."
    >
      <Section heading="Business identity">
        <p>Kadhal Cafe is operated by <strong>Divakar Venky</strong> (Individual / Sole Proprietor), located in Arani, Tamil Nadu 632512, India. GST registration is not currently held.</p>
      </Section>

      <Section heading="Pricing, ordering & payment">
        <p>All prices are displayed in Indian Rupees (INR). Shipping is free across India. Final order totals are verified server-side before payment is initiated. An order is confirmed only after payment verification succeeds.</p>
      </Section>

      <Section heading="Product representation">
        <p>We aim to display poster artwork and sizes (A5, A4, A3) accurately. Minor colour or brightness differences may occur between digital screens and physical prints.</p>
      </Section>

      <Section heading="Customer responsibilities & uploaded photos">
        <p>You agree to provide accurate contact and delivery information. If you upload photos for custom packs, you confirm that you own or have permission to use those images. You retain ownership of your photos and grant us permission solely to print and fulfil your order.</p>
      </Section>

      <Section heading="Intellectual property & governing law">
        <p>Storefront branding, layout, and original site content belong to Kadhal Cafe unless otherwise stated. These terms are governed by the laws of India, without limiting any mandatory consumer rights under the Consumer Protection Act, 2019.</p>
      </Section>
    </PolicyPage>
  );
}
