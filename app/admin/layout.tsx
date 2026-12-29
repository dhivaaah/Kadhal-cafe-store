import './admin.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = { title: 'Kadhal Cafe · Admin', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0C0A0D' };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="kc">{children}</div>;
}
