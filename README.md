# DUNESDAY — ticketing

Ticket sales for **DUNESDAY**, the Dune + Doom opening-day event: Friday 18 December 2026, Genesis Deluxe Cinemas, Tombia Street, GRA, Port Harcourt.

- **206 seats for Dune and 206 for Doom**, enforced by the database
- **₦30K Dune & Doom** (one pass, one seat in each film) · **₦20K Dune** · **₦20K Doom**, max 4 per order
- **Paystack or Flutterwave**, chosen with one setting at launch
- Tickets are emailed **only after the payment provider verifies the payment**
- Partner logos are managed from `/admin`, with no redeploy needed
- Door check-in with a phone camera at `/admin`

---

## How it guarantees correct sales

### The inventory problem
There are two separate stocks of seats. A double ticket uses one seat from each, so the two films can sell out at different times. Once Doom is full, the site must stop selling doubles and Doom-only tickets but keep selling Dune-only ones. The danger is a **half-sold double**: a buyer pays ₦30K, gets a Doom seat, and the last Dune seat goes to someone else at the same moment.

### The design
| Guarantee | How |
|---|---|
| Never more than 206 per film | All 412 seat rows (`DUNE-001…206`, `DOOM-001…206`) are created up front. Selling changes a row's status; it never adds a row. A trigger rejects a 207th row. |
| No seat sold twice | Seats are claimed with `SELECT … FOR UPDATE SKIP LOCKED`. Two transactions can never lock the same row, and buyers don't queue behind each other. |
| No half-sold double | The whole basket is claimed in **one transaction**. If either film is short, everything rolls back. Films are always locked in the same order, so buyers can't deadlock. |
| Belt and braces | A **deferred constraint trigger** checks at COMMIT that every sold pass has exactly the seats its product needs, and that a seat is only `sold` if its order is `paid`. A bug in application code still can't commit a bad sale. |
| Same pass never gets two Dune seats | Unique index on `(pass_id, screening_id)`. |
| Double-clicks / retries | Each checkout carries an idempotency key, so retries return the same order. |
| Same ticket can't be used twice | Check-in is a conditional `UPDATE … WHERE status = 'sold'`. If two scanners read the same QR at once, exactly one admits it. |

### Seat lifecycle
`available → held (15 min) → sold → checked_in`. An expired hold can be claimed by the next buyer straight away.

**Late payment edge case:** someone pays after their hold expired and their seat was resold. `finalizeOrder` tries to claim a replacement seat for that exact pass and film. If the film is now sold out, it releases everything, marks the order `refund_pending`, refunds automatically through the provider, and emails the customer. It never issues a partial ticket.

### Payment and email
1. `POST /api/checkout` holds the seats, then starts the payment (Paystack `transaction/initialize` or Flutterwave `payments`) with our order reference.
2. The provider calls our webhook. The signature is checked against the **raw body** (Paystack: HMAC-SHA512, supporting the new `Paystack-Signature` header with a 5-minute window and the legacy `X-Paystack-Signature`; Flutterwave: `verif-hash`).
3. **The webhook body is never treated as proof of payment.** `confirmOrderPayment` always calls the provider's **verify API** and checks status, reference, currency (NGN) and the **exact amount**.
4. Only then, in the same transaction that marks the seats sold, is the ticket email queued in `email_outbox` (transactional outbox). The database refuses a ticket email row for an unpaid order.
5. The customer's return to the site and a 5-minute cron sweep run the same verification, so tickets arrive even if a webhook is lost. All three paths are idempotent.

---

## Project layout
```
db/migrations/        SQL schema, triggers and event seed (screenings, products, 412 seats)
db/seed-logos/        Launch partner logos (extracted from the poster)
scripts/migrate.ts    Migration runner (+ --seed-partners)
scripts/load-test.ts  Fires N simultaneous checkouts at a running server
src/lib/server/
  inventory.ts        Holds, claims, finalize, release (the only code that changes seats)
  payments/           Provider interface + paystack.ts, flutterwave.ts, mock.ts, confirm.ts
  email/              Outbox worker, templates, Resend sender
  checkin.ts, sweep.ts, partners.ts, auth.ts, http.ts, crypto.ts, env.ts
src/app/api/          Route handlers (checkout, orders, webhooks, admin, check-in, cron)
src/app/              Landing page, /order/[id], /admin, /mock-checkout
src/components/       Animated UI (Motion), ticket selector, checkout, admin panels
tests/                Concurrency, integrity, payment and webhook tests (real Postgres)
```

---

## Run it locally
Requires Node 20.9+ and Postgres 14+.

```bash
npm install
cp .env.example .env.local     # then edit: local DATABASE_URL, PAYMENT_PROVIDER=mock, ALLOW_MOCK_PAYMENTS=true
npm run db:seed-partners       # runs migrations + loads Genesis / Spavecraft / Inspace logos
npm run dev                    # http://localhost:3000
```
With `PAYMENT_PROVIDER=mock`, checkout sends you to a local test gateway where you choose success or failure. Without `RESEND_API_KEY`, emails are written to your temp folder (`/tmp/dunesday-mail`).

