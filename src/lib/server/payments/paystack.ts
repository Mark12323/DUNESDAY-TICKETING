import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "../crypto";
import { env } from "../env";
import { ProviderError, providerFetch, type PaymentProvider, type Verification, type WebhookEvent } from "./types";

const API = "https://api.paystack.co";
const SIGNATURE_TOLERANCE_SECONDS = 300;

function secretKey(): string {
  const key = env().PAYSTACK_SECRET_KEY;
  if (!key) throw new ProviderError("paystack", "PAYSTACK_SECRET_KEY is not configured");
  return key;
}

function headers() {
  return { Authorization: `Bearer ${secretKey()}`, "Content-Type": "application/json" };
}

/**
 * Paystack signs webhooks two ways:
 *  - `Paystack-Signature: t=<unix>,v1=<kid>:<hex>` (current) — HMAC-SHA512 over
 *    `${t}.${rawBody}` with the whsec_ signing secret, 5 minute tolerance.
 *  - `X-Paystack-Signature: <hex>` (deprecated) — HMAC-SHA512 over the raw body
 *    with the secret key. Used only when no signing secret is configured.
 */
export function verifyPaystackSignature(rawBody: string, hdrs: Headers, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const signingSecret = env().PAYSTACK_WEBHOOK_SECRET;
  const current = hdrs.get("paystack-signature");

  if (signingSecret) {
    if (!current) return false;
    let t: string | null = null;
    const sigs: string[] = [];
    for (const part of current.split(",")) {
      const [k, ...rest] = part.trim().split("=");
      const v = rest.join("=");
      if (k === "t") t = v;
      if (k === "v1") {
        const colon = v.indexOf(":");
        sigs.push(colon >= 0 ? v.slice(colon + 1) : v);
      }
    }
    if (!t || !/^\d+$/.test(t) || Math.abs(nowSeconds - Number(t)) > SIGNATURE_TOLERANCE_SECONDS) return false;
    const expected = createHmac("sha512", signingSecret).update(`${t}.${rawBody}`).digest("hex");
    return sigs.some((s) => safeEqual(expected, s));
  }

  const legacy = hdrs.get("x-paystack-signature");
  if (!legacy) return false;
  const expected = createHmac("sha512", secretKey()).update(rawBody).digest("hex");
  return safeEqual(expected, legacy);
}

export const paystack: PaymentProvider = {
  name: "paystack",

  async initialize(p) {
    const { status, body } = await providerFetch("paystack", `${API}/transaction/initialize`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        email: p.email,
        amount: p.amountKobo, // Paystack amounts are in kobo
        currency: "NGN",
        reference: p.reference,
        callback_url: p.callbackUrl,
        metadata: {
          full_name: p.fullName,
          phone: p.phone,
          cancel_action: p.callbackUrl,
          custom_fields: [{ display_name: "Order", variable_name: "order", value: p.description }],
        },
      }),
    });
    const data = body.data as { authorization_url?: string } | undefined;
    if (status >= 300 || body.status !== true || !data?.authorization_url) {
      throw new ProviderError("paystack", `initialize failed: ${String(body.message ?? status)}`, status);
    }
    return { authorizationUrl: data.authorization_url };
  },

  async verify(reference): Promise<Verification> {
    const { status, body } = await providerFetch("paystack", `${API}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: headers(),
      retry: true,
    });
    const data = body.data as
      | { status?: string; reference?: string; amount?: number; currency?: string; id?: number | string }
      | undefined;
    if (status === 404 || (body.status === false && !data)) {
      // Reference not known to Paystack yet: the customer never reached checkout.
      return { status: "pending", reference, amountKobo: 0, currency: null, providerTxnId: null };
    }
    if (status >= 300 || body.status !== true || !data) {
      throw new ProviderError("paystack", `verify failed: ${String(body.message ?? status)}`, status);
    }
    const mapped =
      data.status === "success" ? "success" : data.status === "failed" || data.status === "reversed" ? "failed" : "pending";
    return {
      status: mapped,
      reference: data.reference ?? null,
      amountKobo: Number(data.amount ?? 0),
      currency: data.currency ?? null,
      providerTxnId: data.id != null ? String(data.id) : null,
    };
  },

  parseWebhook(rawBody, hdrs): WebhookEvent {
    if (!verifyPaystackSignature(rawBody, hdrs)) return { valid: false, reason: "bad signature" };
    let payload: { event?: string; data?: { id?: number | string; reference?: string } };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return { valid: false, reason: "invalid JSON" };
    }
    const eventType = payload.event ?? "unknown";
    const isCharge = eventType === "charge.success";
    return {
      valid: true,
      eventType,
      eventKey: `${eventType}:${payload.data?.id ?? payload.data?.reference ?? rawBody.length}`,
      reference: payload.data?.reference ?? null,
      isCharge,
      payload,
    };
  },

  async refund({ reference, amountKobo }) {
    const { status, body } = await providerFetch("paystack", `${API}/refund`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ transaction: reference, amount: amountKobo }),
    });
    const ok = status < 300 && body.status === true;
    return { ok, detail: String(body.message ?? status) };
  },
};
