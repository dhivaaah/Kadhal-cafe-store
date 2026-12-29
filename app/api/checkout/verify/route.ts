import { z } from 'zod';
import { checkoutSigOk, confirmPayment, db, fail, ok } from '@/lib/server';

export const runtime = 'nodejs';

const Body = z.object({
  orderId: z.string().max(40), token: z.string().max(64),
  razorpay_order_id: z.string().max(60), razorpay_payment_id: z.string().max(60), razorpay_signature: z.string().max(128),
});

/**
 * Fast path right after Razorpay Checkout succeeds. It only marks the order paid when the signature
 * proves Razorpay issued this payment for THIS order. The webhook does the same job and is the backstop.
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Invalid payment details.');
  const b = parsed.data;
  const { data: o } = await db().from('orders').select('id,rzp_order_id').eq('id', b.orderId).eq('public_token', b.token).maybeSingle();
  const order = o as { id: string; rzp_order_id: string } | null;
  if (!order || order.rzp_order_id !== b.razorpay_order_id) return fail('Order not found.', 404);
  if (!checkoutSigOk(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) return fail('Payment could not be verified.', 400);
  try {
    return ok({ result: await confirmPayment(b.razorpay_order_id, b.razorpay_payment_id) });
  } catch (e) {
    console.error('verify failed', e);
    return fail('Could not confirm the payment yet. We will update your order shortly.', 500);
  }
}
