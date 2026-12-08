import "server-only";
import { db } from "./db";
import { processOutbox } from "./email/outbox";
import { log } from "./log";
import { attemptRefund, confirmOrderPayment } from "./payments/confirm";

/**
 * Housekeeping, run by cron every few minutes. Correctness does NOT depend on
 * it (expired holds are reclaimable inline at checkout); it exists to:
 *   - reconcile orders whose webhook never arrived (asks the provider)
 *   - release expired holds so the "seats left" counter is accurate
 *   - retry failed emails and refunds
 *   - prune old rate-limit rows
 */
export async function sweep() {
  const sql = db();
  const stale = await sql<{ reference: string }[]>`
    select reference from orders
     where status = 'pending'
       and (hold_expires_at < now() or created_at < now() - interval '3 minutes')
       and (last_verified_at is null or last_verified_at < now() - interval '1 minute')
     order by created_at
     limit 50`;
  const outcomes: Record<string, number> = {};
  for (const o of stale) {
    try {
      const r = await confirmOrderPayment(o.reference, "sweep");
      outcomes[r] = (outcomes[r] ?? 0) + 1;
    } catch (err) {
      log("error", "sweep.confirm_failed", { reference: o.reference, err });
    }
  }

  const refunds = await sql<{ id: string }[]>`select id from orders where status = 'refund_pending' limit 20`;
  for (const r of refunds) await attemptRefund(r.id);

  const email = await processOutbox({ limit: 25 });
  await sql`delete from rate_limits where window_start < now() - interval '1 day'`;

  const result = { reconciled: stale.length, outcomes, refundsTried: refunds.length, email };
  log("info", "sweep.done", result);
  return result;
}
