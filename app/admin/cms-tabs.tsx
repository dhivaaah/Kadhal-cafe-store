'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SiteContent } from '@/lib/cms';

export type CollectionRow = {
  slug: string;
  name: string;
  description: string | null;
  cover_url: string | null;
  sort_order: number;
  visible: boolean;
  activeCount: number;
  totalCount: number;
};

type Revision = { id: number; kind: 'publish' | 'rollback'; note: string | null; created_at: string };
type ProductBrief = { sku: string; name: string; collection: string; active: boolean };

const SECTION_LABELS: Record<string, string> = {
  collections: 'Collections index',
  shop: 'The Cult (poster shop)',
  bundles: 'Curated Bundles (2–3 posters)',
  build: 'Build yours (3, 5, 7 packs)',
  process: 'How it works',
  ig: 'Instagram & email signup',
};

export function CollectionsTab({ say, api, onAuthLost }: {
  say: (m: string) => void;
  api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  onAuthLost: () => void;
}) {
  const [rows, setRows] = useState<CollectionRow[] | null>(null);
  const [edit, setEdit] = useState<{ c: CollectionRow; isNew: boolean } | null>(null);

  const load = useCallback(() => {
    api<{ collections: CollectionRow[] }>('/api/admin/collections')
      .then((r) => setRows(r.collections))
      .catch((e) => e instanceof Error && say(e.message));
  }, [api, say]);

  useEffect(load, [load]);

  async function save(slug: string, body: Record<string, unknown>, msg: string) {
    try { await api(`/api/admin/collections/${encodeURIComponent(slug)}`, { method: 'PATCH', body }); say(msg); load(); }
    catch (e) { if (e instanceof Error) say(e.message); load(); }
  }

  async function remove(slug: string) {
    if (!window.confirm(`Delete collection "${slug}"? Products must be reassigned first.`)) return;
    try { await api(`/api/admin/collections/${encodeURIComponent(slug)}`, { method: 'DELETE' }); say('Collection deleted.'); load(); }
    catch (e) { if (e instanceof Error) say(e.message); }
  }

  if (!rows) return <p className="mut">Loading…</p>;
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '.9rem' }}>
        <p className="mut grow">Organize storefront collections, cover images, ordering, and visibility.</p>
        <button className="btn pri" onClick={() => setEdit({ c: { slug: '', name: '', description: '', cover_url: null, sort_order: rows.length, visible: true, activeCount: 0, totalCount: 0 }, isNew: true })}>Add collection</button>
      </div>
      <div className="scroll"><table className="tbl">
        <thead><tr><th>Order</th><th>Collection</th><th>Active / Total</th><th>Visible</th><th /></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.slug} style={{ opacity: c.visible ? 1 : .5 }}>
              <td className="num" style={{ width: 64 }}>{c.sort_order}</td>
              <td>
                <div className="row" style={{ gap: '.6rem' }}>
                  {c.cover_url && <img src={c.cover_url} alt="" style={{ width: 32, height: 42, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--line)' }} />}
                  <div>{c.name}<div className="mut" style={{ fontSize: '.8rem' }}>{c.slug}{c.description ? ` · ${c.description}` : ''}</div></div>
                </div>
              </td>
              <td className="num">{c.activeCount} / {c.totalCount}</td>
              <td><button className="sw" role="switch" aria-checked={c.visible} aria-label={`${c.name} visible`} onClick={() => save(c.slug, { visible: !c.visible }, c.visible ? 'Collection hidden.' : 'Collection visible.')} /></td>
              <td>
                <div className="row">
                  <button className="btn sm" onClick={() => setEdit({ c, isNew: false })}>Edit</button>
                  <button className="btn sm dng" disabled={c.totalCount > 0} title={c.totalCount > 0 ? 'Move products out first' : 'Delete collection'} onClick={() => remove(c.slug)}>Delete</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {edit && <CollectionModal init={edit.c} isNew={edit.isNew} close={() => setEdit(null)} done={(m) => { setEdit(null); say(m); load(); }} api={api} onAuthLost={onAuthLost} />}
    </>
  );
}

