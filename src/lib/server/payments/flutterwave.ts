import "server-only";
import { safeEqual } from "../crypto";
import { env } from "../env";
import { ProviderError, providerFetch, type PaymentProvider, type Verification, type WebhookEvent } from "./types";

const API = "https://api.flutterwave.com/v3";

function secretKey(): string {
  const key = env().FLUTTERWAVE_SECRET_KEY;
  if (!key) throw new ProviderError("flutterwave", "FLUTTERWAVE_SECRET_KEY is not configured");
  return key;
}

function headers() {
  return { Authorization: `Bearer ${secretKey()}`, "Content-Type": "application/json" };
}

// Flutterwave amounts are in naira (major units); we store kobo.
const toKobo = (naira: unknown) => Math.round(Number(naira ?? 0) * 100);
const toNaira = (kobo: number) => kobo / 100;

export const flutterwave: PaymentProvider = {
  name: "flutterwave",

  async initialize(p) {
    const { status, body } = await providerFetch("flutterwave", `${API}/payments`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        tx_ref: p.reference,
        amount: toNaira(p.amountKobo),
        currency: "NGN",
        redirect_url: p.callbackUrl,
        customer: { email: p.email, name: p.fullName, phonenumber: p.phone ?? undefined },
        customizations: { title: "DUNESDAY", description: p.description },
        meta: { reference: p.reference },
      }),
    });
    const data = body.data as { link?: string } | undefined;
    if (status >= 300 || body.status !== "success" || !data?.link) {
      throw new ProviderError("flutterwave", `initialize failed: ${String(body.message ?? status)}`, status);
    }
    return { authorizationUrl: data.link };
  },

  async verify(reference): Promise<Verification> {
    const { status, body } = await providerFetch(
      "flutterwave",
      `${API}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
      { headers: headers(), retry: true },
    );
    const data = body.data as
      | { status?: string; tx_ref?: string; amount?: number; currency?: string; id?: number | string }
      | undefined;
    if (status === 404 || (body.status === "error" && !data)) {
      return { status: "pending", reference, amountKobo: 0, currency: null, providerTxnId: null };
    }
    if (status >= 300 || body.status !== "success" || !data) {
      throw new ProviderError("flutterwave", `verify failed: ${String(body.message ?? status)}`, status);
    }
    const mapped = data.status === "successful" ? "success" : data.status === "failed" ? "failed" : "pending";
    return {
      status: mapped,
      reference: data.tx_ref ?? null,
      amountKobo: toKobo(data.amount),
      currency: data.currency ?? null,
      providerTxnId: data.id != null ? String(data.id) : null,
    };
  },

  parseWebhook(rawBody, hdrs): WebhookEvent {
    // Flutterwave sends the secret hash configured in the dashboard in `verif-hash`.
    const expected = env().FLUTTERWAVE_WEBHOOK_HASH;
    if (!expected || !safeEqual(expected, hdrs.get("verif-hash"))) return { valid: false, reason: "bad verif-hash" };
    let payload: { event?: string; "event.type"?: string; data?: { id?: number | string; tx_ref?: string; txRef?: string } };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return { valid: false, reason: "invalid JSON" };
    }
    const eventType = payload.event ?? payload["event.type"] ?? "unknown";
    const reference = payload.data?.tx_ref ?? payload.data?.txRef ?? null;
    return {
      valid: true,
      eventType,
      eventKey: `${eventType}:${payload.data?.id ?? reference ?? rawBody.length}`,
      reference,
      isCharge: eventType === "charge.completed" || eventType === "CARD_TRANSACTION",
      payload,
    };
  },

  async refund({ providerTxnId, amountKobo }) {
    if (!providerTxnId) return { ok: false, detail: "missing Flutterwave transaction id" };
    const { status, body } = await providerFetch("flutterwave", `${API}/transactions/${encodeURIComponent(providerTxnId)}/refund`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ amount: toNaira(amountKobo) }),
    });
    return { ok: status < 300 && body.status === "success", detail: String(body.message ?? status) };
  },
};
