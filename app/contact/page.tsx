import type { Metadata } from 'next';
import PolicyPage, { Section } from '@/app/_components/PolicyPage';

export const metadata: Metadata = {
  title: 'Contact Us · Kadhal Cafe',
  description: 'Customer support email, phone, WhatsApp, and business hours for Kadhal Cafe.',
};

export default function ContactPage() {
  return (
    <PolicyPage
      eyebrow="Customer Support"
      title="Contact Us"
      lead="Reach out for order inquiries, tracking help, damaged-item claims, or general questions about Kadhal Cafe."
    >
      <Section heading="Support channels">
        <p><strong>Email:</strong> <a href="mailto:Divflixx@gmail.com" style={{ color: '#FF3D6E', fontWeight: 600 }}>Divflixx@gmail.com</a></p>
        <p><strong>Phone / WhatsApp:</strong> <a href="tel:+919597696972" style={{ color: '#FF3D6E', fontWeight: 600 }}>+91 95976 96972</a> (<a href="https://wa.me/919597696972" target="_blank" rel="noopener noreferrer" style={{ color: '#171717', textDecoration: 'underline' }}>Chat on WhatsApp</a>)</p>
        <p><strong>Support hours:</strong> Monday–Friday, 9:00 AM–10:00 PM IST</p>
        <p><strong>Instagram:</strong> <a href="https://www.instagram.com/kadhal_cafe_/" target="_blank" rel="noopener noreferrer" style={{ color: '#171717', textDecoration: 'underline' }}>@kadhal_cafe_</a></p>
      </Section>

      <Section heading="Business details">
        <p><strong>Kadhal Cafe</strong></p>
        <p>Proprietor: Divakar Venky (Individual / Sole Proprietor)</p>
        <p>Location: Arani, Tamil Nadu 632512, India</p>
        <p>GST registration: Not currently registered.</p>
      </Section>

      <Section heading="Complaints & order issues">
        <p>Please include your <strong>Order ID</strong> (for example, <code>KC...</code>) and photos if reporting a damaged, defective, or incorrect print so we can review and assist you promptly.</p>
      </Section>
    </PolicyPage>
  );
}
