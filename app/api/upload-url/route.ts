import { z } from 'zod';
import { randomUUID } from 'crypto';
import { BUCKET, UUID, allow, clientIp, db, fail, ok } from '@/lib/server';

export const runtime = 'nodejs';

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const Body = z.object({ sid: z.string().regex(UUID), type: z.string(), size: z.number().int().positive().max(15 * 1024 * 1024) });

/** Hands the browser a one-time URL to upload ONE photo straight to private storage. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !EXT[parsed.data.type]) return fail('Use a JPG, PNG or WebP photo under 15 MB.');
  if (!(await allow(`upload:${clientIp(req)}`, 300, 3600))) return fail('Too many uploads. Try again later.', 429);
  const path = `incoming/${parsed.data.sid}/${randomUUID()}.${EXT[parsed.data.type]}`;
  const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return fail('Could not start the upload. Try again.', 500);
  return ok({ path, signedUrl: data.signedUrl });
}
