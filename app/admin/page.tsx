'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { zipSync } from 'fflate';
import { CollectionsTab, HomepageTab, SettingsTab, type CollectionRow } from './cms-tabs';
import { BundlesTab } from './bundles-tab';

/* ───────── types + helpers ───────── */
type Status = 'pending_payment' | 'paid' | 'printing' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
type Addr = { a: string; c: string; z: string; s: string };
type OrderRow = {
  id: string; status: Status; customer_name: string; email: string; phone: string; address: Addr; total: number;
  created_at: string; paid_at: string | null; oversold: boolean; note: string | null; tracking_url: string | null;
};
type OrderFull = OrderRow & { subtotal: number; discount: number; shipping: number; rzp_order_id: string | null; rzp_payment_id: string | null; refund_status: 'due' | 'refunded' | null };
type Item = { id: number; position: number; kind: 'catalogue' | 'custom'; sku: string | null; label: string; size: string | null; qty: number; unit_price: number; line_total: number };
type Photo = { id: number; item_id: number; slot: number; path: string; url: string | null };
type EmailLog = { id: number; event_type: 'order_confirmed' | 'order_shipped' | 'order_cancelled' | 'order_refunded'; status: string; attempts: number; provider_id: string | null; last_error: string | null; sent_at: string | null; updated_at: string };
type Product = { sku: string; art: number; name: string; collection: string; kind: string; description?: string | null; default_size?: string | null; image_url?: string | null; price_up: number; stock: number; active: boolean };
type Summary = {
  byStatus: Record<Status, number>; revenue30: number; orders30: number; days: { day: string; revenue: number; orders: number }[];
  lowStock: { sku: string; name: string; stock: number }[];
  attention: { id: string; customer_name: string; status: Status; total: number; note: string | null; oversold: boolean }[];
};

const LABEL: Record<Status, string> = { pending_payment: 'Unpaid', paid: 'Paid', printing: 'Printing', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const FLOW: Status[] = ['paid', 'printing', 'packed', 'shipped', 'delivered'];
const NEXT: Partial<Record<Status, Status>> = { paid: 'printing', printing: 'packed', packed: 'shipped', shipped: 'delivered' };
const CAN_CANCEL: Status[] = ['pending_payment', 'paid', 'printing', 'packed'];
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';

class AuthLost extends Error {}
let onAuthLost: () => void = () => {};

async function api<T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.endsWith('/login')) { onAuthLost(); throw new AuthLost(); }
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Something went wrong.');
  return data as T;
}

const Pill = ({ s }: { s: Status }) => <span className={`pill ${s}`}>{LABEL[s]}</span>;

