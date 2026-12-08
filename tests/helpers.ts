import { randomUUID } from "node:crypto";
import { db } from "@/lib/server/db";
import { createOrder, type Basket } from "@/lib/server/inventory";

export async function resetInventory() {
  const sql = db();
  await sql`update seats set status = 'available', order_id = null, pass_id = null, hold_expires_at = null, checked_in_at = null
             where status <> 'available'`;
  await sql`delete from email_outbox`;
  await sql`delete from payment_events`;
  await sql`delete from mock_payments`;
  await sql`delete from passes`;
  await sql`delete from orders`;
  await sql`delete from rate_limits`;
}

let n = 0;
export function order(items: Basket, provider: "mock" | "paystack" | "flutterwave" = "mock") {
  n++;
  return createOrder({
    items,
    email: `buyer${n}@example.com`,
    fullName: `Buyer ${n}`,
    phone: null,
    idempotencyKey: randomUUID(),
    provider,
  });
}

export async function seatCounts() {
  return db()<{ screeningId: string; status: string; n: number }[]>`
    select screening_id, status, count(*)::int as n from seats group by 1, 2 order by 1, 2`;
}

/** Every pass with any held/sold seat must have exactly the seats its product needs. */
export async function brokenPasses() {
  return db()`
    select p.id, p.product_id,
           (select count(*) from product_screenings ps where ps.product_id = p.product_id)::int as needed,
           count(s.id)::int as have
      from passes p
      join orders o on o.id = p.order_id
      left join seats s on s.pass_id = p.id
     where o.status in ('pending', 'paid')
     group by p.id
    having count(s.id) <> (select count(*) from product_screenings ps where ps.product_id = p.product_id)`;
}

export async function setMockPaid(reference: string, amountKobo?: number) {
  await db()`update mock_payments set status = 'success', amount_kobo = coalesce(${amountKobo ?? null}, amount_kobo)
             where reference = ${reference}`;
}

export async function initMock(reference: string, amountKobo: number) {
  await db()`insert into mock_payments (reference, amount_kobo) values (${reference}, ${amountKobo}) on conflict do nothing`;
}
