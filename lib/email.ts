import { db } from '@/lib/server';

export type EmailEventType = 'order_confirmed' | 'order_shipped' | 'order_cancelled' | 'order_refunded';

type OrderSnap = {
  id: string;
  public_token: string;
  status: string;
  customer_name: string;
  email: string;
  address: { a: string; c: string; z: string; s: string };
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  tracking_url: string | null;
  refund_status: string | null;
  created_at: string;
  paid_at: string | null;
};

type ItemSnap = { label: string; size: string | null; qty: number; unit_price: number; line_total: number };

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

function baseUrl(): string {
  return (process.env.STORE_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function trackingLink(orderId: string, token: string): string {
  return `${baseUrl()}/track?id=${encodeURIComponent(orderId)}&t=${encodeURIComponent(token)}`;
}

function emailLayout(title: string, bodyHtml: string): string {
  const logo = `${baseUrl()}/logo.png`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:24px 12px;background:#F8F7F3;color:#171717;font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;line-height:1.5">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E2DA;border-radius:16px;overflow:hidden">
    <tr><td style="padding:24px 28px;border-bottom:1px solid #E5E2DA;text-align:center">
      <img src="${esc(logo)}" alt="Kadhal Cafe" width="110" style="display:inline-block;height:auto;max-width:110px">
    </td></tr>
    <tr><td style="padding:28px">
      ${bodyHtml}
    </td></tr>
    <tr><td style="padding:18px 28px;background:#F1EFE9;border-top:1px solid #E5E2DA;font-size:12px;color:#686868;text-align:center">
      Kadhal Cafe · Cinema Poster Shop · Free Shipping across India
    </td></tr>
  </table>
</body></html>`;
}

function ctaButton(href: string, label: string): string {
  return `<p style="margin:24px 0 8px"><a href="${esc(href)}" style="display:inline-block;background:#FF3D6E;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:99px;font-size:14px">${esc(label)}</a></p>`;
}

export function renderEmail(
  eventType: EmailEventType,
  order: OrderSnap,
  items: ItemSnap[],
): { subject: string; html: string } {
  // Never include tracking token in subject lines
  const trackUrl = trackingLink(order.id, order.public_token);

  if (eventType === 'order_confirmed') {
    const rows = items.map((it) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #E5E2DA">${esc(it.label)}${it.size ? ` (${esc(it.size)})` : ''} × ${it.qty}</td>
        <td style="padding:8px 0;border-bottom:1px solid #E5E2DA;text-align:right;white-space:nowrap">${inr(it.line_total)}</td>
      </tr>`).join('');
    const dateStr = new Date(order.paid_at ?? order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    return {
      subject: `Order confirmed · ${order.id}`,
      html: emailLayout(`Order confirmed · ${order.id}`, `
        <h1 style="margin:0 0 8px;font-size:22px;letter-spacing:-0.03em">Payment confirmed</h1>
        <p style="margin:0 0 18px;color:#686868">Hi ${esc(order.customer_name)}, thank you for your order <b>${esc(order.id)}</b> (${esc(dateStr)}). We're preparing your prints.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;margin-bottom:16px">
          ${rows}
          <tr><td style="padding:8px 0;color:#686868">Shipping</td><td style="padding:8px 0;text-align:right">${order.shipping ? inr(order.shipping) : 'FREE'}</td></tr>
          <tr><td style="padding:10px 0;font-weight:700;font-size:16px">Total paid</td><td style="padding:10px 0;text-align:right;font-weight:700;font-size:16px">${inr(order.total)}</td></tr>
        </table>
        <p style="margin:0 0 6px;font-size:13px;color:#686868"><b>Shipping to:</b> ${esc(order.address.a)}, ${esc(order.address.c)}, ${esc(order.address.s)} ${esc(order.address.z)}</p>
        ${ctaButton(trackUrl, 'Track your order')}
      `),
    };
  }

  if (eventType === 'order_shipped') {
    return {
      subject: `Your order has shipped · ${order.id}`,
      html: emailLayout(`Order shipped · ${order.id}`, `
        <h1 style="margin:0 0 8px;font-size:22px;letter-spacing:-0.03em">Your order is on the way</h1>
        <p style="margin:0 0 16px;color:#686868">Hi ${esc(order.customer_name)}, order <b>${esc(order.id)}</b> has been shipped.</p>
        ${order.tracking_url ? `<p style="margin:0 0 12px;font-size:14px"><b>Courier tracking link:</b> <a href="${esc(order.tracking_url)}" style="color:#FF3D6E">${esc(order.tracking_url)}</a></p>` : ''}
        ${ctaButton(trackUrl, 'View order status')}
      `),
    };
  }

  if (eventType === 'order_refunded') {
    return {
      subject: `Refund processed · ${order.id}`,
      html: emailLayout(`Refund processed · ${order.id}`, `
        <h1 style="margin:0 0 8px;font-size:22px;letter-spacing:-0.03em">Refund marked as processed</h1>
        <p style="margin:0 0 16px;color:#686868">Hi ${esc(order.customer_name)}, the refund for cancelled order <b>${esc(order.id)}</b> (${inr(order.total)}) has been initiated to your original payment method.</p>
        ${ctaButton(trackUrl, 'View order details')}
      `),
    };
  }

  // order_cancelled
  const refundNote = order.paid_at
    ? `Your payment of ${inr(order.total)} is marked for refund to your original payment method.`
    : 'No payment was captured for this order.';
  return {
    subject: `Order cancelled · ${order.id}`,
    html: emailLayout(`Order cancelled · ${order.id}`, `
      <h1 style="margin:0 0 8px;font-size:22px;letter-spacing:-0.03em">Order cancelled</h1>
      <p style="margin:0 0 12px;color:#686868">Hi ${esc(order.customer_name)}, order <b>${esc(order.id)}</b> has been cancelled.</p>
      <p style="margin:0 0 16px;font-size:14px">${esc(refundNote)}</p>
      ${ctaButton(trackUrl, 'View order status')}
    `),
  };
}

/** Enqueues an idempotent outbox record (unique order_id + event_type) and attempts immediate delivery. */
export async function queueAndSendEmail(orderId: string, eventType: EmailEventType): Promise<{ status: string; error?: string }> {
  const supa = db();
  const { error: insErr } = await supa
    .from('email_outbox')
    .insert({ order_id: orderId, event_type: eventType, status: 'pending' });

  // 23505 = already queued/sent for this (order_id, event_type) -> strict idempotency
  if (insErr && insErr.code !== '23505') {
    console.error('email_outbox insert failed', orderId, eventType, insErr.code);
    return { status: 'failed', error: 'Could not queue email.' };
  }

  return deliverOutboxItem(orderId, eventType);
}

/** Delivers one outbox item if not already sent or permanently failed. Never logs PII or tokens. */
export async function deliverOutboxItem(orderId: string, eventType: EmailEventType): Promise<{ status: string; error?: string }> {
  const supa = db();
  const { data: row } = await supa
    .from('email_outbox')
    .select('id,status,attempts')
    .eq('order_id', orderId)
    .eq('event_type', eventType)
    .maybeSingle();

  if (!row) return { status: 'not_found', error: 'Outbox record not found.' };
  if (row.status === 'sent') return { status: 'sent' };
  if (row.status === 'permanent_fail') return { status: 'permanent_fail', error: 'Permanent delivery failure.' };

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    await supa.from('email_outbox').update({
      status: 'skipped',
      last_error: 'Email provider not configured (RESEND_API_KEY / EMAIL_FROM).',
      updated_at: new Date().toISOString(),
    }).eq('id', row.id);
    return { status: 'skipped' };
  }

  const [{ data: order }, { data: items }] = await Promise.all([
    supa.from('orders').select('id,public_token,status,customer_name,email,address,subtotal,discount,shipping,total,tracking_url,refund_status,created_at,paid_at').eq('id', orderId).maybeSingle(),
    supa.from('order_items').select('label,size,qty,unit_price,line_total').eq('order_id', orderId).order('position'),
  ]);

  if (!order) return { status: 'not_found', error: 'Order not found.' };
  const o = order as OrderSnap;

  // Never send confirmation or tracking token before verified payment
  if (eventType === 'order_confirmed' && (!o.paid_at || o.status === 'pending_payment')) {
    return { status: 'skipped', error: 'Payment not verified.' };
  }

  const { subject, html } = renderEmail(eventType, o, (items ?? []) as ItemSnap[]);
  const attempts = Number(row.attempts ?? 0) + 1;
  const now = new Date().toISOString();

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `${orderId}:${eventType}`,
      },
      body: JSON.stringify({
        from,
        to: [o.email],
        reply_to: process.env.EMAIL_REPLY_TO || undefined,
        subject,
        html,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok && data.id) {
      await supa.from('email_outbox').update({
        status: 'sent',
        attempts,
        provider_id: data.id,
        last_error: null,
        next_retry_at: null,
        sent_at: now,
        updated_at: now,
      }).eq('id', row.id);
      return { status: 'sent' };
    }

    const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
    const errMsg = data.message || `Provider HTTP ${res.status}`;
    const backoffMs = Math.min(3600_000, 60_000 * Math.pow(2, attempts - 1));
    await supa.from('email_outbox').update({
      status: permanent || attempts >= 5 ? 'permanent_fail' : 'failed',
      attempts,
      last_error: errMsg.slice(0, 300),
      next_retry_at: permanent || attempts >= 5 ? null : new Date(Date.now() + backoffMs).toISOString(),
      updated_at: now,
    }).eq('id', row.id);
    return { status: permanent ? 'permanent_fail' : 'failed', error: errMsg };
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : 'Network error';
    const backoffMs = Math.min(3600_000, 60_000 * Math.pow(2, attempts - 1));
    await supa.from('email_outbox').update({
      status: attempts >= 5 ? 'permanent_fail' : 'failed',
      attempts,
      last_error: errMsg.slice(0, 300),
      next_retry_at: attempts >= 5 ? null : new Date(Date.now() + backoffMs).toISOString(),
      updated_at: now,
    }).eq('id', row.id);
    return { status: 'failed', error: errMsg };
  }
}

export async function processEmailRetries(limit = 25): Promise<{ retried: number; sent: number }> {
  const supa = db();
  const now = new Date().toISOString();
  const { data } = await supa
    .from('email_outbox')
    .select('order_id,event_type')
    .in('status', ['pending', 'failed'])
    .lt('attempts', 5)
    .or(`next_retry_at.is.null,next_retry_at.lte.${now}`)
    .limit(limit);

  let retried = 0, sent = 0;
  for (const row of (data ?? []) as { order_id: string; event_type: EmailEventType }[]) {
    retried++;
    const r = await deliverOutboxItem(row.order_id, row.event_type);
    if (r.status === 'sent') sent++;
  }
  return { retried, sent };
}