/* ───────── root ───────── */
export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<'overview' | 'orders' | 'products' | 'bundles' | 'collections' | 'homepage' | 'settings' | 'housekeeping'>('overview');
  const [view, setView] = useState('todo');
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [tick, setTick] = useState(0); // bump to refresh lists after a change

  onAuthLost = () => setAuthed(false);
  const say = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(''), 3200); }, []);

  useEffect(() => { api('/api/admin/session').then(() => setAuthed(true)).catch(() => setAuthed(false)); }, []);

  if (authed === null) return <div className="login"><p className="mut">Loading…</p></div>;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const go = (v: string) => { setView(v); setTab('orders'); };
  return (
    <>
      <header className="top"><div className="top-in">
        <div className="logo">Kadhal Cafe<i /><small>Admin</small></div>
        <nav className="tabs" aria-label="Sections">
          {(['overview', 'orders', 'products', 'bundles', 'collections', 'homepage', 'settings', 'housekeeping'] as const).map((t) => (
            <button key={t} className="tab" aria-current={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </nav>
        <button className="btn sm" onClick={async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); setAuthed(false); }}>Sign out</button>
      </div></header>
      <main className="wrap">
        {tab === 'overview' && <Overview go={go} open={(id) => { setOpenId(id); }} tick={tick} />}
        {tab === 'orders' && <Orders view={view} setView={setView} open={setOpenId} tick={tick} />}
        {tab === 'products' && <Products say={say} />}
        {tab === 'bundles' && <BundlesTab say={say} api={api} onAuthLost={onAuthLost} />}
        {tab === 'collections' && <CollectionsTab say={say} api={api} onAuthLost={onAuthLost} />}
        {tab === 'homepage' && <HomepageTab say={say} api={api} onAuthLost={onAuthLost} />}
        {tab === 'settings' && <SettingsTab say={say} api={api} />}
        {tab === 'housekeeping' && <Housekeeping say={say} refresh={() => setTick((t) => t + 1)} />}
      </main>
      {openId && <OrderDrawer id={openId} close={() => setOpenId(null)} say={say} changed={() => setTick((t) => t + 1)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

/* ───────── login ───────── */
function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="kc login">
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try { await api('/api/admin/login', { method: 'POST', body: { password: pw } }); onDone(); }
        catch (x) { setErr(x instanceof Error ? x.message : 'Could not sign in.'); }
        setBusy(false);
      }}>
        <h1>Kadhal Cafe<span style={{ color: 'var(--a)' }}>.</span></h1>
        <p className="mut">Store admin. Sign in to see orders and photos.</p>
        <div><label className="lbl" htmlFor="pw">Password</label>
          <input id="pw" className="in" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn pri" disabled={busy || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}

/* ───────── overview ───────── */
function Overview({ go, open, tick }: { go: (v: string) => void; open: (id: string) => void; tick: number }) {
  const [s, setS] = useState<Summary | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<Summary>('/api/admin/summary').then(setS).catch((e) => !(e instanceof AuthLost) && setErr(e.message)); }, [tick]);
  if (err) return <p className="err">{err}</p>;
  if (!s) return <p className="mut">Loading…</p>;
  const todo = s.byStatus.paid + s.byStatus.printing + s.byStatus.packed;
  const max = Math.max(1, ...s.days.map((d) => d.revenue));
  const needs = s.attention.length;
  return (
    <>
      <div className="stats">
        <button className="stat" onClick={() => go('todo')}><b>{todo}</b><span>To print, pack or ship</span></button>
        <button className="stat" onClick={() => go('attention')} style={needs ? { borderColor: 'var(--a)' } : undefined}><b>{needs}</b><span>Need attention</span></button>
        <div className="stat"><b className="num">{inr(s.revenue30)}</b><span>Revenue, last 30 days</span></div>
        <div className="stat"><b>{s.orders30}</b><span>Paid orders, 30 days</span></div>
        <div className="stat"><b className="num">{s.orders30 ? inr(s.revenue30 / s.orders30) : '—'}</b><span>Average order</span></div>
      </div>
      <div className="grid2">
        <div className="card">
          <p className="h">Revenue, last 14 days</p>
          <div className="bars" role="img" aria-label="Daily revenue for the last 14 days">
            {s.days.map((d) => (
              <div key={d.day} title={`${d.day}: ${inr(d.revenue)} · ${d.orders} orders`}>
                <i style={{ height: `${(d.revenue / max) * 100}%`, opacity: d.revenue ? 1 : .25 }} />
                <small>{d.day.slice(8)}</small>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <p className="h">Low stock (3 or fewer)</p>
          {s.lowStock.length === 0 ? <p className="mut">Everything is stocked.</p> : s.lowStock.map((p) => (
            <div key={p.sku} className="row" style={{ justifyContent: 'space-between', padding: '.25rem 0' }}>
              <span>{p.name} <span className="mut">{p.sku}</span></span>
              <span className={`pill ${p.stock === 0 ? 'warn' : ''}`}>{p.stock === 0 ? 'Sold out' : `${p.stock} left`}</span>
            </div>
          ))}
        </div>
      </div>
      {needs > 0 && (
        <div className="card" style={{ marginTop: '.8rem' }}>
          <p className="h">Needs a human</p>
          {s.attention.map((o) => (
            <button key={o.id} className="li" style={{ gridTemplateColumns: '7.5rem 1fr auto', padding: '.6rem 0' }} onClick={() => open(o.id)}>
              <span className="id">{o.id}</span>
              <span className="nm">{o.customer_name}<small>{o.oversold ? 'Paid after stock ran out. Refund or reprint.' : o.note}</small></span>
              <Pill s={o.status} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/* ───────── orders list ───────── */
const VIEWS: [string, string][] = [['todo', 'To do'], ['attention', 'Needs attention'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['unpaid', 'Unpaid'], ['cancelled', 'Cancelled'], ['all', 'All']];

function Orders({ view, setView, open, tick }: { view: string; setView: (v: string) => void; open: (id: string) => void; tick: number }) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ orders: OrderRow[]; total: number; pageSize: number } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(0); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(0); }, [view]);
  useEffect(() => {
    let live = true;
    setErr('');
    api<{ orders: OrderRow[]; total: number; pageSize: number }>(`/api/admin/orders?view=${view}&page=${page}&q=${encodeURIComponent(dq)}`)
      .then((d) => live && setData(d)).catch((e) => live && !(e instanceof AuthLost) && setErr(e.message));
    return () => { live = false; };
  }, [view, page, dq, tick]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <>
      <div className="chips" role="group" aria-label="Order views">
        {VIEWS.map(([k, l]) => <button key={k} className="chip" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
        <a className="chip" href="/api/admin/export" download>Export CSV</a>
      </div>
      <input className="in" style={{ marginBottom: '.9rem' }} type="search" placeholder="Search order id, name, email or phone" aria-label="Search orders" value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <p className="err">{err}</p>}
      <div className="list">
        {!data ? <p className="empty">Loading…</p> : data.orders.length === 0 ? <p className="empty">No orders here.</p> : data.orders.map((o) => (
          <button key={o.id} className="li" onClick={() => open(o.id)}>
            <span className="id">{o.id}</span>
            <span className="nm">{o.customer_name}<small>{o.address.c}, {o.address.s} · {when(o.paid_at ?? o.created_at)}</small></span>
            <span className="tot num">{inr(o.total)}</span>
            <span className="st">{o.oversold && <span className="pill warn" style={{ marginRight: 4 }}>Oversold</span>}<Pill s={o.status} /></span>
          </button>
        ))}
      </div>
      {data && data.total > data.pageSize && (
        <div className="pager">
          <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="mut">Page {page + 1} of {pages} · {data.total} orders</span>
          <button className="btn sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}

/* ───────── order drawer ───────── */
function OrderDrawer({ id, close, say, changed }: { id: string; close: () => void; say: (m: string) => void; changed: () => void }) {
  const [d, setD] = useState<{ events: { status: Status; at: string }[]; emails?: EmailLog[]; order: OrderFull; items: Item[]; photos: Photo[] } | null>(null);
  const [err, setErr] = useState('');
  const [tracking, setTracking] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [zip, setZip] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [restock, setRestock] = useState(true);

  const load = useCallback(() => {
    api<{ events: { status: Status; at: string }[]; emails?: EmailLog[]; order: OrderFull; items: Item[]; photos: Photo[] }>(`/api/admin/orders/${id}`)
      .then((r) => { setD(r); setTracking(r.order.tracking_url ?? ''); setNote(r.order.note ?? ''); })
      .catch((e) => !(e instanceof AuthLost) && setErr(e.message));
  }, [id]);
  useEffect(() => { setD(null); setErr(''); setCancelling(false); load(); }, [load]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [close]);

  async function patch(body: Record<string, unknown>, ok: string) {
    setBusy(true);
    try { await api(`/api/admin/orders/${id}`, { method: 'PATCH', body }); say(ok); load(); changed(); }
    catch (e) { if (!(e instanceof AuthLost)) say(e instanceof Error ? e.message : 'Failed.'); }
    setBusy(false);
  }

  async function recheck() {
    setBusy(true);
    try {
      const r = await api<{ result: string }>(`/api/admin/orders/${id}`, { method: 'PATCH', body: { action: 'recheck' } });
      say(r.result === 'paid' ? 'Payment found. Order marked paid.' : r.result === 'no_payment' ? 'Razorpay shows no captured payment.' : `Result: ${r.result}`);
      load(); changed();
    } catch (e) { if (!(e instanceof AuthLost)) say(e instanceof Error ? e.message : 'Failed.'); }
    setBusy(false);
  }

  async function downloadZip(only?: Item) {
    if (!d) return;
    const list = d.photos.filter((p) => p.url && (!only || p.item_id === only.id));
    const files: Record<string, Uint8Array> = {};
    try {
      for (let i = 0; i < list.length; i += 4) {
        setZip(`Fetching photos ${Math.min(i + 4, list.length)} of ${list.length}…`);
        await Promise.all(list.slice(i, i + 4).map(async (p) => {
          const res = await fetch(p.url as string);
          if (!res.ok) throw new Error('photo fetch failed');
          const item = d.items.find((x) => x.id === p.item_id);
          const ext = p.path.split('.').pop() ?? 'jpg';
          const folder = `${d.order.id}/${String((item?.position ?? 0) + 1).padStart(2, '0')}-${slug(item?.label ?? 'item')}`;
          files[`${folder}/photo-${String(p.slot + 1).padStart(2, '0')}.${ext}`] = new Uint8Array(await res.arrayBuffer());
        }));
      }
      setZip('Zipping…');
      const blob = new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `${d.order.id}${only ? '-' + slug(only.label) : ''}-photos.zip`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch { say('Could not fetch the photos. Open them one by one instead.'); }
    setZip('');
  }

  const o = d?.order;
  const paid = !!o?.paid_at && o.status !== 'cancelled' && o.status !== 'pending_payment';
  const next = o ? NEXT[o.status] : undefined;
  const addr = o ? `${o.customer_name}\n${o.address.a}\n${o.address.c}, ${o.address.s} ${o.address.z}\nPhone: ${o.phone}` : '';
  const dirty = !!o && ((tracking.trim() !== (o.tracking_url ?? '')) || (note.trim() !== (o.note ?? '')));

  return (
    <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`Order ${id}`}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: '.6rem' }}>
          <button className="btn sm" onClick={close}>Close</button>
          {o && <button className="btn sm" onClick={() => window.print()}>Print label</button>}
        </div>
        {err && <p className="err">{err}</p>}
        {!d && !err && <p className="mut">Loading…</p>}
        {d && o && (
          <>
            <div className="label"><small>Ship to</small><p>{addr}</p><p className="from">From: Kadhal Cafe · Order {o.id}</p></div>

            <h2>{o.id}</h2>
            <div className="row" style={{ margin: '.4rem 0 1rem' }}>
              <Pill s={o.status} />{o.oversold && <span className="pill warn">Oversold</span>}
              <span className="mut">Ordered {when(o.created_at)}{o.paid_at ? ` · Paid ${when(o.paid_at)}` : ''}</span>
            </div>

            {o.refund_status === 'due' && (
              <div className="card" style={{ borderColor: 'var(--a)', marginBottom: '1rem' }}>
                <p><b>Refund due.</b> Refund in the Razorpay dashboard, then mark it here.</p>
                <button className="btn sm" style={{ marginTop: '.6rem' }} disabled={busy} onClick={() => patch({ action: 'refunded' }, 'Marked as refunded.')}>Mark as refunded</button>
              </div>
            )}
            {o.refund_status === 'refunded' && <p className="mut">Refunded.</p>}
            <p className="mut" style={{ marginBottom: '.8rem' }}>{d.events.map((e) => `${LABEL[e.status]} ${when(e.at)}`).join(' → ')}</p>

            {o.oversold && (
              <div className="card" style={{ borderColor: 'var(--a)', marginBottom: '1rem' }}>
                <p><b>Paid after stock ran out.</b> Refund this customer in Razorpay, or reprint and ship late.</p>
                <button className="btn sm" style={{ marginTop: '.6rem' }} disabled={busy} onClick={() => patch({ clear_oversold: true }, 'Marked as handled.')}>Mark as handled</button>
              </div>
            )}

            {paid && (
              <div className="row" style={{ marginBottom: '.6rem' }}>
                {next && <button className="btn pri" disabled={busy} onClick={() => patch({ status: next }, `Marked ${LABEL[next].toLowerCase()}.`)}>Mark as {LABEL[next].toLowerCase()}</button>}
                <select style={{ width: 'auto' }} aria-label="Set status" value={o.status} disabled={busy} onChange={(e) => patch({ status: e.target.value }, 'Status updated.')}>
                  {FLOW.slice(Math.max(0, FLOW.indexOf(o.status))).map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
                </select>
              </div>
            )}
            {o.status === 'pending_payment' && (
              <div className="sec" style={{ borderTop: 0, paddingTop: 0 }}>
                <p className="mut" style={{ marginBottom: '.5rem' }}>Not paid yet. If the customer says they paid, ask Razorpay directly.</p>
                <button className="btn sm" disabled={busy} onClick={recheck}>Check payment with Razorpay</button>
              </div>
            )}

            <section className="sec">
              <p className="h">Customer</p>
              <dl className="kv">
                <dt>Name</dt><dd>{o.customer_name}</dd>
                <dt>Phone</dt><dd><a href={`tel:+91${o.phone}`}>{o.phone}</a> · <a href={`https://wa.me/91${o.phone}`} target="_blank" rel="noreferrer">WhatsApp</a></dd>
                <dt>Email</dt><dd><a href={`mailto:${o.email}`}>{o.email}</a></dd>
                <dt>Address</dt><dd style={{ whiteSpace: 'pre-line' }}>{`${o.address.a}\n${o.address.c}, ${o.address.s} ${o.address.z}`}</dd>
              </dl>
              <button className="btn sm" style={{ marginTop: '.6rem' }} onClick={() => navigator.clipboard.writeText(addr).then(() => say('Address copied.'))}>Copy address</button>
            </section>

            <section className="sec">
              <p className="h">Items</p>
              {d.items.map((it) => {
                const ph = d.photos.filter((p) => p.item_id === it.id);
                return (
                  <div key={it.id} style={{ padding: '.5rem 0', borderTop: '1px solid var(--line)' }}>
                    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span className="grow">{it.label}{it.qty > 1 ? ` × ${it.qty}` : ''}{it.sku && <span className="mut"> · {it.sku}</span>}</span>
                      <span className="num">{inr(it.line_total)}</span>
                    </div>
                    {ph.length > 0 && (
                      <>
                        <div className="photos">
                          {ph.map((p) => p.url
                            ? <a key={p.id} href={p.url} target="_blank" rel="noreferrer" aria-label={`Photo ${p.slot + 1}`}><img src={p.url} alt="" loading="lazy" /><span>{p.slot + 1}</span></a>
                            : <a key={p.id} aria-label="Photo missing"><span>missing</span></a>)}
                        </div>
                        <button className="btn sm" disabled={!!zip} onClick={() => downloadZip(it)}>Download {ph.length} photos (zip)</button>
                      </>
                    )}
                  </div>
                );
              })}
              {d.photos.length > 0 && d.items.filter((i) => i.kind === 'custom').length > 1 && (
                <button className="btn sm" style={{ marginTop: '.6rem' }} disabled={!!zip} onClick={() => downloadZip()}>Download all photos (zip)</button>
              )}
              {zip && <p className="mut" style={{ marginTop: '.5rem' }}>{zip}</p>}
              <dl className="kv" style={{ marginTop: '.9rem' }}>
                <dt>Subtotal</dt><dd className="num">{inr(o.subtotal)}</dd>
                {o.discount > 0 && <><dt>Discount</dt><dd className="num">−{inr(o.discount)}</dd></>}
                <dt>Shipping</dt><dd className="num">{inr(o.shipping)}</dd>
                <dt><b>Total</b></dt><dd className="num"><b>{inr(o.total)}</b></dd>
                {o.rzp_payment_id && <><dt>Payment</dt><dd><a href={`https://dashboard.razorpay.com/app/payments/${o.rzp_payment_id}`} target="_blank" rel="noreferrer">{o.rzp_payment_id} ↗</a></dd></>}
              </dl>
            </section>

            <section className="sec">
              <p className="h">Email notifications</p>
              {(!d.emails || d.emails.length === 0) ? (
                <p className="mut">No emails queued yet.</p>
              ) : (
                <div style={{ display: 'grid', gap: '.45rem' }}>
                  {d.emails.map((em) => (
                    <div key={em.id} className="row" style={{ justifyContent: 'space-between', fontSize: '.85rem', borderBottom: '1px solid var(--line)', paddingBottom: '.35rem' }}>
                      <div>
                        <b>{em.event_type.replace('order_', '')}</b> · <span className={`pill ${em.status === 'sent' ? 'shipped' : em.status.includes('fail') ? 'warn' : ''}`}>{em.status}</span>
                        <div className="mut">Attempts: {em.attempts} · {when(em.sent_at ?? em.updated_at)}{em.last_error ? ` · ${em.last_error}` : ''}</div>
                      </div>
                      {em.status !== 'sent' && em.status !== 'permanent_fail' && (
                        <button className="btn sm" disabled={busy} onClick={() => patch({ action: 'retry_email', emailEvent: em.event_type }, 'Email retry attempted.')}>Retry</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="sec">
              <p className="h">Shipping and notes</p>
              <label className="lbl" htmlFor="trk">Tracking link</label>
              <input id="trk" className="in" inputMode="url" placeholder="https://…" value={tracking} onChange={(e) => setTracking(e.target.value)} />
              <label className="lbl" htmlFor="nt" style={{ marginTop: '.8rem' }}>Internal note</label>
              <textarea id="nt" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
              <button className="btn" style={{ marginTop: '.7rem' }} disabled={busy || !dirty}
                onClick={() => patch({ tracking_url: tracking.trim(), note: note.trim() }, 'Saved.')}>Save</button>
            </section>

            {CAN_CANCEL.includes(o.status) && (
              <section className="sec">
                {!cancelling ? <button className="btn dng sm" onClick={() => setCancelling(true)}>Cancel this order…</button> : (
                  <div className="card">
                    <p><b>Cancel {o.id}?</b> This cannot be undone.{paid && ' Refund the customer from the Razorpay dashboard; cancelling here does not move money.'}</p>
                    {o.paid_at && (
                      <label className="row" style={{ margin: '.7rem 0' }}>
                        <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Put the posters back in stock
                        
                      </label>
                    )}
                    <div className="row" style={{ marginTop: '.6rem' }}>
                      <button className="btn dng" disabled={busy} onClick={async () => { await patch({ action: 'cancel', restock: !!o.paid_at && restock }, 'Order cancelled.'); setCancelling(false); }}>Yes, cancel order</button>
                      <button className="btn" onClick={() => setCancelling(false)}>Keep it</button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

/* ───────── products ───────── */
const COLS = ['tamil', 'indian', 'world', 'romance', 'typographical'];
const SIZES = ['A5', 'A4', 'A3'];
const blank: Product = { sku: '', art: 0, name: '', collection: 'tamil', kind: 'Print', description: '', default_size: 'A4', image_url: null, price_up: 0, stock: 0, active: false };

function Products({ say }: { say: (m: string) => void }) {
  const [rows, setRows] = useState<Product[] | null>(null);
  const [cols, setCols] = useState<string[]>(COLS);
  const [edit, setEdit] = useState<{ p: Product; isNew: boolean } | null>(null);
  const [bulk, setBulk] = useState(false);
  const load = useCallback(() => {
    api<{ products: Product[] }>('/api/admin/products').then((r) => setRows(r.products)).catch((e) => !(e instanceof AuthLost) && say(e.message));
    api<{ collections: CollectionRow[] }>('/api/admin/collections').then((r) => { if (r.collections?.length) setCols(r.collections.map((c) => c.slug)); }).catch(() => {});
  }, [say]);
  useEffect(load, [load]);

  async function save(sku: string, body: Record<string, unknown>, ok = 'Saved.') {
    try { await api(`/api/admin/products/${encodeURIComponent(sku)}`, { method: 'PATCH', body }); say(ok); load(); }
    catch (e) { if (!(e instanceof AuthLost)) say(e instanceof Error ? e.message : 'Failed.'); load(); }
  }

  async function remove(p: Product) {
    if (!window.confirm(`Delete ${p.name} (${p.sku})?`)) return;
    try { await api(`/api/admin/products/${encodeURIComponent(p.sku)}`, { method: 'DELETE' }); say('Product deleted.'); load(); }
    catch (e) { if (!(e instanceof AuthLost)) say(e instanceof Error ? e.message : 'Failed.'); }
  }

  if (!rows) return <p className="mut">Loading…</p>;
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '.9rem' }}>
        <p className="mut grow">Stock changes go live on the site within about a minute. Base prices live in Settings.</p>
        <div className="row">
          <a className="btn sm" href="/api/admin/products/bulk" download>Export CSV</a>
          <button className="btn sm" onClick={() => setBulk(true)}>Bulk import</button>
          <button className="btn pri" onClick={() => setEdit({ p: { ...blank, collection: cols[0] ?? 'tamil', art: rows.length ? Math.max(...rows.map((r) => r.art)) + 1 : 0 }, isNew: true })}>Add product</button>
        </div>
      </div>
      <div className="scroll"><table className="tbl">
        <thead><tr><th>SKU</th><th>Name</th><th>Collection</th><th>Extra ₹</th><th>Stock</th><th>Live</th><th /></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.sku} style={{ opacity: p.active ? 1 : .5 }}>
              <td className="num">{p.sku}</td>
              <td>
                <div className="row" style={{ gap: '.6rem' }}>
                  {p.image_url && <img src={p.image_url} alt="" style={{ width: 32, height: 42, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--line)' }} />}
                  <div>{p.name}<div className="mut" style={{ fontSize: '.8rem' }}>{p.kind} · {p.default_size ?? 'A4'} · art {p.art}</div></div>
                </div>
              </td>
              <td>{p.collection}</td>
              <td className="num">+{p.price_up}</td>
              <td style={{ width: 96 }}><StockInput value={p.stock} onCommit={(n) => save(p.sku, { stock: n }, `${p.name}: stock set to ${n}.`)} /></td>
              <td><button className="sw" role="switch" aria-checked={p.active} aria-label={`${p.name} visible on site`} onClick={() => save(p.sku, { active: !p.active }, p.active ? 'Hidden from the site.' : 'Now on the site.')} /></td>
              <td>
                <div className="row">
                  <button className="btn sm" onClick={() => setEdit({ p, isNew: false })}>Edit</button>
                  <button className="btn sm" onClick={() => setEdit({ p: { ...p, sku: `${p.sku}-COPY`, active: false }, isNew: true })}>Duplicate</button>
                  <button className="btn sm dng" onClick={() => remove(p)}>Delete</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {edit && <ProductModal init={edit.p} isNew={edit.isNew} cols={cols} close={() => setEdit(null)} done={(m) => { setEdit(null); say(m); load(); }} />}
      {bulk && <BulkModal close={() => setBulk(false)} done={(m) => { setBulk(false); say(m); load(); }} />}
    </>
  );
}

function BulkModal({ close, done }: { close: () => void; done: (m: string) => void }) {
  const [json, setJson] = useState('[\n  {\n    "sku": "KC-201",\n    "name": "Poster Title",\n    "collection": "tamil",\n    "kind": "Print",\n    "default_size": "A4",\n    "price_up": 0,\n    "stock": 10\n  }\n]');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const items = JSON.parse(json);
      const r = await api<{ imported: number }>('/api/admin/products/bulk', { method: 'POST', body: { items } });
      done(`Imported ${r.imported} products (inactive by default).`);
    } catch (x) { setErr(x instanceof Error ? x.message : 'Invalid JSON.'); setBusy(false); }
  }

  return (
    <div className="veil modal-veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="modal" onSubmit={submit} style={{ display: 'grid', gap: '.8rem' }}>
        <h2 style={{ fontSize: '1.3rem' }}>Bulk import products (JSON)</h2>
        <p className="mut" style={{ fontSize: '.85rem' }}>Upserts up to 100 products by SKU. All imported products start inactive.</p>
        <textarea style={{ minHeight: 200, fontFamily: 'monospace', fontSize: '.82rem' }} value={json} onChange={(e) => setJson(e.target.value)} />
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn pri" disabled={busy}>{busy ? 'Importing…' : 'Import'}</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form>
    </div>
  );
}

function StockInput({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => { const n = Number(v); if (Number.isInteger(n) && n >= 0 && n !== value) onCommit(n); else setV(String(value)); };
  return <input className="in num" inputMode="numeric" aria-label="Stock" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

function ProductModal({ init, isNew, cols, close, done }: { init: Product; isNew: boolean; cols: string[]; close: () => void; done: (m: string) => void }) {
  const [p, setP] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [upBusy, setUpBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setP((x) => ({ ...x, [k]: v }));

  async function uploadArt(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setUpBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', f);
      const res = await fetch('/api/admin/products/upload', { method: 'POST', body: fd });
      const d = await res.json().catch(() => ({}));
      if (res.status === 401) { onAuthLost(); return; }
      if (!res.ok) throw new Error(d.error ?? 'Upload failed.');
      set('image_url', d.url);
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Upload failed.');
    }
    setUpBusy(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = {
        art: p.art,
        name: p.name,
        collection: p.collection,
        kind: p.kind,
        description: p.description?.trim() || null,
        default_size: p.default_size || null,
        image_url: p.image_url || null,
        price_up: p.price_up,
      };
      if (isNew) await api('/api/admin/products', { method: 'POST', body: { ...body, sku: p.sku, stock: p.stock, active: false } });
      else await api(`/api/admin/products/${encodeURIComponent(p.sku)}`, { method: 'PATCH', body });
      done(isNew ? 'Product added (inactive by default).' : 'Saved.');
    } catch (x) { if (!(x instanceof AuthLost)) setErr(x instanceof Error ? x.message : 'Failed.'); setBusy(false); }
  }
  return (
    <div className="veil modal-veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="modal" onSubmit={submit} style={{ display: 'grid', gap: '.8rem' }}>
        <h2 style={{ fontSize: '1.3rem' }}>{isNew ? 'Add product' : `Edit ${init.sku}`}</h2>
        <div className="row" style={{ gap: '.9rem', alignItems: 'center' }}>
          {p.image_url
            ? <img src={p.image_url} alt="Poster preview" style={{ width: 64, height: 85, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
            : <div style={{ width: 64, height: 85, borderRadius: 6, border: '1px dashed var(--line)', display: 'grid', placeItems: 'center', fontSize: '.75rem', color: 'var(--mut)' }}>No art</div>}
          <div className="grow">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={uploadArt} />
            <div className="row">
              <button type="button" className="btn sm" disabled={upBusy} onClick={() => fileRef.current?.click()}>{upBusy ? 'Uploading…' : p.image_url ? 'Replace artwork' : 'Upload artwork'}</button>
              {p.image_url && <button type="button" className="btn sm dng" disabled={upBusy} onClick={() => set('image_url', null)}>Remove</button>}
            </div>
            <p className="mut" style={{ fontSize: '.78rem', marginTop: '.3rem' }}>JPG, PNG or WebP under 10 MB. Stored in public <code>product-art</code>.</p>
          </div>
        </div>
        {isNew && <div><label className="lbl" htmlFor="f-sku">SKU</label><input id="f-sku" className="in" required placeholder="KC-109" value={p.sku} onChange={(e) => set('sku', e.target.value)} /></div>}
        <div><label className="lbl" htmlFor="f-name">Name</label><input id="f-name" className="in" required maxLength={80} value={p.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div><label className="lbl" htmlFor="f-desc">Description (optional)</label><textarea id="f-desc" style={{ minHeight: 60 }} maxLength={400} placeholder="Film year, print notes…" value={p.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="row">
          <div className="grow"><label className="lbl" htmlFor="f-col">Collection</label><select id="f-col" value={p.collection} onChange={(e) => set('collection', e.target.value)}>{cols.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="grow"><label className="lbl" htmlFor="f-kind">Kind</label><input id="f-kind" className="in" value={p.kind} onChange={(e) => set('kind', e.target.value)} /></div>
          <div className="grow"><label className="lbl" htmlFor="f-dsz">Default size</label><select id="f-dsz" value={p.default_size ?? 'A4'} onChange={(e) => set('default_size', e.target.value)}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></div>
        </div>
        <div className="row">
          <div className="grow"><label className="lbl" htmlFor="f-up">Extra price ₹</label><input id="f-up" className="in" inputMode="numeric" value={p.price_up} onChange={(e) => set('price_up', Number(e.target.value.replace(/\D/g, '')))} /></div>
          <div className="grow"><label className="lbl" htmlFor="f-art">Artwork no.</label><input id="f-art" className="in" inputMode="numeric" value={p.art} onChange={(e) => set('art', Number(e.target.value.replace(/\D/g, '')))} /></div>
          {isNew && <div className="grow"><label className="lbl" htmlFor="f-st">Stock</label><input id="f-st" className="in" inputMode="numeric" value={p.stock} onChange={(e) => set('stock', Number(e.target.value.replace(/\D/g, '')))} /></div>}
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn pri" disabled={busy || upBusy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form>
    </div>
  );
}

/* ───────── housekeeping ───────── */
function Housekeeping({ say, refresh }: { say: (m: string) => void; refresh: () => void }) {
  const [scan, setScan] = useState<{ staleUnpaid: number; orphanPhotos: number } | null>(null);
  const [busy, setBusy] = useState('');
  const first = useRef(true);
  const run = useCallback(async () => {
    setBusy('scan');
    try { setScan(await api('/api/admin/housekeeping')); } catch (e) { if (!(e instanceof AuthLost)) say(e instanceof Error ? e.message : 'Scan failed.'); }
    setBusy('');
  }, [say]);
  useEffect(() => { if (first.current) { first.current = false; run(); } }, [run]);

  async function act(action: 'cancel_stale' | 'delete_orphans', ask: string) {
    if (!window.confirm(ask)) return;
    setBusy(action);
    try {
      const r = await api<Record<string, number>>('/api/admin/housekeeping', { method: 'POST', body: { action } });
      say(action === 'delete_orphans' ? `Deleted ${r.removed} photos.` : `Cancelled ${r.cancelled}, recovered ${r.recovered} paid, skipped ${r.skipped}.`);
      refresh(); await run();
    } catch (e) { if (!(e instanceof AuthLost)) say(e instanceof Error ? e.message : 'Failed.'); }
    setBusy('');
  }

  return (
    <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
      <div className="card">
        <p className="h">Unpaid orders older than 24 hours</p>
        <p style={{ fontSize: '2rem', fontWeight: 800 }}>{scan ? scan.staleUnpaid : '…'}</p>
        <p className="mut" style={{ margin: '.4rem 0 .9rem' }}>Each one is checked with Razorpay first. If money actually arrived, the order is marked paid instead of cancelled. Up to 50 per run.</p>
        <button className="btn" disabled={!!busy || !scan?.staleUnpaid} onClick={() => act('cancel_stale', 'Check these with Razorpay and cancel the ones that are really unpaid?')}>{busy === 'cancel_stale' ? 'Working…' : 'Clean up'}</button>
      </div>
      <div className="card">
        <p className="h">Abandoned photo uploads (7+ days, no order)</p>
        <p style={{ fontSize: '2rem', fontWeight: 800 }}>{scan ? scan.orphanPhotos : '…'}</p>
        <p className="mut" style={{ margin: '.4rem 0 .9rem' }}>Photos from carts that never became orders. Photos attached to any order are never touched. Up to 1,000 files per run.</p>
        <button className="btn" disabled={!!busy || !scan?.orphanPhotos} onClick={() => act('delete_orphans', 'Permanently delete these unused photos?')}>{busy === 'delete_orphans' ? 'Deleting…' : 'Delete them'}</button>
      </div>
      <div style={{ gridColumn: '1/-1' }}><button className="btn sm" disabled={!!busy} onClick={run}>{busy === 'scan' ? 'Scanning…' : 'Scan again'}</button></div>
    </div>
  );
}
