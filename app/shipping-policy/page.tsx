import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'Shipping Policy · Kadhal Cafe',
  description: 'Free shipping across India for all Kadhal Cafe poster orders.',
};

export default function ShippingPolicyPage() {
  return (
    <PolicyPage
      eyebrow="Delivery Information"
      title="Shipping Policy"
      lead="Every order placed on Kadhal Cafe includes free shipping across India with no minimum order value."
    >
      <Section heading="Coverage & shipping charges">
        <p>We ship physical posters, curated bundles, and custom photo packs to serviceable pincodes across India. Shipping is <strong>free (₹0)</strong> on all orders.</p>
      </Section>

      <Section heading="Order processing & delivery">
        <p>Orders are printed to order after payment is verified. Processing and estimated delivery timelines are shared along with your order update and tracking link once dispatched. We do not publish a fixed guaranteed delivery window until courier dispatch is confirmed.</p>
      </Section>

      <Section heading="Tracking your order">
        <p>Once shipped, your tracking link is attached to your order status page and sent to the email address used at checkout.</p>
      </Section>

      <Section heading="Address accuracy, delays & lost/damaged shipments">
        <p>Please double-check your delivery address and pincode before placing an order. If you need an address correction before dispatch, contact <a href="mailto:Divflixx@gmail.com" style={{ color: '#FF3D6E', fontWeight: 600 }}>Divflixx@gmail.com</a> or <a href="tel:+919597696972" style={{ color: '#FF3D6E', fontWeight: 600 }}>+91 95976 96972</a> immediately. If a shipment is delayed, lost in transit, or arrives damaged, reach out with your Order ID and photos of the package so we can investigate and arrange an appropriate resolution.</p>
      </Section>
    </PolicyPage>
  );
}
