# Kadhal Cafe — Commercial Configuration & Launch Checklist

> **Status**: Pre-launch. All 8 starter placeholder products (`KC-101`–`KC-108`) are `active = false`. Live Razorpay payments and public deployment are disabled pending owner approval.

---

## 1. Pricing & Business Configuration

All customer charges are computed server-side in [`lib/pricing.ts`](lib/pricing.ts) plus `products.price_up` in Supabase. Client-side prices in [`public/index.html`](public/index.html) are display-only and overridden by `GET /api/products`.

| Setting | Current Value | Controlled In | Status |
|---|---|---|---|
| Base size `A5` | `₹99` (was `₹79`) | `lib/pricing.ts` (`SIZES`) | **Approved** (+₹20) |
| Base size `A4` | `₹139` (was `₹119`) | `lib/pricing.ts` (`SIZES`) | **Approved** (+₹20) |
| Base size `A3` | `₹219` (was `₹199`) | `lib/pricing.ts` (`SIZES`) | **Approved** (+₹20) |
| Base size `13×19 in` | `₹269` (was `₹249`) | `lib/pricing.ts` (`SIZES`) | **Approved** (+₹20) |
| Shipping | `₹0` (FREE SHIPPING across India, no minimum) | `lib/pricing.ts` (`SHIPPING`) | **Approved** |
| Bundle discounts (catalogue only) | `2+`: 5%, `3+`: 7%, `5+`: 10%, `10+`: 15% | `lib/pricing.ts` (`DISCOUNTS`) | **Approved** |
| Retro prints (`retro`) | `3.5 × 4.2 in`: `₹17.9/ea`, `A6`: `₹24/ea` × `10/20/30/40/50` `+ ₹20` (`₹199`–`₹1,220`) | `lib/pricing.ts` (`priceCustom`) | **Approved** (+₹20) |
| Pocket photos (`pocket`) | `₹19.8/ea` × `5/15/30` `+ ₹20` (`₹119`–`₹614`) | `lib/pricing.ts` (`priceCustom`) | **Approved** (+₹20) |
| Photobooth strips (`booth`) | `₹49.67/ea` × `3/6/12` strips (3 photos/strip) `+ ₹20` (`₹169`–`₹616`) | `lib/pricing.ts` (`priceCustom`) | **Approved** (+₹20) |
| Wall builder & 3-piece splits | **Permanently discontinued** (removed from UI, pricing, and checkout) | — | **Discontinued** |
| Per-poster price adder | `price_up` (`int >= 0`) | Supabase `products` / `/admin` | Per real SKU |
| Per-poster stock & visibility | `stock` (`int >= 0`), `active` (`boolean`) | Supabase `products` / `/admin` | Per real SKU |

---

## 2. Storefront Copy & Customer Policy Drafts (`public/index.html`)

All unverified claims (`300 GSM matte paper`, `3–6 working days`, `1–2 business days`, `48 hours`, `non-adhesive with a white border`, `placeholder artwork`, `Launching soon`, hardcoded `(i+3) designs`, and unused `divflixx@oksbi`) have been removed from `public/index.html`. Collections now show live active counts (or `"Coming soon"` when `0`).

### Fields Requiring Business-Owner Confirmation
- **Legal / Business Name**: `[LEGAL_ENTITY_OR_PROPRIETOR_NAME]`
- **Registered / Return Address**: `[BUSINESS_CITY_STATE_AND_ADDRESS]`
- **Support Email & Hours**: Currently `Divflixx@gmail.com` (confirm final email + `[SUPPORT_HOURS]`)
- **Paper & Print Specs**: `[PAPER_GSM_AND_FINISH]` (e.g., matte/gsm, border/borderless)
- **Dispatch & Delivery Estimates**: `[PRINT_TURNAROUND_DAYS]` and `[DELIVERY_ESTIMATE_DAYS]`
- **Damage Claim Window**: `[DAMAGE_CLAIM_WINDOW_HOURS]`

### Draft Policies (Ready to Approve & Paste into `POL` in `public/index.html`)
1. **Terms and Conditions**:
   > Kadhal Cafe is operated by `[LEGAL_ENTITY_OR_PROPRIETOR_NAME]` (`[BUSINESS_CITY_STATE_AND_ADDRESS]`). All prices are in Indian Rupees (INR). Orders are confirmed only after payment verification. Custom uploaded photos must be owned or authorized by you; you retain ownership and grant us permission solely to print and fulfil your order. These terms are governed by the laws of India, with jurisdiction in `[CITY_STATE]`.
