import { randomUUID } from 'crypto';
import { z } from 'zod';
import { db, fail, ok } from '@/lib/server';
import { ART_BUCKET, audit, extractArtPath, requireAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MiB
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function magicMatches(buf: Uint8Array, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === 'image/webp') {
    const riff = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
    const webp = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
    return riff === 'RIFF' && webp === 'WEBP';
  }
  return false;
}

export async function POST(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return fail('Select an image file to upload.');

  const ext = EXT[file.type];
  if (!ext) return fail('Use a JPG, PNG or WebP image.');
  if (file.size <= 0 || file.size > MAX_BYTES) return fail('Image must be under 10 MB.');

  const buf = new Uint8Array(await file.arrayBuffer());
  if (!magicMatches(buf, file.type)) return fail('File contents do not match its image type.');

  const path = `posters/${randomUUID()}.${ext}`;
  const supa = db();
  const { error } = await supa.storage.from(ART_BUCKET).upload(path, buf, {
    contentType: file.type,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    console.error('product-art upload failed', error);
    return fail('Could not upload artwork. Ensure migration 002 has been applied.', 500);
  }

  const { data: pub } = supa.storage.from(ART_BUCKET).getPublicUrl(path);
  await audit(req, 'product_art_upload', path);
  return ok({ path, url: pub.publicUrl });
}

export async function DELETE(req: Request) {
  const no = requireAdmin(req);
  if (no) return no;

  const parsed = z.object({ url: z.string().min(1).max(500) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Invalid image reference.');

  const path = extractArtPath(parsed.data.url);
  if (!path) return fail('Only catalogue artwork in product-art can be deleted here.');

  const { error } = await db().storage.from(ART_BUCKET).remove([path]);
  if (error) return fail('Could not delete image.', 500);
  await audit(req, 'product_art_delete', path);
  return ok({ ok: true });
}
