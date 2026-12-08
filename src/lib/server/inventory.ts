import "server-only";
import { db, type Tx } from "./db";
import { env } from "./env";
import { newOrderReference, newPassCode, sha256Hex } from "./crypto";
import { log } from "./log";

// ============================================================================
// Inventory: the only module that changes seat state.
//
// Invariants (also enforced by the database, see db/migrations/001_schema.sql):
//   * Seat rows are pre-created; the number per film never exceeds capacity.
//   * A seat is claimed only via SELECT ... FOR UPDATE SKIP LOCKED, so two
//     transactions can never claim the same seat.
//   * A basket is claimed in ONE transaction, all-or-nothing: a double pass
//     either gets a Dune seat and a Doom seat, or the whole order rolls back.
//   * Films are always locked in the same order (sorted by screening id) so
//     concurrent buyers cannot deadlock.
//   * Seats become 'sold' only inside finalizeOrder, which runs only after
//     the payment provider has verified the payment.
// ============================================================================

export type ProductId = string;
export type Basket = Record<ProductId, number>;

export class SoldOutError extends Error {
  constructor(
    public readonly screeningId: string,
    public readonly screeningTitle: string,
    public readonly requested: number,
    public readonly available: number,
  ) {
    super(`Not enough seats for ${screeningTitle}: requested ${requested}, available ${available}`);
    this.name = "SoldOutError";
  }
}

export class CheckoutInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutInputError";
  }
}

export class IdempotencyConflictError extends Error {
  constructor() {
    super("This checkout key was already used for a different order");
    this.name = "IdempotencyConflictError";
  }
}

type ProductRow = {
  id: string;
  name: string;
  tagline: string;
  priceKobo: number;
  sortOrder: number;
  screeningIds: string[];
};

async function loadProducts(q: ReturnType<typeof db> | Tx = db()): Promise<ProductRow[]> {
  return q<ProductRow[]>`
    select p.id, p.name, p.tagline, p.price_kobo, p.sort_order,
           array_agg(ps.screening_id order by ps.screening_id) as screening_ids
      from products p
      join product_screenings ps on ps.product_id = p.id
     where p.active
     group by p.id
     order by p.sort_order`;
}

// ---------------------------------------------------------------------------
// Availability (display only — the claim transaction is the source of truth)
// ---------------------------------------------------------------------------

export type Availability = {
  screenings: { id: string; title: string; shortTitle: string; capacity: number; available: number; sold: number; held: number }[];
  products: { id: string; name: string; tagline: string; priceKobo: number; screeningIds: string[]; available: number }[];
  maxPerOrder: number;
};

export async function getAvailability(): Promise<Availability> {
  const sql = db();
  const screenings = await sql<Availability["screenings"]>`
    select s.id, s.title, s.short_title, s.capacity,
           count(*) filter (where st.status = 'available' or (st.status = 'held' and st.hold_expires_at < now()))::int as available,
           count(*) filter (where st.status in ('sold', 'checked_in'))::int as sold,
           count(*) filter (where st.status = 'held' and st.hold_expires_at >= now())::int as held
      from screenings s
      join seats st on st.screening_id = s.id
     group by s.id
     order by s.sort_order`;
  const byId = new Map(screenings.map((s) => [s.id, s.available]));
  const products = (await loadProducts(sql)).map((p) => ({
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    priceKobo: p.priceKobo,
    screeningIds: p.screeningIds,
    // A double is limited by whichever film has fewer seats left.
    available: Math.min(...p.screeningIds.map((id) => byId.get(id) ?? 0)),
  }));
  return { screenings, products, maxPerOrder: env().MAX_PASSES_PER_ORDER };
}

// ---------------------------------------------------------------------------
// Seat claiming
// ---------------------------------------------------------------------------

/**
 * Locks `count` free seats of one film for this transaction. Free means
 * available, or held by a hold that has already expired. SKIP LOCKED makes
 * concurrent buyers take different rows instead of waiting on each other.
 */
