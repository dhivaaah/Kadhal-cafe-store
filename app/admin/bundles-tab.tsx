'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type BundleRow = {
  sku: string;
  name: string;
  theme: string | null;
  description: string | null;
  cover_url: string | null;
  sizes: string[];
  price: number;
  active: boolean;
  sort_order: number;
  productSkus: string[];
};

type ProdOpt = { sku: string; name: string; active: boolean; image_url?: string | null };

const ALL_SIZES = ['A5', 'A4', 'A3'] as const;

export function BundlesTab({ say, api, onAuthLost }: {
  say: (m: string) => void;
  api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  onAuthLost: () => void;
}) {
  const [rows, setRows] = useState<BundleRow[] | null>(null);
  const [prods, setProds] = useState<ProdOpt[]>([]);
  const [edit, setEdit] = useState<{ b: BundleRow; isNew: boolean } | null>(null);

  const load = useCallback(() => {
    api<{ bundles: BundleRow[] }>('/api/admin/bundles')
      .then((r) => setRows(r.bundles ?? []))
      .catch((e) => e instanceof Error && say(e.message));
    api<{ products: ProdOpt[] }>('/api/admin/products')
      .then((r) => setProds(r.products ?? []))
      .catch(() => {});
  }, [api, say]);

  useEffect(load, [load]);

  async function toggleActive(b: BundleRow) {
    try {
      await api(`/api/admin/bundles/${encodeURIComponent(b.sku)}`, { method: 'PATCH', body: { active: !b.active } });
      say(b.active ? 'Bundle unpublished.' : 'Bundle published.');
      load();
    } catch (e) { if (e instanceof Error) say(e.message); }
  }

  async function remove(b: BundleRow) {
    if (!window.confirm(`Delete bundle "${b.name}" (${b.sku})? Historical orders are preserved.`)) return;
    try {
      await api(`/api/admin/bundles/${encodeURIComponent(b.sku)}`, { method: 'DELETE' });
      say('Bundle deleted.');
      load();
    } catch (e) { if (e instanceof Error) say(e.message); }
  }

  if (!rows) return <p className="mut">Loading…</p>;
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '.9rem' }}>
        <p className="mut grow">Curated fixed-price sets of 2–3 existing posters. No automatic discounts. Separate from Custom Build Yours (3/5/7 packs).</p>
        <button className="btn pri" onClick={() => setEdit({
          b: { sku: '', name: '', theme: '', description: '', cover_url: null, sizes: ['A5', 'A4', 'A3'], price: 299, active: false, sort_order: rows.length, productSkus: [] },
          isNew: true,
        })}>Add bundle</button>
      </div>
      {rows.length === 0 ? (
        <div className="card"><p className="mut">No curated bundles yet. Click <b>Add bundle</b> to create one.</p></div>
      ) : (
        <div className="scroll"><table className="tbl">
          <thead><tr><th>SKU</th><th>Bundle</th><th>Posters</th><th>Sizes</th><th>Price</th><th>Live</th><th /></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.sku} style={{ opacity: b.active ? 1 : .5 }}>
                <td className="num">{b.sku}</td>
                <td>
                  <div className="row" style={{ gap: '.6rem' }}>
                    {b.cover_url && <img src={b.cover_url} alt="" style={{ width: 32, height: 42, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--line)' }} />}
                    <div>{b.name}<div className="mut" style={{ fontSize: '.8rem' }}>{b.theme || 'Curated'}</div></div>
                  </div>
                </td>
                <td className="num">{b.productSkus.join(', ')}</td>
                <td>{b.sizes.join(', ')}</td>
                <td className="num">₹{b.price}</td>
                <td><button className="sw" role="switch" aria-checked={b.active} aria-label={`${b.name} live`} onClick={() => toggleActive(b)} /></td>
                <td>
                  <div className="row">
                    <button className="btn sm" onClick={() => setEdit({ b, isNew: false })}>Edit</button>
                    <button className="btn sm dng" onClick={() => remove(b)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {edit && <BundleModal init={edit.b} isNew={edit.isNew} prods={prods} close={() => setEdit(null)} done={(m) => { setEdit(null); say(m); load(); }} api={api} onAuthLost={onAuthLost} />}
    </>
  );
}

function BundleModal({ init, isNew, prods, close, done, api, onAuthLost }: {
  init: BundleRow; isNew: boolean; prods: ProdOpt[]; close: () => void; done: (m: string) => void;
  api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  onAuthLost: () => void;
}) {
  const [b, setB] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [upBusy, setUpBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function uploadCover(e: React.ChangeEvent<HTMLInputElement>) {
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
      setB((x) => ({ ...x, cover_url: d.url }));
    } catch (x) { setErr(x instanceof Error ? x.message : 'Upload failed.'); }
    setUpBusy(false);
  }

  function togglePoster(sku: string) {
    setB((x) => {
      if (x.productSkus.includes(sku)) return { ...x, productSkus: x.productSkus.filter((s) => s !== sku) };
      if (x.productSkus.length >= 3) return x;
      return { ...x, productSkus: [...x.productSkus, sku] };
    });
  }

  function toggleSize(sz: string) {
    setB((x) => {
      const has = x.sizes.includes(sz);
      const next = has ? x.sizes.filter((s) => s !== sz) : [...x.sizes, sz];
      return next.length ? { ...x, sizes: next } : x;
    });
  }

  function movePoster(idx: number, dir: -1 | 1) {
    setB((x) => {
      const next = [...x.productSkus];
      const t = idx + dir;
      if (t < 0 || t >= next.length) return x;
      [next[idx], next[t]] = [next[t], next[idx]];
      return { ...x, productSkus: next };
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    if (b.productSkus.length < 2 || b.productSkus.length > 3) {
      setErr('Select exactly 2 or 3 posters for this bundle.');
      setBusy(false);
      return;
    }
    try {
      const body = {
        name: b.name,
        theme: b.theme?.trim() || null,
        description: b.description?.trim() || null,
        cover_url: b.cover_url || null,
        sizes: b.sizes,
        price: b.price,
        sort_order: b.sort_order,
        productSkus: b.productSkus,
      };
      if (isNew) await api('/api/admin/bundles', { method: 'POST', body: { ...body, sku: b.sku, active: false } });
      else await api(`/api/admin/bundles/${encodeURIComponent(b.sku)}`, { method: 'PATCH', body });
      done(isNew ? 'Bundle created (inactive by default).' : 'Bundle saved.');
    } catch (x) { setErr(x instanceof Error ? x.message : 'Failed.'); setBusy(false); }
  }

  return (
    <div className="veil modal-veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="modal" onSubmit={submit} style={{ display: 'grid', gap: '.75rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 style={{ fontSize: '1.3rem' }}>{isNew ? 'Add bundle' : `Edit ${init.sku}`}</h2>
        <div className="row" style={{ gap: '.9rem', alignItems: 'center' }}>
          {b.cover_url
            ? <img src={b.cover_url} alt="Cover" style={{ width: 56, height: 74, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
            : <div style={{ width: 56, height: 74, borderRadius: 6, border: '1px dashed var(--line)', display: 'grid', placeItems: 'center', fontSize: '.72rem', color: 'var(--mut)' }}>No cover</div>}
          <div className="grow">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={uploadCover} />
            <div className="row">
              <button type="button" className="btn sm" disabled={upBusy} onClick={() => fileRef.current?.click()}>{upBusy ? 'Uploading…' : b.cover_url ? 'Replace cover' : 'Upload cover'}</button>
              {b.cover_url && <button type="button" className="btn sm dng" onClick={() => setB((x) => ({ ...x, cover_url: null }))}>Remove</button>}
            </div>
          </div>
        </div>
        {isNew && <div><label className="lbl" htmlFor="b-sku">Bundle SKU</label><input id="b-sku" className="in" required placeholder="BND-NOLAN-01" value={b.sku} onChange={(e) => setB((x) => ({ ...x, sku: e.target.value.toUpperCase() }))} /></div>}
        <div className="row">
          <div className="grow"><label className="lbl" htmlFor="b-name">Name</label><input id="b-name" className="in" required maxLength={80} value={b.name} onChange={(e) => setB((x) => ({ ...x, name: e.target.value }))} /></div>
          <div className="grow"><label className="lbl" htmlFor="b-theme">Theme</label><input id="b-theme" className="in" placeholder="Nolan Collection" maxLength={60} value={b.theme ?? ''} onChange={(e) => setB((x) => ({ ...x, theme: e.target.value }))} /></div>
        </div>
        <div><label className="lbl" htmlFor="b-desc">Description</label><textarea id="b-desc" style={{ minHeight: 54 }} maxLength={400} value={b.description ?? ''} onChange={(e) => setB((x) => ({ ...x, description: e.target.value }))} /></div>
        <div className="row">
          <div className="grow"><label className="lbl" htmlFor="b-price">Fixed price ₹</label><input id="b-price" className="in num" inputMode="numeric" required value={b.price} onChange={(e) => setB((x) => ({ ...x, price: Number(e.target.value.replace(/\D/g, '')) || 0 }))} /></div>
          <div className="grow"><label className="lbl" htmlFor="b-ord">Sort order</label><input id="b-ord" className="in num" inputMode="numeric" value={b.sort_order} onChange={(e) => setB((x) => ({ ...x, sort_order: Number(e.target.value.replace(/\D/g, '')) || 0 }))} /></div>
        </div>
        <div>
          <span className="lbl">Supported sizes</span>
          <div className="chips" style={{ marginBottom: 0 }}>
            {ALL_SIZES.map((sz) => (
              <button key={sz} type="button" className="chip" aria-pressed={b.sizes.includes(sz)} onClick={() => toggleSize(sz)}>{sz}</button>
            ))}
          </div>
        </div>
        <div>
          <span className="lbl">Included posters ({b.productSkus.length}/3 — pick 2 or 3)</span>
          <div className="chips" style={{ maxHeight: 110, overflowY: 'auto', marginBottom: '.4rem' }}>
            {prods.map((p) => (
              <button key={p.sku} type="button" className="chip" aria-pressed={b.productSkus.includes(p.sku)} onClick={() => togglePoster(p.sku)}>
                {p.name} ({p.sku}){p.active ? '' : ' · hidden'}
              </button>
            ))}
          </div>
          {b.productSkus.length > 0 && (
            <div style={{ display: 'grid', gap: '.25rem' }}>
              {b.productSkus.map((sku, idx) => (
                <div key={sku} className="row" style={{ justifyContent: 'space-between', fontSize: '.85rem' }}>
                  <span>{idx + 1}. {sku}</span>
                  <div className="row">
                    <button type="button" className="btn sm" disabled={idx === 0} onClick={() => movePoster(idx, -1)}>↑</button>
                    <button type="button" className="btn sm" disabled={idx === b.productSkus.length - 1} onClick={() => movePoster(idx, 1)}>↓</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn pri" disabled={busy || upBusy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form>
    </div>
  );
}