function CollectionModal({ init, isNew, close, done, api, onAuthLost }: {
  init: CollectionRow; isNew: boolean; close: () => void; done: (m: string) => void;
  api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  onAuthLost: () => void;
}) {
  const [c, setC] = useState(init);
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
      setC((x) => ({ ...x, cover_url: d.url }));
    } catch (x) { setErr(x instanceof Error ? x.message : 'Upload failed.'); }
    setUpBusy(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = { name: c.name, description: c.description?.trim() || null, cover_url: c.cover_url || null, sort_order: c.sort_order, visible: c.visible };
      if (isNew) await api('/api/admin/collections', { method: 'POST', body: { ...body, slug: c.slug } });
      else await api(`/api/admin/collections/${encodeURIComponent(c.slug)}`, { method: 'PATCH', body });
      done(isNew ? 'Collection added.' : 'Collection saved.');
    } catch (x) { setErr(x instanceof Error ? x.message : 'Failed.'); setBusy(false); }
  }

  return (
    <div className="veil modal-veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="modal" onSubmit={submit} style={{ display: 'grid', gap: '.8rem' }}>
        <h2 style={{ fontSize: '1.3rem' }}>{isNew ? 'Add collection' : `Edit ${init.slug}`}</h2>
        <div className="row" style={{ gap: '.9rem', alignItems: 'center' }}>
          {c.cover_url
            ? <img src={c.cover_url} alt="Cover preview" style={{ width: 64, height: 85, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
            : <div style={{ width: 64, height: 85, borderRadius: 6, border: '1px dashed var(--line)', display: 'grid', placeItems: 'center', fontSize: '.75rem', color: 'var(--mut)' }}>No cover</div>}
          <div className="grow">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={uploadCover} />
            <div className="row">
              <button type="button" className="btn sm" disabled={upBusy} onClick={() => fileRef.current?.click()}>{upBusy ? 'Uploading…' : c.cover_url ? 'Replace cover' : 'Upload cover'}</button>
              {c.cover_url && <button type="button" className="btn sm dng" disabled={upBusy} onClick={() => setC((x) => ({ ...x, cover_url: null }))}>Remove</button>}
            </div>
          </div>
        </div>
        {isNew && <div><label className="lbl" htmlFor="c-slug">Slug</label><input id="c-slug" className="in" required placeholder="malayalam" value={c.slug} onChange={(e) => setC((x) => ({ ...x, slug: e.target.value.toLowerCase() }))} /></div>}
        <div><label className="lbl" htmlFor="c-name">Name</label><input id="c-name" className="in" required maxLength={60} value={c.name} onChange={(e) => setC((x) => ({ ...x, name: e.target.value }))} /></div>
        <div><label className="lbl" htmlFor="c-desc">Description</label><input id="c-desc" className="in" maxLength={300} value={c.description ?? ''} onChange={(e) => setC((x) => ({ ...x, description: e.target.value }))} /></div>
        <div className="row">
          <div className="grow"><label className="lbl" htmlFor="c-ord">Sort order</label><input id="c-ord" className="in" inputMode="numeric" value={c.sort_order} onChange={(e) => setC((x) => ({ ...x, sort_order: Number(e.target.value.replace(/\D/g, '')) }))} /></div>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row"><button className="btn pri" disabled={busy || upBusy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form>
    </div>
  );
}

export function useCmsState(say: (m: string) => void, api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>) {
  const [draft, setDraft] = useState<SiteContent | null>(null);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ draft: SiteContent; revisions: Revision[] }>('/api/admin/cms')
      .then((r) => { setDraft(r.draft); setRevisions(r.revisions ?? []); })
      .catch((e) => e instanceof Error && say(e.message));
  }, [api, say]);

  useEffect(load, [load]);

  async function saveDraft(next: SiteContent, msg = 'Draft saved. Preview or Publish when ready.') {
    setBusy(true);
    try { await api('/api/admin/cms', { method: 'PATCH', body: next }); setDraft(next); say(msg); }
    catch (e) { if (e instanceof Error) say(e.message); }
    setBusy(false);
  }

  async function publish(note?: string) {
    if (!draft) return;
    setBusy(true);
    try {
      await api('/api/admin/cms', { method: 'PATCH', body: draft });
      await api('/api/admin/cms', { method: 'POST', body: { action: 'publish', note } });
      say('Published live to storefront.');
      load();
    } catch (e) { if (e instanceof Error) say(e.message); }
    setBusy(false);
  }

  async function rollback(revisionId: number) {
    if (!window.confirm(`Rollback live storefront to revision #${revisionId}?`)) return;
    setBusy(true);
    try {
      await api('/api/admin/cms', { method: 'POST', body: { action: 'rollback', revisionId } });
      say(`Rolled back to revision #${revisionId}.`);
      load();
    } catch (e) { if (e instanceof Error) say(e.message); }
    setBusy(false);
  }

  return { draft, setDraft, revisions, busy, saveDraft, publish, rollback };
}

