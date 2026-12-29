import { createHmac, timingSafeEqual } from 'crypto';
import { clientIp, db, fail } from '@/lib/server';

/**
 * Admin access: one shared password (ADMIN_PASSWORD) trades for a signed, HttpOnly, SameSite=Strict cookie.
 * Every /api/admin/* route calls requireAdmin() first. There is no admin check anywhere in the browser that
 * matters: the page is just a shell, and the API refuses anything without a valid cookie.
 */
export const COOKIE = 'kc_admin';
const MAX_AGE = 60 * 60 * 12; // 12 hours

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

function strong(name: string, min: number): string {
  const v = need(name);
  if (v.length < min) throw new Error(`${name} must be at least ${min} characters`);
  return v;
}

// The password is part of the signature, so changing it signs everyone out.
const sign = (data: string) =>
  createHmac('sha256', strong('ADMIN_SESSION_SECRET', 32)).update(`${data}.${strong('ADMIN_PASSWORD', 16)}`).digest('hex');

function safeEq(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Compares through a hash so the check takes the same time whatever the length of the guess. */
export function passwordOk(guess: string): boolean {
  const h = (s: string) => createHmac('sha256', 'kc-pw').update(s).digest();
  return timingSafeEqual(h(guess), h(strong('ADMIN_PASSWORD', 16)));
}

export function sessionCookie(): string {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const value = `${exp}.${sign(String(exp))}`;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secure}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

function readCookie(req: Request, name: string): string {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

export function isAdmin(req: Request): boolean {
  const [exp, mac] = readCookie(req, COOKIE).split('.');
  if (!exp || !mac || !/^\d+$/.test(exp)) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  return safeEq(sign(exp), mac);
}

/** Browsers always send Origin on cross-site POST/PATCH. If it is present it must be this site. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return req.method === 'GET'; // anything that changes data must say where it came from
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '';
  try { return new URL(origin).host === host; } catch { return false; }
}

/** Returns a Response to send back when the caller is not allowed, or null when they are. */
export function requireAdmin(req: Request): Response | null {
  try {
    if (!sameOrigin(req)) return fail('Bad origin.', 403);
    if (!isAdmin(req)) return fail('Please sign in.', 401);
    return null;
  } catch (e) {
    console.error('admin auth misconfigured', e);
    return fail('Admin is not configured on the server.', 500);
  }
}

export const ORDER_STATUSES = ['pending_payment', 'paid', 'printing', 'packed', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
/** States an order passes through once money has been received. */
export const FULFILMENT = ['paid', 'printing', 'packed', 'shipped', 'delivered'] as const;

export const ART_BUCKET = 'product-art';
const POSTER_PATH_RE = /^posters\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;
export function extractArtPath(urlOrPath: string): string | null {
  const marker = `/storage/v1/object/public/${ART_BUCKET}/`;
  const raw = urlOrPath.includes(marker) ? urlOrPath.split(marker)[1] ?? '' : urlOrPath;
  const clean = raw.split('?')[0];
  return POSTER_PATH_RE.test(clean) ? clean : null;
}

export async function audit(req: Request, action: string, target?: string, detail?: unknown) {
  const { error } = await db().from('admin_log').insert({ action, target: target ?? null, detail: detail ?? null, ip: clientIp(req) });
  if (error) console.error('audit log failed', error);
}
