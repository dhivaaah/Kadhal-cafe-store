import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'Privacy Policy · Kadhal Cafe',
  description: 'How Kadhal Cafe collects, uses, stores, and protects customer information.',
};

export default function PrivacyPolicyPage() {
  return (
    <PolicyPage
      eyebrow="Data & Privacy"
      title="Privacy Policy"
      lead="We collect only the information needed to process, print, ship, and support your order. We do not sell your personal data."
    >
      <Section heading="Information we collect">
        <p>When you place an order, we collect your name, email address, mobile number, and delivery address (street, city, state, pincode). If you order a custom photo pack, the photos you upload are used strictly to print and fulfil your order.</p>
        <p>Your shopping bag is stored locally in your browser (<code>localStorage</code>) so items stay in your bag between visits.</p>
      </Section>

      <Section heading="How we store & process your data">
        <p><strong>Database & storage:</strong> Order records and product data are stored using Supabase. Custom uploaded photos are stored in a private storage bucket (<code>order-photos</code>) accessible only to authorised order fulfilment workflows.</p>
        <p><strong>Payments:</strong> Online payments are processed by a third-party payment gateway. We do not store card numbers, UPI PINs, or bank credentials on our servers.</p>
        <p><strong>Emails & delivery:</strong> Order updates may be sent via our transactional email provider (Resend) once enabled, and your shipping details are shared with the courier partner strictly to deliver your parcel.</p>
      </Section>

      <Section heading="Your rights & contact">
        <p>To request access to, correction of, or deletion of your personal data, or for any privacy concern, email <a href="mailto:Divflixx@gmail.com" style={{ color: '#FF3D6E', fontWeight: 600 }}>Divflixx@gmail.com</a> or call/WhatsApp <a href="tel:+919597696972" style={{ color: '#FF3D6E', fontWeight: 600 }}>+91 95976 96972</a> (Monday–Friday, 9 AM–10 PM).</p>
        <p>Data controller: Kadhal Cafe (Sole Proprietor: Divakar Venky), Arani, Tamil Nadu 632512, India.</p>
      </Section>
    </PolicyPage>
  );
}