export function HomepageTab({ say, api, onAuthLost }: {
  say: (m: string) => void;
  api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  onAuthLost: () => void;
}) {
  const { draft, setDraft, revisions, busy, saveDraft, publish, rollback } = useCmsState(say, api);
  const [prods, setProds] = useState<ProductBrief[]>([]);
  const [cols, setCols] = useState<CollectionRow[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ products: ProductBrief[] }>('/api/admin/products').then((r) => setProds(r.products ?? [])).catch(() => {});
    api<{ collections: CollectionRow[] }>('/api/admin/collections').then((r) => setCols(r.collections ?? [])).catch(() => {});
  }, [api]);

  if (!draft) return <p className="mut">Loading…</p>;

  const setHero = (k: keyof SiteContent['hero'], v: string | null) =>
    setDraft((d) => d ? { ...d, hero: { ...d.hero, [k]: v } } : d);

  async function uploadBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    const res = await fetch('/api/admin/products/upload', { method: 'POST', body: fd });
    const d = await res.json().catch(() => ({}));
    if (res.status === 401) { onAuthLost(); return; }
    if (!res.ok) { say(d.error ?? 'Banner upload failed.'); return; }
    setHero('bannerUrl', d.url);
    say('Banner uploaded. Save draft or Publish.');
  }

  function moveSection(idx: number, dir: -1 | 1) {
    const next = [...draft!.sections];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft({ ...draft!, sections: next });
  }

  function toggleFeaturedSku(sku: string) {
    const cur = draft!.featuredSkus;
    const next = cur.includes(sku) ? cur.filter((x) => x !== sku) : [...cur, sku];
    setDraft({ ...draft!, featuredSkus: next });
  }

  function toggleFeaturedCol(slug: string) {
    const cur = draft!.featuredCollections;
    const next = cur.includes(slug) ? cur.filter((x) => x !== slug) : [...cur, slug];
    setDraft({ ...draft!, featuredCollections: next });
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p className="mut">Save draft, preview live on storefront, publish without redeploying, or roll back.</p>
        <div className="row">
          <button className="btn sm" disabled={busy} onClick={() => saveDraft(draft)}>Save draft</button>
          <a className="btn sm" href="/?preview=1" target="_blank" rel="noreferrer">Preview storefront ↗</a>
          <button className="btn pri sm" disabled={busy} onClick={() => publish()}>Publish live</button>
        </div>
      </div>

      <div className="grid2">
        <div className="card" style={{ display: 'grid', gap: '.7rem' }}>
          <p className="h">Hero & Announcement</p>
          <div className="row">
            <div className="grow"><label className="lbl" htmlFor="h-t1">Title line 1</label><input id="h-t1" className="in" value={draft.hero.titleTop} onChange={(e) => setHero('titleTop', e.target.value)} /></div>
            <div className="grow"><label className="lbl" htmlFor="h-t2">Title line 2</label><input id="h-t2" className="in" value={draft.hero.titleBottom} onChange={(e) => setHero('titleBottom', e.target.value)} /></div>
          </div>
          <div><label className="lbl" htmlFor="h-sub">Hero description</label><input id="h-sub" className="in" value={draft.hero.subtitle} onChange={(e) => setHero('subtitle', e.target.value)} /></div>
          <div><label className="lbl" htmlFor="h-tag">Tagline</label><input id="h-tag" className="in" value={draft.hero.tagline} onChange={(e) => setHero('tagline', e.target.value)} /></div>
          <div><label className="lbl" htmlFor="h-ann">Announcement bar (optional)</label><input id="h-ann" className="in" placeholder="e.g. Free shipping across India on all posters" value={draft.hero.announcement} onChange={(e) => setHero('announcement', e.target.value)} /></div>
          <div className="row">
            <div className="grow"><label className="lbl" htmlFor="h-st">Status line</label><input id="h-st" className="in" value={draft.hero.statusLine} onChange={(e) => setHero('statusLine', e.target.value)} /></div>
            <div className="grow"><label className="lbl" htmlFor="h-c1">Primary CTA</label><input id="h-c1" className="in" value={draft.hero.primaryCta} onChange={(e) => setHero('primaryCta', e.target.value)} /></div>
          </div>
          <div>
            <span className="lbl">Hero banner image (optional)</span>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={uploadBanner} />
            <div className="row">
              {draft.hero.bannerUrl && <img src={draft.hero.bannerUrl} alt="Banner" style={{ width: 80, height: 48, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />}
              <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>{draft.hero.bannerUrl ? 'Replace banner' : 'Upload banner'}</button>
              {draft.hero.bannerUrl && <button type="button" className="btn sm dng" onClick={() => setHero('bannerUrl', null)}>Remove</button>}
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'grid', gap: '.6rem', alignContent: 'start' }}>
          <p className="h">Homepage sections</p>
          {draft.sections.map((s, idx) => (
            <div key={s.id} className="row" style={{ justifyContent: 'space-between', padding: '.4rem 0', borderBottom: '1px solid var(--line)' }}>
              <span className="grow">{SECTION_LABELS[s.id] ?? s.id}</span>
              <button type="button" className="btn sm" disabled={idx === 0} onClick={() => moveSection(idx, -1)}>↑</button>
              <button type="button" className="btn sm" disabled={idx === draft.sections.length - 1} onClick={() => moveSection(idx, 1)}>↓</button>
              <button type="button" className="sw" role="switch" aria-checked={s.visible} aria-label={`Show ${s.id}`}
                onClick={() => setDraft({ ...draft, sections: draft.sections.map((x, i) => i === idx ? { ...x, visible: !x.visible } : x) })} />
            </div>
          ))}
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <p className="h">Featured products ({draft.featuredSkus.length})</p>
          <div className="chips">
            {prods.filter((p) => p.active).length === 0 ? <p className="mut">No active products yet.</p> : prods.filter((p) => p.active).map((p) => (
              <button key={p.sku} type="button" className="chip" aria-pressed={draft.featuredSkus.includes(p.sku)} onClick={() => toggleFeaturedSku(p.sku)}>{p.name} ({p.sku})</button>
            ))}
          </div>
        </div>
        <div className="card">
          <p className="h">Featured collections ({draft.featuredCollections.length})</p>
          <div className="chips">
            {cols.map((c) => (
              <button key={c.slug} type="button" className="chip" aria-pressed={draft.featuredCollections.includes(c.slug)} onClick={() => toggleFeaturedCol(c.slug)}>{c.name}</button>
            ))}
          </div>
        </div>
      </div>

      {revisions.length > 0 && (
        <div className="card">
          <p className="h">Publish & Rollback history</p>
          {revisions.slice(0, 8).map((r) => (
            <div key={r.id} className="row" style={{ justifyContent: 'space-between', padding: '.45rem 0', borderTop: '1px solid var(--line)' }}>
              <span><b>#{r.id}</b> · {r.kind} · <span className="mut">{r.note ?? ''} · {new Date(r.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span></span>
              <button type="button" className="btn sm" disabled={busy} onClick={() => rollback(r.id)}>Rollback</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsTab({ say, api }: {
  say: (m: string) => void;
  api: <T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
}) {
  const { draft, setDraft, busy, saveDraft, publish } = useCmsState(say, api);
  if (!draft) return <p className="mut">Loading…</p>;

  const setS = <K extends keyof SiteContent['settings']>(k: K, v: SiteContent['settings'][K]) =>
    setDraft((d) => d ? { ...d, settings: { ...d.settings, [k]: v } } : d);
  const setP = (k: keyof SiteContent['settings']['policies'], v: string) =>
    setDraft((d) => d ? { ...d, settings: { ...d.settings, policies: { ...d.settings.policies, [k]: v } } } : d);

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p className="mut">Contact, policies, and approved pricing. Shipping is locked to FREE (₹0).</p>
        <div className="row">
          <button className="btn sm" disabled={busy} onClick={() => saveDraft(draft)}>Save draft</button>
          <button className="btn pri sm" disabled={busy} onClick={() => publish('Updated store settings')}>Publish live</button>
        </div>
      </div>

      <div className="grid2">
        <div className="card" style={{ display: 'grid', gap: '.7rem' }}>
          <p className="h">Contact & Shipping</p>
          <div><label className="lbl" htmlFor="st-em">Support email</label><input id="st-em" className="in" value={draft.settings.supportEmail} onChange={(e) => setS('supportEmail', e.target.value)} /></div>
          <div className="row">
            <div className="grow"><label className="lbl" htmlFor="st-ig">Instagram handle</label><input id="st-ig" className="in" value={draft.settings.instagramHandle} onChange={(e) => setS('instagramHandle', e.target.value)} /></div>
            <div className="grow"><label className="lbl" htmlFor="st-wa">WhatsApp (optional)</label><input id="st-wa" className="in" value={draft.settings.whatsapp} onChange={(e) => setS('whatsapp', e.target.value)} /></div>
          </div>
          <div><label className="lbl" htmlFor="st-sh">Shipping banner text</label><input id="st-sh" className="in" value={draft.settings.shippingText} onChange={(e) => setS('shippingText', e.target.value)} /></div>
          <div><label className="lbl" htmlFor="st-cl">Checkout bullet claims (one per line)</label>
            <textarea id="st-cl" value={draft.settings.claims.join('\n')} onChange={(e) => setS('claims', e.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6))} />
          </div>
        </div>

        <div className="card" style={{ display: 'grid', gap: '.7rem', alignContent: 'start' }}>
          <p className="h">Approved Pricing & Discounts</p>
          {draft.pricing.sizes.map((sz, i) => (
            <div key={sz.label} className="row">
              <span className="grow">{sz.label}</span>
              <input className="in num" style={{ width: 110 }} inputMode="numeric" aria-label={`${sz.label} price`} value={sz.price}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/\D/g, '')) || 1;
                  setDraft({ ...draft, pricing: { ...draft.pricing, sizes: draft.pricing.sizes.map((x, j) => j === i ? { ...x, price: n } : x) } });
                }} />
            </div>
          ))}
          <div className="row"><span className="grow">India Shipping</span><b>₹0 (FREE SHIPPING)</b></div>
          <p className="mut" style={{ fontSize: '.8rem' }}>Bundle discounts: {draft.pricing.discounts.map(([m, p]) => `${m}+ → ${p}%`).join(' · ')}</p>
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gap: '.8rem' }}>
        <p className="h">Customer Policies</p>
        {(['shipping', 'returns', 'specs', 'privacy', 'terms'] as const).map((k) => (
          <div key={k}>
            <label className="lbl" htmlFor={`pol-${k}`}>{k}</label>
            <textarea id={`pol-${k}`} value={draft.settings.policies[k]} onChange={(e) => setP(k, e.target.value)} />
          </div>
        ))}
      </div>
    </div>
  );
}
