# Kadhal Cafe store: Next.js + Supabase + Razorpay

The storefront (`public/index.html`) is your existing design, served at `/`. The API lives beside it in `app/api`.

```
public/index.html                  the site, now talking to the API
app/api/products                   catalogue, stock, sizes, shipping, discounts (from the database)
app/api/upload-url                 one-time signed URL so the browser uploads a photo straight to private storage
app/api/checkout                   re-prices the cart on the server, saves a pending order, creates the Razorpay order
app/api/checkout/verify            fast path after Razorpay Checkout succeeds (checks the signature)
app/api/webhooks/razorpay          the source of truth: marks the order paid when money lands, takes stock
app/api/orders/[id]                order status for the customer (secret token required)
app/admin/page.tsx                 the admin page, at /admin (orders, photos, products, housekeeping)
app/api/admin/*                    admin-only API, every route checks the signed session cookie
lib/admin.ts                       admin login cookie and access check
supabase/admin.sql                 cancel-and-restock function used by the admin page
lib/pricing.ts                     every price, discount, shipping fee and builder rule
supabase/schema.sql                tables, stock-safe payment function, private photo bucket, starter catalogue
```

## How an order flows
1. Customer adds items. Custom photos upload to storage when they press **Add to bag**.
2. **Pay** sends the cart (SKUs, sizes, photo paths, no prices) to `/api/checkout`.
3. The server loads prices and stock from the database, checks every photo exists, computes the total, saves the order as `pending_payment`, and creates a Razorpay order for exactly that amount.
4. Razorpay Checkout opens: UPI apps on phones, QR on desktop.
5. Razorpay calls the webhook. `confirm_order_payment` marks the order `paid` and reduces stock in one transaction, once only. The page also calls `/verify` for an instant result. Both paths are safe to run together.

## Set up (about 30 minutes)
1. **Supabase**: create a project. SQL Editor: paste and run `supabase/schema.sql`. Copy the project URL and the `service_role` key.
2. **Razorpay**: create an account and finish KYC (needs a business or sole-proprietor identity and a bank account). In Test mode, copy the key id and secret.
3. Locally: `cp .env.example .env.local`, fill it in, then `npm install && npm run dev` and open http://localhost:3000
4. **Deploy** to Vercel: import the repo and add the same four variables.
5. **Webhook**: Razorpay Dashboard > Webhooks > Add. URL `https://YOURDOMAIN/api/webhooks/razorpay`, events `payment.captured`, `order.paid`, `payment.failed`. Put the secret you choose in `RAZORPAY_WEBHOOK_SECRET`, then redeploy.
6. Dashboard > Payment methods: make sure **UPI** is on.

## Test it in test mode
- UPI id `success@razorpay` pays, `failure@razorpay` fails.
- After a paid test, check Supabase: `orders.status = paid`, `products.stock` dropped, `order_photos` has rows, and the photos sit in Storage > order-photos.
- Replay the same webhook from the Razorpay dashboard: nothing changes (idempotent).
- In the browser console, edit a bag price in `localStorage.kc_bag` and pay: the total on the payment window is still the server's.

## Going live
Swap in `rzp_live_` keys, make a live webhook with its own secret, and place one real ₹1-level order end to end.

## Things to know
- Prices live in `lib/pricing.ts` (sizes, builder, discounts, shipping) and the `products` table (poster adders and stock). The numbers are the same placeholders the site used. Set your real ones.
- Photos upload before payment. Files for abandoned carts stay in `incoming/`. Add a weekly cleanup for files older than 7 days that are not in `order_photos`.
- Unpaid orders stay `pending_payment`. A scheduled job that cancels them after 24 hours is a good next step.
- If a payment lands after stock ran out, the order is marked paid with `oversold = true`. Filter on that in Supabase and refund or reprint.
- No rate limiting yet. Add Upstash or Vercel's firewall before you advertise the link.
- Refunds are done from the Razorpay dashboard. The admin page links each order to its Razorpay payment.

## Required database upgrade
Run `supabase/schema.sql`, then `supabase/admin.sql`, then `supabase/hardening.sql`. Do not re-run the first two afterwards.
Unpaid orders hold stock for 30 minutes. A payment arriving on a cancelled order is flagged "Refund due".
`ADMIN_PASSWORD` must be 16+ characters and `ADMIN_SESSION_SECRET` 32+, or sign-in is refused.
In Razorpay, turn on automatic payment capture. CSV export: `/api/admin/export` (while signed in).

## Admin page (/admin)
1. Supabase SQL Editor: run `supabase/admin.sql` once (adds cancel + restock).
2. Add to `.env.local` and Vercel: `ADMIN_PASSWORD` (16+ characters) and `ADMIN_SESSION_SECRET` (`openssl rand -hex 32`). Redeploy.
3. Open `/admin` and sign in. Sessions last 12 hours.

What it does:
- **Overview**: orders waiting, anything needing attention (oversold, notes), 30-day revenue, 14-day chart, low stock.
- **Orders**: queue, search by id, name, email or phone. Open an order to see the address, WhatsApp and call links, every item, and the customer's photos (private links that expire after an hour). Download an item's photos as a zip. Move it through printing, packed, shipped and delivered, add a tracking link and notes, print a shipping label, cancel with optional restock.
- **Check payment with Razorpay**: for an unpaid order, asks Razorpay directly whether money arrived (covers a missed webhook).
- **Products**: edit stock inline, show or hide on the site, edit details, add new posters.
- **Housekeeping**: cancels unpaid orders older than 24 hours (after checking Razorpay for a payment) and deletes abandoned photo uploads older than 7 days.

Notes: login has a best-effort attempt limit only, so use a long password. Shipping, size prices and discounts are still edited in `lib/pricing.ts`.

## Automated Housekeeping (Vercel Cron)
- [vercel.json](vercel.json) schedules `GET /api/cron/housekeeping` daily at `0 2 * * *` UTC (07:30 IST).
- Set `CRON_SECRET` (`openssl rand -hex 32`) in `.env.local` and Vercel Environment Variables; Vercel sends `Authorization: Bearer <CRON_SECRET>` automatically.
- It releases expired 30-minute stock holds, checks Razorpay before cancelling >24h unpaid orders, and removes >7d orphaned uploads.

## Business Configuration Checklist
Before going live, confirm and update:
- `lib/pricing.ts`: `SIZES` (`A5`, `A4`, `A3`, `13×19 in`), `SHIPPING` (`49`), `DISCOUNTS` (`2->5%`, `3->7%`, `5->10%`, `10->15%`), `WALL_SLOTS` & `wallUnit()`, and `BUILDER` (`split`, `retro`, `pocket`, `booth`).
- Supabase `products` table (via `/admin` → Products): real poster `name`, `sku`, `collection`, `kind`, `price_up`, `stock`, and `active` status.