2. **Privacy Policy**:
   > We collect your name, email address, mobile number, and delivery address solely to process, print, and deliver your order and respond to support requests. Details saved in your browser remain on your device. Custom photos uploaded for printing are stored privately (`order-photos` bucket) and used only to fulfil your order. We do not sell your personal data. Contact `[SUPPORT_EMAIL]` to request access or deletion of your data.
3. **Shipping and Delivery Policy**:
   > FREE SHIPPING across India on every order (no minimum order value). Orders are printed to order and dispatched within `[PRINT_TURNAROUND_DAYS]`. Estimated delivery is `[DELIVERY_ESTIMATE_DAYS]` after dispatch via our courier partner. A tracking link is shared once your parcel ships.
4. **Cancellation and Refund Policy**:
   > Unpaid orders can be cancelled anytime before payment. Paid orders cannot be cancelled once printing has started, and we cannot accept returns for change of mind on made-to-order or custom-photo prints. If your order arrives damaged or incorrect, email `[SUPPORT_EMAIL]` within `[DAMAGE_CLAIM_WINDOW_HOURS]` with photos and your order ID for a replacement or refund to your original payment method within `[REFUND_TIMELINE_DAYS]`.
5. **Contact and Support**:
   > Email: `[SUPPORT_EMAIL]` · Instagram: `@kadhal_cafe_` · Support hours: `[SUPPORT_HOURS]`.

---

## 3. Catalogue-Import Workflow (Real Posters)

### Option A — Admin UI (`/admin` → Products)
1. Sign in to `/admin`.
2. Click **Add product**.
3. Upload poster artwork (`.jpg`, `.png`, or `.webp` under 10 MB) → uploaded to public `product-art` bucket and previewed immediately.
4. Fill **SKU** (e.g. `KC-201`), **Name**, **Description**, **Collection** (`tamil` | `indian` | `world` | `romance`), **Kind**, **Default size**, **Extra price ₹**, and **Stock**.
5. Save (new products default to `active = false`).
6. Review on `/admin` and toggle **Live** (`active = true`) only when ready to publish.

### Option B — Bulk Import (for 10+ posters)
1. Upload artwork files to `product-art/posters/` (or via `/api/admin/products/upload`).
2. Insert/upsert rows into `public.products` with `active = false`:
   ```sql
   insert into public.products (sku, art, name, collection, kind, description, default_size, image_url, price_up, stock, active)
   values
     ('KC-201', 10, 'Poster Title', 'tamil', 'Print', '300 GSM matte', 'A4', 'https://jmgnzjwhwotecsdrhijq.supabase.co/storage/v1/object/public/product-art/posters/...', 0, 20, false)
   on conflict (sku) do nothing;
   ```
3. Verify each item in `/admin` → Products, then toggle **Live** when approved.

---

## 4. Razorpay Test-Mode Configuration & Testing Checklist

### Required Test Credentials (`.env.local` — never commit)
- `RAZORPAY_KEY_ID=rzp_test_...`
- `RAZORPAY_KEY_SECRET=...`
- `RAZORPAY_WEBHOOK_SECRET=...` (dedicated webhook secret)

### Test-Mode Verification Checklist
- [ ] Create a Razorpay order via `POST /api/checkout` (verify `amount = server_total * 100`, `currency = INR`).
- [ ] Complete test UPI payment (`success@razorpay`) in Razorpay Checkout.
- [ ] Verify `POST /api/checkout/verify` validates `razorpay_signature` and fetches payment from Razorpay API.
- [ ] Verify `POST /api/webhooks/razorpay` handles `payment.captured`, `order.paid`, and `payment.failed` (with `x-razorpay-signature` and `x-razorpay-event-id`).
- [ ] Replay the same webhook event ID → returns `200 duplicate` with no duplicate stock deduction.
- [ ] Send forged signature → returns `401`.
- [ ] Test wrong amount / mismatched `order_id` → rejected (`mismatch` / `amount_mismatch`).
- [ ] Test `payment.failed` (`failure@razorpay`) → order remains `pending_payment` so customer can retry.
- [ ] Test late payment on a cancelled order → flagged `refund_status = 'due'` (`late_payment`).
