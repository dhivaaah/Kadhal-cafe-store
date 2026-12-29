import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { audit, requireAdmin } from '@/lib/admin';
import { DEFAULT_SITE_CONTENT, SiteContentSchema } from '@/lib/cms';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const supa = db();

  const [{ data: row, error: rErr }, { data: revs, error: vErr }] = await Promise.all([
    supa.from('site_content').select('draft,published,updated_at').eq('id', 'storefront').maybeSingle(),
    supa.from('site_revisions').select('id,kind,note,created_at').order('id', { ascending: false }).limit(20),
  ]);

  if (rErr && rErr.code !== '42P01') return fail('Could not load site content.', 500);
  if (vErr && vErr.code !== '42P01') return fail('Could not load revisions.', 500);

  return ok({
    draft: row?.draft ?? DEFAULT_SITE_CONTENT,
    published: row?.published ?? DEFAULT_SITE_CONTENT,
    updatedAt: row?.updated_at ?? null,
    revisions: revs ?? [],
    migrated: !rErr,
  });
}

export async function PATCH(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const body = await req.json().catch(() => null);
  const parsed = SiteContentSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid site content.');

  const supa = db();
  const { data: existing } = await supa.from('site_content').select('published').eq('id', 'storefront').maybeSingle();
  const published = existing?.published ?? DEFAULT_SITE_CONTENT;

  const { error } = await supa.from('site_content').upsert({
    id: 'storefront',
    draft: parsed.data,
    published,
    updated_at: new Date().toISOString(),
  });
  if (error) return fail('Could not save draft. Ensure migration 003 is applied.', 500);

  await audit(req, 'cms_save_draft');
  return ok({ ok: true });
}

const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('publish'), note: z.string().trim().max(160).optional() }),
  z.object({ action: z.literal('rollback'), revisionId: z.number().int().positive() }),
  z.object({ action: z.literal('discard') }),
]);

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;
  const parsed = Action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Invalid CMS action.');

  const supa = db();
  if (parsed.data.action === 'discard') {
    const { data: row } = await supa.from('site_content').select('published').eq('id', 'storefront').maybeSingle();
    const published = row?.published ?? DEFAULT_SITE_CONTENT;
    const { error } = await supa.from('site_content').upsert({ id: 'storefront', draft: published, published, updated_at: new Date().toISOString() });
    if (error) return fail('Could not discard draft.', 500);
    await audit(req, 'cms_discard_draft');
    return ok({ ok: true, draft: published });
  }

  if (parsed.data.action === 'publish') {
    const { data: row } = await supa.from('site_content').select('draft').eq('id', 'storefront').maybeSingle();
    const snapshot = row?.draft ?? DEFAULT_SITE_CONTENT;
    const valid = SiteContentSchema.safeParse(snapshot);
    if (!valid.success) return fail('Draft is invalid and cannot be published.');

    const now = new Date().toISOString();
    const { error: uErr } = await supa.from('site_content').upsert({ id: 'storefront', draft: valid.data, published: valid.data, updated_at: now });
    if (uErr) return fail('Could not publish.', 500);
    await supa.from('site_revisions').insert({ kind: 'publish', snapshot: valid.data, note: parsed.data.note || 'Published from admin' });
    await audit(req, 'cms_publish', undefined, { note: parsed.data.note ?? null });
    return ok({ ok: true, published: valid.data });
  }

  // rollback
  const { data: rev } = await supa.from('site_revisions').select('id,snapshot').eq('id', parsed.data.revisionId).maybeSingle();
  if (!rev) return fail('Revision not found.', 404);
  const valid = SiteContentSchema.safeParse(rev.snapshot);
  if (!valid.success) return fail('Revision snapshot is invalid.');

  const now = new Date().toISOString();
  const { error: rbErr } = await supa.from('site_content').upsert({ id: 'storefront', draft: valid.data, published: valid.data, updated_at: now });
  if (rbErr) return fail('Could not rollback.', 500);
  await supa.from('site_revisions').insert({ kind: 'rollback', snapshot: valid.data, note: `Rolled back to revision #${rev.id}` });
  await audit(req, 'cms_rollback', String(rev.id));
  return ok({ ok: true, published: valid.data });
}
