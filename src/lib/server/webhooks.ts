import "server-only";
import { db } from "./db";
import { errorJson, json } from "./http";
import { log } from "./log";
import { getProvider } from "./payments";
import { confirmOrderPayment } from "./payments/confirm";

/**
 * Shared webhook pipeline:
 *  1. authenticate the signature over the RAW body (reject → 401)
 *  2. store the event once (unique provider + event key) for audit/dedupe
 *  3. for charge events, confirm via the provider's verify API — the webhook
 *     body itself is never trusted as proof of payment
 *  4. 200 on success; 500 on transient failure so the provider retries
 */
export async function handleWebhook(providerName: "paystack" | "flutterwave", req: Request): Promise<Response> {
  const raw = await req.text();
  const provider = getProvider(providerName);
  const event = provider.parseWebhook(raw, req.headers);
  if (!event.valid) {
    log("warn", "webhook.rejected", { provider: providerName, reason: event.reason });
    return errorJson(401, "unauthorized", "Invalid signature");
  }

  const sql = db();
  await sql`
    insert into payment_events (provider, event_key, event_type, reference, payload)
    values (${providerName}, ${event.eventKey}, ${event.eventType}, ${event.reference}, ${sql.json(event.payload as never)})
    on conflict (provider, event_key) do nothing`;
  const [stored] = await sql<{ id: number; processedAt: Date | null }[]>`
    select id, processed_at from payment_events where provider = ${providerName} and event_key = ${event.eventKey}`;
  if (stored.processedAt) return json({ ok: true, duplicate: true });

  let result = "ignored";
  if (event.isCharge && event.reference) {
    try {
      result = await confirmOrderPayment(event.reference, "webhook");
    } catch (err) {
      log("error", "webhook.confirm_failed", { provider: providerName, reference: event.reference, err });
      return errorJson(500, "retry", "Temporary failure");
    }
  }
  await sql`update payment_events set processed_at = now(), result = ${result} where id = ${stored.id}`;
  log("info", "webhook.processed", { provider: providerName, type: event.eventType, reference: event.reference, result });
  return json({ ok: true });
}
