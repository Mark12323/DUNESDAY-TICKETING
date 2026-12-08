import "server-only";
import { db } from "../db";
import { log } from "../log";
import { getOrderView, orderLink } from "../orders";
import { sendMail } from "./send";
import { refundEmail, ticketsEmail } from "./templates";

const MAX_ATTEMPTS = 8;

type OutboxRow = { id: number; orderId: string; kind: "tickets" | "refund"; attempts: number };

/**
 * Delivers queued emails. Rows are claimed with SKIP LOCKED plus a short lease
 * so concurrent workers (webhook, return page, cron) never send the same row
 * at the same time; Resend's idempotency key covers the crash-after-send case.
 *
 * Ticket emails are only ever queued inside finalizeOrder (after verified
 * payment) and the database refuses a ticket row for an unpaid order. We
 * re-check here too: belt and braces.
 */
export async function processOutbox(opts: { orderId?: string; limit?: number; force?: boolean } = {}) {
  if (opts.force && !opts.orderId) throw new Error("force resend requires an orderId");
  const sql = db();
  const limit = opts.limit ?? 10;
  const claimed = await sql<OutboxRow[]>`
    update email_outbox
       set status = 'sending', attempts = attempts + 1, locked_until = now() + interval '2 minutes'
     where id in (
       select id from email_outbox
        where (${opts.orderId ?? null}::uuid is null or order_id = ${opts.orderId ?? null}::uuid)
          and (status = 'pending'
               or (status = 'sending' and locked_until < now())
               or (status = 'failed' and attempts < ${MAX_ATTEMPTS})
               or (${opts.force ?? false} and status = 'sent'))
        order by id
        limit ${limit}
        for update skip locked)
    returning id, order_id, kind, attempts`;

  let sent = 0;
  for (const row of claimed) {
    try {
      const order = await getOrderView(row.orderId);
      if (!order) throw new Error("order missing");
      if (row.kind === "tickets" && (order.status !== "paid" || order.tickets.length === 0)) {
        throw new Error(`refusing to send tickets for order in status ${order.status}`);
      }
      const link = orderLink(order.id);
      const content = row.kind === "tickets" ? ticketsEmail(order, link) : refundEmail(order, link);
      await sendMail({
        to: order.email,
        ...content,
        idempotencyKey: `${row.kind}-${order.id}${opts.force ? `-resend-${row.attempts}` : ""}`,
      });
      await sql`update email_outbox set status = 'sent', sent_at = now(), locked_until = null, last_error = null where id = ${row.id}`;
      sent++;
      log("info", "email.sent", { orderId: row.orderId, kind: row.kind });
    } catch (err) {
      await sql`update email_outbox set status = 'failed', locked_until = null, last_error = ${String((err as Error).message).slice(0, 500)}
                 where id = ${row.id}`;
      log("error", "email.failed", { orderId: row.orderId, kind: row.kind, attempt: row.attempts, err });
    }
  }
  return { claimed: claimed.length, sent };
}
