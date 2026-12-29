import Link from 'next/link';
import type { ReactNode } from 'react';

type Props = {
  eyebrow: string;
  title: string;
  lead: string;
  children: ReactNode;
};

const POLICY_LINKS = [
  { href: '/about', label: 'About Us' },
  { href: '/contact', label: 'Contact' },
  { href: '/shipping-policy', label: 'Shipping' },
  { href: '/cancellation-policy', label: 'Cancellation' },
  { href: '/refund-policy', label: 'Refunds' },
  { href: '/privacy-policy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
];

export default function PolicyPage({ eyebrow, title, lead, children }: Props) {
  return (
    <div style={{ minHeight: '100vh', background: '#F8F7F3', color: '#171717', fontFamily: '-apple-system,BlinkMacSystemFont,"SF Pro Display","Helvetica Neue",Helvetica,Arial,sans-serif', lineHeight: 1.65 }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '.9rem 1.2rem', background: 'rgba(248,247,243,.92)', backdropFilter: 'blur(16px)', borderBottom: '1px solid #E5E2DA' }}>
        <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '.6rem', textDecoration: 'none', color: '#171717', fontWeight: 700, fontSize: '.92rem' }}>
          <img src="/logo.png" alt="Kadhal Cafe" width={640} height={518} style={{ height: 38, width: 'auto', display: 'block' }} />
        </Link>
        <Link href="/#shop" style={{ border: '1px solid #E5E2DA', borderRadius: 99, padding: '.42rem 1rem', fontSize: '.9rem', fontWeight: 600, color: '#171717', textDecoration: 'none', background: '#FFFFFF' }}>
          Back to shop
        </Link>
      </header>

      <main style={{ maxWidth: 820, margin: '0 auto', padding: '3.2rem 1.25rem 4rem' }}>
        <p style={{ margin: '0 0 .5rem', fontSize: '.78rem', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: '#FF3D6E' }}>{eyebrow}</p>
        <h1 style={{ margin: '0 0 1rem', fontSize: 'clamp(2.2rem, 6vw, 3.6rem)', fontWeight: 800, letterSpacing: '-.05em', lineHeight: 1.02 }}>{title}</h1>
        <p style={{ margin: '0 0 2.2rem', fontSize: '1.08rem', color: '#4A4A4A', maxWidth: '60ch' }}>{lead}</p>

        <article style={{ background: '#FFFFFF', border: '1px solid #E5E2DA', borderRadius: 12, padding: 'clamp(1.4rem, 3vw, 2.2rem)', display: 'grid', gap: '1.5rem' }}>
          {children}
        </article>

        <nav aria-label="Store policies" style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginTop: '2rem' }}>
          {POLICY_LINKS.map((l) => (
            <Link key={l.href} href={l.href} style={{ border: '1px solid #E5E2DA', borderRadius: 99, padding: '.38rem .85rem', fontSize: '.85rem', fontWeight: 600, color: '#171717', background: '#FFFFFF', textDecoration: 'none' }}>
              {l.label}
            </Link>
          ))}
        </nav>
      </main>

      <footer style={{ borderTop: '1px solid #E5E2DA', background: '#F1EFE9', padding: '2rem 1.25rem', fontSize: '.88rem', color: '#5A5A5A' }}>
        <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '1rem', alignItems: 'center' }}>
          <div>
            <strong style={{ color: '#171717' }}>Kadhal Cafe</strong> · Sole Proprietor: Divakar Venky · Arani, Tamil Nadu 632512
          </div>
          <div>
            <a href="mailto:Divflixx@gmail.com" style={{ color: '#171717', textDecoration: 'none', fontWeight: 600 }}>Divflixx@gmail.com</a>
            {' · '}
            <a href="tel:+919597696972" style={{ color: '#171717', textDecoration: 'none', fontWeight: 600 }}>+91 95976 96972</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section style={{ borderTop: '1px solid #F1EFE9', paddingTop: '1.2rem' }}>
      <h2 style={{ margin: '0 0 .5rem', fontSize: '1.2rem', fontWeight: 700, letterSpacing: '-.02em', color: '#171717' }}>{heading}</h2>
      <div style={{ fontSize: '.97rem', color: '#333333', display: 'grid', gap: '.6rem' }}>{children}</div>
    </section>
  );
}
