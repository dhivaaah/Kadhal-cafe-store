import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'Refund Policy · Kadhal Cafe',
  description: 'Returns, reprints, and refunds for defective, damaged, or incorrect orders at Kadhal Cafe.',
};

export default function RefundPolicyPage() {
  return (
    <PolicyPage
      eyebrow="Returns & Refunds"
      title="Refund Policy"
      lead="We do not accept voluntary change-of-mind returns on made-to-order prints, but defective, damaged, incorrect, or legally eligible orders will receive an appropriate resolution."
    >
      <Section heading="Voluntary change-of-mind returns">
        <p>All posters, curated bundles, and custom photo packs are printed to order. Accordingly, we do not offer voluntary returns or exchanges for change of mind, incorrect size selection by the customer, or minor colour variations between digital screens and printed output.</p>
      </Section>

      <Section heading="Damaged, defective, incorrect, or lost orders">
        <p>If your order arrives damaged, defective, or incorrect, or is confirmed lost in transit, please contact us with your <strong>Order ID</strong> and clear photos of the product and packaging:</p>
        <p>Email: <a href="mailto:Divflixx@gmail.com" style={{ color: '#FF3D6E', fontWeight: 600 }}>Divflixx@gmail.com</a> · Phone / WhatsApp: <a href="tel:+919597696972" style={{ color: '#FF3D6E', fontWeight: 600 }}>+91 95976 96972</a> (Monday–Friday, 9 AM–10 PM).</p>
        <p>Following review, eligible orders will receive an appropriate resolution such as a replacement/reprint or a refund to the original payment method.</p>
      </Section>

      <Section heading="Refund method & timing">
        <p>Approved refunds are initiated to the original payment method used at checkout. Bank/payment-provider settlement timing depends on the payment gateway and your bank.</p>
      </Section>

      <Section heading="Statutory consumer rights">
        <p>Nothing in this policy excludes, restricts, or modifies any rights or remedies available to consumers under the Consumer Protection Act, 2019, the Consumer Protection (E-Commerce) Rules, 2020, or other applicable Indian law.</p>
      </Section>
    </PolicyPage>
  );
}