async function lockFreeSeats(tx: Tx, screeningId: string, count: number): Promise<number[]> {
  if (count <= 0) return [];
  const rows = await tx<{ id: number }[]>`
    select id
      from seats
     where screening_id = ${screeningId}
       and (status = 'available' or (status = 'held' and hold_expires_at < now()))
     order by id
     limit ${count}
     for update skip locked`;
  return rows.map((r) => r.id);
}

async function assignSeats(tx: Tx, orderId: string, seatIds: number[], passIds: string[], holdMinutes: number) {
  if (seatIds.length === 0) return;
  await tx`
    update seats s
       set status = 'held',
           order_id = ${orderId},
           pass_id = v.pass_id,
           hold_expires_at = now() + make_interval(mins => ${holdMinutes}),
           checked_in_at = null
      from (select unnest(${tx.array(seatIds)}::bigint[]) as seat_id,
                   unnest(${tx.array(passIds)}::uuid[])  as pass_id) v
     where s.id = v.seat_id`;
}

type SeatNeed = { passId: string; screeningId: string };

/** Claims one seat per need, all-or-nothing, locking films in a fixed order. */
async function claimSeats(tx: Tx, orderId: string, needs: SeatNeed[], titles: Map<string, string>, holdMinutes: number) {
  const byScreening = new Map<string, string[]>();
  for (const n of needs) {
    byScreening.set(n.screeningId, [...(byScreening.get(n.screeningId) ?? []), n.passId]);
  }
  for (const screeningId of [...byScreening.keys()].sort()) {
    const passIds = byScreening.get(screeningId)!;
    const seatIds = await lockFreeSeats(tx, screeningId, passIds.length);
    if (seatIds.length < passIds.length) {
      throw new SoldOutError(screeningId, titles.get(screeningId) ?? screeningId, passIds.length, seatIds.length);
    }
    await assignSeats(tx, orderId, seatIds, passIds, holdMinutes);
  }
}

// ---------------------------------------------------------------------------
// Create order + hold seats
// ---------------------------------------------------------------------------

export type CreateOrderInput = {
  items: Basket;
  email: string;
  fullName: string;
  phone?: string | null;
  idempotencyKey: string;
  provider: "paystack" | "flutterwave" | "mock";
};

export type CreatedOrder = {
  id: string;
  reference: string;
  totalKobo: number;
  email: string;
  fullName: string;
  phone: string | null;
  provider: string;
  status: string;
  authorizationUrl: string | null;
  holdExpiresAt: Date;
  reused: boolean;
};

function normaliseBasket(items: Basket, products: ProductRow[], maxPerOrder: number) {
  const known = new Map(products.map((p) => [p.id, p]));
  const lines: { product: ProductRow; quantity: number }[] = [];
  for (const [productId, raw] of Object.entries(items)) {
    if (raw === 0 || raw === undefined || raw === null) continue;
    if (!Number.isInteger(raw) || raw < 0) throw new CheckoutInputError("Quantities must be whole numbers");
    const product = known.get(productId);
    if (!product) throw new CheckoutInputError(`Unknown ticket type: ${productId}`);
    lines.push({ product, quantity: raw });
  }
  const passes = lines.reduce((n, l) => n + l.quantity, 0);
  if (passes === 0) throw new CheckoutInputError("Choose at least one ticket");
  if (passes > maxPerOrder) throw new CheckoutInputError(`You can buy at most ${maxPerOrder} tickets per order`);
  lines.sort((a, b) => a.product.sortOrder - b.product.sortOrder);
  return lines;
}

