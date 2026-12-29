import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Razorpay from 'razorpay';
import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';

export const BUCKET = 'order-photos';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

// Untyped on purpose: swap in `supabase gen types` output later for full type safety.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, 'public', any>;
let _db: Db | null = null;
export function db() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (_db ??= createClient<any, 'public', any>(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } }));
}

let _rz: Razorpay | null = null;
export function razorpay() {
  return (_rz ??= new Razorpay({ key_id: need('RAZORPAY_KEY_ID'), key_secret: need('RAZORPAY_KEY_SECRET') }));
}
export const razorpayKeyId = () => need('RAZORPAY_KEY_ID');

const hmac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');
function safeEq(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
/** Razorpay Checkout success signature: HMAC_SHA256(order_id|payment_id, key_secret). */
export const checkoutSigOk = (orderId: string, paymentId: string, sig: string) =>
  safeEq(hmac(need('RAZORPAY_KEY_SECRET'), `${orderId}|${paymentId}`), sig);
/** Webhook signature: HMAC_SHA256(raw body, webhook secret). */
export const webhookSigOk = (raw: string, sig: string) => safeEq(hmac(need('RAZORPAY_WEBHOOK_SECRET'), raw), sig);

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
export const ok = (body: unknown, cache = 'no-store') => NextResponse.json(body, { headers: { 'Cache-Control': cache } });

export const clientIp = (req: Request) => (req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();

/** Shared across all server instances. Returns false when over the limit, or when the check itself fails. */
export async function allow(key: string, max: number, seconds: number): Promise<boolean> {
  const { data, error } = await db().rpc('rate_hit', { p_key: key, p_max: max, p_seconds: seconds });
  if (error) console.error('rate limit check failed (run supabase/hardening.sql)', error);
  return data === true;
}

/** Trusts only what Razorpay's API says about a payment, then records it. */
export async function confirmPayment(rzpOrderId: string, paymentId: string): Promise<string> {
  const pay = (await razorpay().payments.fetch(paymentId)) as unknown as { order_id: string; status: string; amount: number | string; currency: string };
  if (pay.order_id !== rzpOrderId || pay.currency !== 'INR') return 'mismatch';
  if (pay.status !== 'captured') return 'not_captured';
  const { data, error } = await db().rpc('confirm_order_payment', { p_rzp_order: rzpOrderId, p_payment: paymentId, p_paid_paise: Number(pay.amount) });
  if (error) throw error;
  if (data === 'paid') {
    const { data: ord } = await db().from('orders').select('id').eq('rzp_order_id', rzpOrderId).maybeSingle();
    if (ord?.id) {
      const { queueAndSendEmail } = await import('@/lib/email');
      await queueAndSendEmail(ord.id as string, 'order_confirmed').catch((e) => console.error('confirm email failed', e));
    }
  }
  return data as string;
}
