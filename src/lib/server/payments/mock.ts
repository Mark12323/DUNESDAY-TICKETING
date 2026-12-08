import "server-only";
import { db } from "../db";
import { env } from "../env";
import type { PaymentProvider, Verification } from "./types";

/**
 * Local test provider. Behaves like a real gateway (separate checkout page,
 * server-side verification) but is backed by the mock_payments table.
 * Refused unless ALLOW_MOCK_PAYMENTS=true, and never on Vercel production.
 */
export const mock: PaymentProvider = {
  name: "mock",

  async initialize(p) {
    await db()`
      insert into mock_payments (reference, amount_kobo) values (${p.reference}, ${p.amountKobo})
      on conflict (reference) do nothing`;
    const url = new URL("/mock-checkout", env().APP_URL);
    url.searchParams.set("reference", p.reference);
    url.searchParams.set("return", p.callbackUrl);
    return { authorizationUrl: url.toString() };
  },

  async verify(reference): Promise<Verification> {
    const [row] = await db()<{ status: string; amountKobo: number; txnId: string }[]>`
      select status, amount_kobo, txn_id from mock_payments where reference = ${reference}`;
    if (!row) return { status: "pending", reference, amountKobo: 0, currency: null, providerTxnId: null };
    return {
      status: row.status === "success" ? "success" : row.status === "failed" ? "failed" : "pending",
      reference,
      amountKobo: row.amountKobo,
      currency: "NGN",
      providerTxnId: row.txnId,
    };
  },

  parseWebhook() {
    return { valid: false, reason: "mock provider has no webhooks" };
  },

  async refund() {
    return { ok: true, detail: "mock refund" };
  },
};
