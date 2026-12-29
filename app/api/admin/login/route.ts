import { z } from 'zod';
import { allow, clientIp, fail } from '@/lib/server';
import { audit, passwordOk, sameOrigin, sessionCookie } from '@/lib/admin';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail('Bad origin.', 403);
  const ip = clientIp(req);
  if (!(await allow(`login:${ip}`, 5, 600))) return fail('Too many attempts. Wait a few minutes.', 429);

  const parsed = z.object({ password: z.string().max(200) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Enter the password.');

  let good = false;
  try { good = passwordOk(parsed.data.password); } catch (e) { console.error(e); return fail('Admin is not configured on the server.', 500); }

  if (!good) {
    await new Promise((r) => setTimeout(r, 600));
    return fail('Wrong password.', 401);
  }
  await audit(req, 'login');
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': sessionCookie() },
  });
}