### Tests
```bash
createdb dunesday_test
TEST_DATABASE_URL=postgres://…/dunesday_test npm test
```
The suite (26 tests) includes 1,000 and 1,500 simultaneous checkouts, half-sold-double attempts, the late-payment refund path, forged and duplicate webhooks, amount mismatches, idempotency races and simultaneous door scans.

HTTP-level race test against a running local server (mock provider):
```bash
BASE_URL=http://localhost:3000 N=400 npm run load-test
```

---

## Deploy (recommended: Vercel + Neon or Supabase + Resend)

1. **Database.** Create a Postgres database on Neon or Supabase, in a region close to your Vercel functions (e.g. `eu-west`, closest to Nigeria). Copy the **pooled** URL to `DATABASE_URL` and the **direct** URL to `DIRECT_DATABASE_URL`.
2. **Migrate.** From your machine: `DIRECT_DATABASE_URL=… npm run db:seed-partners`
3. **Vercel.** Import the repo, add every variable from `.env.example` (Production *and* Preview), and deploy. `vercel.json` already schedules the sweep cron every 5 minutes. Per-minute crons need a Vercel Pro plan; on Hobby, crons run once a day. That's OK because the sweep isn't needed for correctness, only for reconciling lost webhooks faster.
4. **Domain.** Add your domain (e.g. `tickets.genesiscinemas…`), set `APP_URL` to it, and redeploy.
5. **Email.** In Resend, verify your sending domain (SPF/DKIM DNS records), then set `RESEND_API_KEY` and `EMAIL_FROM`.
6. **Paystack** (Dashboard → Settings → API Keys & Webhooks):
   - Webhook URL: `https://YOUR_DOMAIN/api/webhooks/paystack`
   - Set `PAYSTACK_SECRET_KEY`. Optionally create a webhook signing secret and set `PAYSTACK_WEBHOOK_SECRET`.
7. **Flutterwave** (Settings → Webhooks):
   - URL: `https://YOUR_DOMAIN/api/webhooks/flutterwave`. Choose a long "Secret hash" and put the same value in `FLUTTERWAVE_WEBHOOK_HASH`.
   - Set `FLUTTERWAVE_SECRET_KEY`.
8. **Rehearse in test mode.** Use both providers' **test keys** and buy a ticket with each. Check: the redirect back, the email arriving, the QR scanning at `/admin` → Check-in, and the "already used" message on a second scan.
9. **Go live.** Swap in the **live** keys, set `PAYMENT_PROVIDER` to the gateway you chose, redeploy, and make one real low-risk purchase.

### Switching gateway at launch
Change `PAYMENT_PROVIDER` (`paystack` / `flutterwave`) in Vercel and redeploy. Each order remembers which provider it started with, so payments already in progress still complete. Keep both webhook URLs configured.

### Adding partner logos later
Go to `/admin` → **Partners** → *Add a partner*. Upload a PNG/SVG/WebP/JPEG (max 1 MB, ideally a light-coloured logo on a transparent background), optionally add a website link, then reorder or hide logos. Changes appear on the site within about 30 seconds. Files are checked against their real type, and SVGs with scripts are rejected.

### On the night
- Door staff open `/admin`, sign in with the **staff PIN**, pick **Dune door** or **Doom door**, and scan. Green = ADMIT, red = STOP (with the reason).
- If the camera fails, type the ticket code (e.g. `DNS-7K3Q-9XPA`).
- The admin password gives the dashboard: live seats, revenue, order search, resend tickets, copy a customer's ticket link, re-check a payment, retry a refund.
- Set `SALES_OPEN=false` or `SALES_CLOSE_AT` to stop sales.

---

## Security notes
- Secrets are validated at startup (`src/lib/server/env.ts`). The mock gateway can't run on a Vercel production deployment.
- CSRF: same-origin `Origin` checks on every state-changing browser request, plus `SameSite=Strict` httpOnly session cookies.
- Postgres-backed rate limits on checkout, login, order polling and check-in. Optional Cloudflare Turnstile.
- Ticket QR codes are HMAC-signed (`DNS1.<passId>.<sig>`), so forged codes are rejected before any database lookup.
- Order links carry an HMAC access token; order pages send `Referrer-Policy: no-referrer` and are `noindex`.
- Headers: HSTS, CSP, X-Frame-Options DENY, nosniff, and a Permissions-Policy that allows the camera on our own origin only.
- Structured JSON logs for every sale, payment, refund, email and rejected webhook. Admin actions go to `audit_log`.

## Known trade-offs
- **Postgres row locks instead of Redis.** One source of truth; at 412 seats Postgres handles a launch rush easily (400 concurrent HTTP checkouts complete in about 3s locally).
- **`SKIP LOCKED`** can briefly report "only N left" while another buyer's transaction is mid-flight on the last seats. It never oversells, and the buyer can retry a moment later.
- **General admission** (no seat map). Seat labels are internal.
- **The CSP allows `'unsafe-inline'` scripts**, because Next.js's static pages need it. A nonce-based CSP would make every page dynamic.
- **Refunds** are requested through the provider's API and reported as such. Banks take 3–10 working days.
