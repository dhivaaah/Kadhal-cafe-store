import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'Cancellation Policy · Kadhal Cafe',
  description: 'How order cancellations work before and after production begins at Kadhal Cafe.',
};

export default function CancellationPolicyPage() {
  return (
    <PolicyPage
      eyebrow="Order Changes"
      title="Cancellation Policy"
      lead="Orders can be cancelled before they enter print production. Once printing has started, voluntary cancellations may not be possible."
    >
      <Section heading="Before production begins">
        <p>Unpaid orders are automatically expired if payment is not completed. If you have paid for an order that has <strong>not yet entered printing</strong>, contact us immediately at <a href="mailto:Divflixx@gmail.com" style={{ color: '#FF3D6E', fontWeight: 600 }}>Divflixx@gmail.com</a> or <a href="tel:+919597696972" style={{ color: '#FF3D6E', fontWeight: 600 }}>+91 95976 96972</a> (Monday–Friday, 9 AM–10 PM) with your Order ID to request cancellation.</p>
      </Section>

      <Section heading="After production begins">
        <p>Because our posters and custom photo packs are printed to order, orders that have already entered printing or have been packed/shipped cannot be cancelled voluntarily for change of mind.</p>
      </Section>

      <Section heading="Cancelled orders & refunds">
        <p>Where a paid order is cancelled by us or approved for cancellation prior to production, the payment is marked for refund to the original payment method. Nothing in this policy limits your statutory rights under applicable Indian consumer protection law.</p>
      </Section>
    </PolicyPage>
  );
}
