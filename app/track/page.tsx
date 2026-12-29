'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const STEPS = ['pending_payment', 'paid', 'printing', 'packed', 'shipped', 'delivered'] as const;
const LABELS: Record<string, string> = {
  pending_payment: 'Awaiting payment',
  paid: 'Payment verified',
  printing: 'Printing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

function TrackInner() {
  const sp = useSearchParams();
  const id = sp.get('id') ?? '';
  const t = sp.get('t') ?? '';
  const [data, setData] = useState<{ status: string; total: number; tracking: string | null } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!id || !t) { setErr('Missing tracking link parameters.'); return; }
    fetch(`/api/orders/${encodeURIComponent(id)}?t=${encodeURIComponent(t)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Order not found.');
        setData(d);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Order not found.'));
  }, [id, t]);

  const idx = data ? STEPS.indexOf(data.status as (typeof STEPS)[number]) : -1;

  return (
    <main style={{ minHeight: '100vh', background: '#F8F7F3', color: '#171717', padding: '2rem 1rem', fontFamily: '-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', background: '#FFFFFF', border: '1px solid #E5E2DA', borderRadius: 20, padding: '1.8rem' }}>
        <a href="/" style={{ display: 'inline-block', marginBottom: '1rem' }}>
          <img src="/logo.png" alt="Kadhal Cafe" width={110} height={89} style={{ height: 42, width: 'auto' }} />
        </a>
        <h1 style={{ fontSize: '1.6rem', letterSpacing: '-0.04em', margin: '0 0 .4rem' }}>Order Tracking</h1>
        {id && <p style={{ color: '#686868', margin: '0 0 1.2rem' }}>Order <b>{id}</b></p>}
        {err && <p style={{ color: '#C4163F', fontWeight: 600 }}>{err}</p>}
        {!err && !data && <p style={{ color: '#686868' }}>Loading order status…</p>}
        {data && (
          <>
            <p style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem' }}>
              Status: {LABELS[data.status] ?? data.status} · ₹{Number(data.total).toLocaleString('en-IN')}
            </p>
            {data.status !== 'cancelled' && (
              <ol style={{ listStyle: 'none', padding: 0, margin: '0 0 1.2rem', display: 'grid', gap: '.5rem' }}>
                {STEPS.map((st, i) => (
                  <li key={st} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', color: i <= idx ? '#171717' : '#686868', fontWeight: i === idx ? 700 : 400 }}>
                    <span style={{ width: 12, height: 12, borderRadius: '50%', background: i < idx ? '#FFB020' : i === idx ? '#FF3D6E' : '#E5E2DA', display: 'inline-block' }} />
                    {LABELS[st]}
                  </li>
                ))}
              </ol>
            )}
            {data.tracking && (
              <a href={data.tracking} target="_blank" rel="noreferrer" style={{ display: 'inline-block', background: '#FF3D6E', color: '#FFFFFF', textDecoration: 'none', padding: '.7rem 1.3rem', borderRadius: 99, fontWeight: 700 }}>
                Open courier tracking ↗
              </a>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={<p style={{ padding: '2rem', fontFamily: 'sans-serif' }}>Loading…</p>}>
      <TrackInner />
    </Suspense>
  );
}