export async function createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
  const sql = db();
  const { HOLD_MINUTES, MAX_PASSES_PER_ORDER } = env();
  const products = await loadProducts(sql);
  const lines = normaliseBasket(input.items, products, MAX_PASSES_PER_ORDER);
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  const phone = input.phone?.trim() || null;

  // Server-side price: never trust a total sent by the browser.
  const totalKobo = lines.reduce((sum, l) => sum + l.product.priceKobo * l.quantity, 0);
  const requestHash = sha256Hex(
    JSON.stringify({ lines: lines.map((l) => [l.product.id, l.quantity]), email, fullName, phone }),
  );

  const existing = await findByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.requestHash !== requestHash) throw new IdempotencyConflictError();
    return { ...existing.order, reused: true };
  }

  const titles = new Map(
    (await sql<{ id: string; shortTitle: string }[]>`select id, short_title from screenings`).map((s) => [s.id, s.shortTitle]),
  );

  try {
    return await sql.begin(async (tx) => {
      const [order] = await tx<CreatedOrder[]>`
        insert into orders (reference, idempotency_key, request_hash, email, full_name, phone,
                            total_kobo, provider, hold_expires_at)
        values (${newOrderReference()}, ${input.idempotencyKey}, ${requestHash}, ${email}, ${fullName}, ${phone},
                ${totalKobo}, ${input.provider}, now() + make_interval(mins => ${HOLD_MINUTES}))
        returning id, reference, total_kobo, email, full_name, phone, provider, status, authorization_url, hold_expires_at`;

      const needs: SeatNeed[] = [];
      for (const line of lines) {
        for (let i = 0; i < line.quantity; i++) {
          const [pass] = await tx<{ id: string }[]>`
            insert into passes (order_id, product_id, code, unit_price_kobo)
            values (${order.id}, ${line.product.id}, ${newPassCode()}, ${line.product.priceKobo})
            returning id`;
          for (const screeningId of line.product.screeningIds) needs.push({ passId: pass.id, screeningId });
        }
      }

      await claimSeats(tx, order.id, needs, titles, HOLD_MINUTES);
      log("info", "order.held", { orderId: order.id, reference: order.reference, totalKobo, seats: needs.length });
      return { ...order, reused: false };
    });
  } catch (err) {
    // Two identical requests raced on the same idempotency key: return the winner.
    if (isUniqueViolation(err, "orders_idempotency_key_key")) {
      const winner = await findByIdempotencyKey(input.idempotencyKey);
      if (winner && winner.requestHash === requestHash) return { ...winner.order, reused: true };
      throw new IdempotencyConflictError();
    }
    throw err;
  }
}

async function findByIdempotencyKey(key: string) {
  const [row] = await db()<(CreatedOrder & { requestHash: string })[]>`
    select id, reference, total_kobo, email, full_name, phone, provider, status, authorization_url,
           hold_expires_at, request_hash
      from orders where idempotency_key = ${key}`;
  if (!row) return null;
  const { requestHash, ...order } = row;
  return { requestHash, order: { ...order, reused: true } };
}

export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = err as { code?: string; constraint_name?: string };
  return e?.code === "23505" && (!constraint || e.constraint_name === constraint);
}

export async function saveAuthorizationUrl(orderId: string, url: string) {
  await db()`update orders set authorization_url = ${url} where id = ${orderId}`;
}

// ---------------------------------------------------------------------------
// Release (payment could not start, or hold expired without payment)
// ---------------------------------------------------------------------------

export async function releaseOrder(orderId: string, status: "failed" | "expired", note?: string): Promise<boolean> {
  return db().begin(async (tx) => {
    const [order] = await tx<{ status: string }[]>`select status from orders where id = ${orderId} for update`;
    if (!order || order.status !== "pending") return false;
    await tx`
      update seats set status = 'available', order_id = null, pass_id = null, hold_expires_at = null
       where order_id = ${orderId} and status = 'held'`;
    await tx`update orders set status = ${status}, note = coalesce(${note ?? null}, note) where id = ${orderId}`;
    log("info", `order.${status}`, { orderId, note });
    return true;
  });
}

// ---------------------------------------------------------------------------
// Finalize (ONLY after the provider verified the payment)
// ---------------------------------------------------------------------------

export type FinalizeResult =
  | { outcome: "paid"; reclaimed: number }
  | { outcome: "already_final"; status: string }
  | { outcome: "needs_refund"; reason: string };

/**
 * Turns a verified payment into sold seats, atomically:
 *   1. lock the order row (serialises webhook + redirect + sweeper racing)
 *   2. lock the order's seats that are still held
 *   3. if a hold had expired and a seat was taken by someone else, try to
 *      claim a replacement seat for that exact pass + film
 *   4. if a replacement is impossible (film sold out), roll the seats back
 *      and mark the order for refund — a half-sold double is never committed
 *   5. mark the order paid, seats sold, and queue the ticket email in the
 *      same transaction (transactional outbox)
 */
