import "server-only";
import { db } from "../db";
import { processOutbox } from "../email/outbox";
import { finalizeOrder, markRefundPending, releaseOrder } from "../inventory";
import { log } from "../log";
import { getProvider } from "./index";

export type ConfirmOutcome =
  | "unknown_order"
  | "pending"
  | "paid"
  | "already_final"
  | "refund_pending"
  | "expired";

type OrderRow = {
  id: string;
  reference: string;
  status: string;
  provider: string;
  totalKobo: number;
  currency: string;
  holdExpiresAt: Date;
};

/**
 * The single entry point that can turn a payment into tickets. Called from
 * the provider webhook, the customer's return to the site, and the sweeper.
 * It never trusts its caller: it always asks the provider's API whether the
 * payment succeeded and checks reference, currency and exact amount.
 */
export async function confirmOrderPayment(reference: string, source: "webhook" | "return" | "sweep" | "mock"): Promise<ConfirmOutcome> {
  const sql = db();
  const [order] = await sql<OrderRow[]>`
    select id, reference, status, provider, total_kobo, currency, hold_expires_at
      from orders where reference = ${reference}`;
  if (!order) return "unknown_order";
  if (order.status !== "pending" && order.status !== "expired") return "already_final";

  const provider = getProvider(order.provider);
  const v = await provider.verify(order.reference);
  await sql`update orders set last_verified_at = now() where id = ${order.id}`;

  if (v.status !== "success") {
    // Not paid. Once the hold is over, release the seats so others can buy them.
    // (A later successful payment is still honoured by finalizeOrder, or refunded.)
    if (order.status === "pending" && order.holdExpiresAt.getTime() < Date.now()) {
      await releaseOrder(order.id, "expired", v.status === "failed" ? "payment failed" : "hold expired");
      return "expired";
    }
    return order.status === "expired" ? "expired" : "pending";
  }

  const payment = { providerTxnId: v.providerTxnId, amountKobo: v.amountKobo };
  const problems: string[] = [];
  if (v.reference !== order.reference) problems.push(`reference ${v.reference} ≠ ${order.reference}`);
  if (v.currency !== order.currency) problems.push(`currency ${v.currency} ≠ ${order.currency}`);
  if (v.amountKobo !== order.totalKobo) problems.push(`amount ${v.amountKobo} ≠ ${order.totalKobo}`);
  if (problems.length > 0) {
    log("error", "payment.mismatch", { orderId: order.id, source, problems });
    await markRefundPending(order.id, payment, `Payment did not match order: ${problems.join("; ")}`);
    await attemptRefund(order.id);
    await safeProcessOutbox(order.id);
    return "refund_pending";
  }

  const result = await finalizeOrder(order.id, payment);
  log("info", "payment.confirmed", { orderId: order.id, source, outcome: result.outcome });

  if (result.outcome === "needs_refund") {
    await attemptRefund(order.id);
    await safeProcessOutbox(order.id);
    return "refund_pending";
  }
  if (result.outcome === "paid") {
    await safeProcessOutbox(order.id);
    return "paid";
  }
  return "already_final";
}

async function safeProcessOutbox(orderId: string) {
  try {
    await processOutbox({ orderId });
  } catch (err) {
    // The outbox row is committed; the sweeper retries delivery.
    log("error", "email.deferred", { orderId, err });
  }
}

/** Refunds money for an order in refund_pending. Safe to call repeatedly. */
export async function attemptRefund(orderId: string): Promise<boolean> {
  const sql = db();
  const [order] = await sql<
    { id: string; reference: string; status: string; provider: string; providerTxnId: string | null; paidAmountKobo: number | null }[]
  >`select id, reference, status, provider, provider_txn_id, paid_amount_kobo from orders where id = ${orderId}`;
  if (!order || order.status !== "refund_pending" || !order.paidAmountKobo) return false;
  try {
    const res = await getProvider(order.provider).refund({
      reference: order.reference,
      providerTxnId: order.providerTxnId,
      amountKobo: order.paidAmountKobo,
    });
    if (res.ok) {
      await sql`update orders set status = 'refunded', note = coalesce(note, '') || ' | refund: ' || ${res.detail}
                 where id = ${orderId} and status = 'refund_pending'`;
      log("info", "order.refunded", { orderId });
      return true;
    }
    log("error", "refund.rejected", { orderId, detail: res.detail });
  } catch (err) {
    log("error", "refund.error", { orderId, err });
  }
  return false;
}