export async function finalizeOrder(
  orderId: string,
  payment: { providerTxnId: string | null; amountKobo: number },
): Promise<FinalizeResult> {
  const sql = db();
  const titles = new Map(
    (await sql<{ id: string; shortTitle: string }[]>`select id, short_title from screenings`).map((s) => [s.id, s.shortTitle]),
  );

  return sql.begin(async (tx) => {
    const [order] = await tx<{ status: string }[]>`select status from orders where id = ${orderId} for update`;
    if (!order) throw new Error(`order ${orderId} not found`);
    if (order.status !== "pending" && order.status !== "expired") {
      return { outcome: "already_final", status: order.status } as const;
    }

    // Every (pass, film) pair this order needs.
    const required = await tx<SeatNeed[]>`
      select p.id as pass_id, ps.screening_id
        from passes p
        join product_screenings ps on ps.product_id = p.product_id
       where p.order_id = ${orderId}
       order by ps.screening_id, p.id`;

    // Seats still held by this order (expired or not — nobody else took them).
    const held = await tx<{ passId: string; screeningId: string }[]>`
      select pass_id, screening_id from seats
       where order_id = ${orderId} and status = 'held'
       order by screening_id, id
       for update`;
    const have = new Set(held.map((s) => `${s.passId}:${s.screeningId}`));
    const missing = required.filter((r) => !have.has(`${r.passId}:${r.screeningId}`));

    if (missing.length > 0) {
      try {
        await tx.savepoint(async (sp) => {
          await claimSeats(sp as unknown as Tx, orderId, missing, titles, 1);
        });
      } catch (err) {
        if (!(err instanceof SoldOutError)) throw err;
        await tx`
          update seats set status = 'available', order_id = null, pass_id = null, hold_expires_at = null
           where order_id = ${orderId} and status = 'held'`;
        const reason = `Paid after hold expired and ${err.screeningTitle} sold out`;
        await tx`
          update orders set status = 'refund_pending', provider_txn_id = ${payment.providerTxnId},
                 paid_amount_kobo = ${payment.amountKobo}, note = ${reason}
           where id = ${orderId}`;
        await tx`insert into email_outbox (order_id, kind) values (${orderId}, 'refund') on conflict do nothing`;
        log("warn", "order.late_payment_unfulfillable", { orderId, reason });
        return { outcome: "needs_refund", reason } as const;
      }
    }

    await tx`
      update orders set status = 'paid', paid_at = now(), provider_txn_id = ${payment.providerTxnId},
             paid_amount_kobo = ${payment.amountKobo}
       where id = ${orderId}`;
    const sold = await tx`
      update seats set status = 'sold', hold_expires_at = null
       where order_id = ${orderId} and status = 'held'
       returning id`;
    if (sold.length !== required.length) {
      // Defensive: should be impossible after the checks above. Abort everything.
      throw new Error(`order ${orderId}: expected ${required.length} seats, selling ${sold.length}`);
    }
    await tx`insert into email_outbox (order_id, kind) values (${orderId}, 'tickets') on conflict do nothing`;
    log("info", "order.paid", { orderId, seats: sold.length, reclaimed: missing.length });
    return { outcome: "paid", reclaimed: missing.length } as const;
  });
}

/** Marks a received payment that must not be fulfilled (e.g. wrong amount). */
export async function markRefundPending(
  orderId: string,
  payment: { providerTxnId: string | null; amountKobo: number },
  reason: string,
) {
  await db().begin(async (tx) => {
    const [order] = await tx<{ status: string }[]>`select status from orders where id = ${orderId} for update`;
    if (!order || (order.status !== "pending" && order.status !== "expired")) return;
    await tx`
      update seats set status = 'available', order_id = null, pass_id = null, hold_expires_at = null
       where order_id = ${orderId} and status = 'held'`;
    await tx`
      update orders set status = 'refund_pending', provider_txn_id = ${payment.providerTxnId},
             paid_amount_kobo = ${payment.amountKobo}, note = ${reason}
       where id = ${orderId}`;
    await tx`insert into email_outbox (order_id, kind) values (${orderId}, 'refund') on conflict do nothing`;
  });
  log("warn", "order.refund_pending", { orderId, reason });
}
