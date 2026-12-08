import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/server/db";
import { SoldOutError, finalizeOrder, type Basket } from "@/lib/server/inventory";
import { brokenPasses, order, resetInventory, seatCounts } from "./helpers";

const CAP = 206;

beforeEach(resetInventory);
afterAll(() => db().end());

function count(rows: Awaited<ReturnType<typeof seatCounts>>, screening: string, status: string) {
  return rows.find((r) => r.screeningId === screening && r.status === status)?.n ?? 0;
}

describe("capacity and atomic claims under load", () => {
  it("1,000 simultaneous double-ticket buyers: exactly 206 get seats, nobody shares one", async () => {
    const results = await Promise.allSettled(Array.from({ length: 1000 }, () => order({ double: 1 })));
    const ok = results.filter((r) => r.status === "fulfilled");
    const soldOut = results.filter((r) => r.status === "rejected" && r.reason instanceof SoldOutError);
    const otherErrors = results.filter((r) => r.status === "rejected" && !(r.reason instanceof SoldOutError));

    expect(otherErrors).toHaveLength(0);
    expect(ok).toHaveLength(CAP);
    expect(soldOut).toHaveLength(1000 - CAP);

    const rows = await seatCounts();
    expect(count(rows, "dune", "held")).toBe(CAP);
    expect(count(rows, "doom", "held")).toBe(CAP);

    // Each seat belongs to exactly one pass, each double pass owns one Dune + one Doom seat.
    const [dupes] = await db()`select count(*)::int as n from (select pass_id, screening_id from seats where pass_id is not null group by 1, 2 having count(*) > 1) x`;
    expect(dupes.n).toBe(0);
    expect(await brokenPasses()).toHaveLength(0);
  });

  it("1,500 random mixed baskets at once never exceed 206 per film and never split a double", async () => {
    const baskets: Basket[] = Array.from({ length: 1500 }, (_, i): Basket => {
      const r = (i * 7919) % 10;
      if (r < 4) return { double: 1 + (i % 2) };
      if (r < 6) return { dune: 1 + (i % 4) };
      if (r < 8) return { doom: 1 + (i % 3) };
      return { double: 1, dune: 1, doom: 1 + (i % 2) };
    });
    const results = await Promise.allSettled(baskets.map((b) => order(b)));
    const unexpected = results.filter((r) => r.status === "rejected" && !(r.reason instanceof SoldOutError));
    expect(unexpected).toHaveLength(0);

    const rows = await seatCounts();
    const duneHeld = count(rows, "dune", "held");
    const doomHeld = count(rows, "doom", "held");
    expect(duneHeld).toBeLessThanOrEqual(CAP);
    expect(doomHeld).toBeLessThanOrEqual(CAP);
    expect(await brokenPasses()).toHaveLength(0);

    // Seats held must equal what the successful baskets asked for.
    let wantDune = 0;
    let wantDoom = 0;
    results.forEach((r, i) => {
      if (r.status !== "fulfilled") return;
      const b = baskets[i];
      wantDune += (b.double ?? 0) + (b.dune ?? 0);
      wantDoom += (b.double ?? 0) + (b.doom ?? 0);
    });
    expect(duneHeld).toBe(wantDune);
    expect(doomHeld).toBe(wantDoom);
  });

  it("a double fails cleanly when one film is full, without holding the other film's seat", async () => {
    // Fill Doom completely with singles.
    for (let i = 0; i < CAP / 2; i++) await order({ doom: 2 });
    await expect(order({ double: 1 })).rejects.toBeInstanceOf(SoldOutError);
    const rows = await seatCounts();
    expect(count(rows, "dune", "held")).toBe(0); // no orphaned Dune hold
    expect(count(rows, "dune", "available")).toBe(CAP);
    // Dune-only tickets are still on sale.
    await expect(order({ dune: 1 })).resolves.toBeTruthy();
  });

  it("an order is all-or-nothing across ticket types", async () => {
    for (let i = 0; i < 103; i++) await order({ dune: 2 }); // Dune full
    await expect(order({ doom: 2, double: 1 })).rejects.toBeInstanceOf(SoldOutError);
    const rows = await seatCounts();
    expect(count(rows, "doom", "held")).toBe(0);
  });

  it("enforces the per-order maximum of 4 tickets", async () => {
    await expect(order({ double: 3, dune: 2 })).rejects.toThrow(/at most 4/);
    await expect(order({ double: 4 })).resolves.toBeTruthy();
  });

  it("expired holds are reclaimed by new buyers", async () => {
    for (let i = 0; i < CAP / 2; i++) await order({ double: 2 });
    await expect(order({ double: 1 })).rejects.toBeInstanceOf(SoldOutError);
    await db()`update seats set hold_expires_at = now() - interval '1 minute' where label in ('DUNE-001', 'DOOM-001')`;
    await expect(order({ double: 1 })).resolves.toBeTruthy();
  });
});

describe("database guards (even buggy code cannot break these)", () => {
  it("refuses a 207th seat for a film", async () => {
    await expect(db()`insert into seats (screening_id, label) values ('dune', 'DUNE-207')`).rejects.toThrow(/capacity/);
  });

  it("refuses to mark a seat sold when the order is not paid", async () => {
    const o = await order({ dune: 1 });
    await expect(
      db()`update seats set status = 'sold', hold_expires_at = null where order_id = ${o.id}`,
    ).rejects.toThrow(/sold but order/);
  });

  it("refuses to commit a half-sold double", async () => {
    const o = await order({ double: 1 });
    await expect(
      db().begin(async (tx) => {
        await tx`update orders set status = 'paid', paid_at = now() where id = ${o.id}`;
        await tx`update seats set status = 'sold', hold_expires_at = null where order_id = ${o.id} and screening_id = 'dune'`;
        await tx`update seats set status = 'available', order_id = null, pass_id = null, hold_expires_at = null
                  where order_id = ${o.id} and screening_id = 'doom'`;
      }),
    ).rejects.toThrow(/incomplete pass/);
  });

  it("refuses to queue a ticket email for an unpaid order", async () => {
    const o = await order({ dune: 1 });
    await expect(db()`insert into email_outbox (order_id, kind) values (${o.id}, 'tickets')`).rejects.toThrow(/unpaid/);
  });

  it("refuses to attach a Dune seat to a Doom-only pass", async () => {
    const o = await order({ doom: 1 });
    const [p] = await db()`select id from passes where order_id = ${o.id}`;
    await expect(
      db()`update seats set status = 'held', order_id = ${o.id}, pass_id = ${p.id}, hold_expires_at = now() + interval '5 minutes'
            where label = 'DUNE-100'`,
    ).rejects.toThrow(/does not cover this film/);
  });
});

describe("finalize after verified payment", () => {
  it("sells exactly the held seats and queues one ticket email", async () => {
    const o = await order({ double: 1, dune: 1 });
    const r = await finalizeOrder(o.id, { providerTxnId: "tx1", amountKobo: o.totalKobo });
    expect(r.outcome).toBe("paid");
    const again = await finalizeOrder(o.id, { providerTxnId: "tx1", amountKobo: o.totalKobo });
    expect(again.outcome).toBe("already_final");
    const [s] = await db()`select count(*)::int as n from seats where order_id = ${o.id} and status = 'sold'`;
    expect(s.n).toBe(3);
    const mails = await db()`select * from email_outbox where order_id = ${o.id}`;
    expect(mails).toHaveLength(1);
  });

  it("late payment: replaces a seat lost after the hold expired", async () => {
    const a = await order({ double: 1 });
    await db()`update seats set hold_expires_at = now() - interval '1 minute' where order_id = ${a.id}`;
    const b = await order({ dune: 1 }); // takes A's expired Dune seat (lowest id)
    const [{ n: stolen }] = await db()`select count(*)::int as n from seats where order_id = ${b.id} and label = 'DUNE-001'`;
    expect(stolen).toBe(1);

    const r = await finalizeOrder(a.id, { providerTxnId: "late", amountKobo: a.totalKobo });
    expect(r).toEqual({ outcome: "paid", reclaimed: 1 });
    expect(await brokenPasses()).toHaveLength(0);
  });

  it("late payment for a sold-out film is refunded, never half-filled", async () => {
    const a = await order({ double: 1 });
    await db()`update seats set hold_expires_at = now() - interval '1 minute' where order_id = ${a.id}`;
    // Everyone else buys all Dune seats (including A's expired one).
    for (let i = 0; i < CAP / 2; i++) await order({ dune: 2 });
    const r = await finalizeOrder(a.id, { providerTxnId: "late", amountKobo: a.totalKobo });
    expect(r.outcome).toBe("needs_refund");
    const [o] = await db()`select status from orders where id = ${a.id}`;
    expect(o.status).toBe("refund_pending");
    const [held] = await db()`select count(*)::int as n from seats where order_id = ${a.id}`;
    expect(held.n).toBe(0); // A's Doom seat went back on sale
    const mails = await db()`select kind from email_outbox where order_id = ${a.id}`;
    expect(mails.map((m) => m.kind)).toEqual(["refund"]);
  });

  it("concurrent finalize calls (webhook + redirect) sell once", async () => {
    const o = await order({ double: 2 });
    const results = await Promise.all(
      Array.from({ length: 10 }, () => finalizeOrder(o.id, { providerTxnId: "tx", amountKobo: o.totalKobo })),
    );
    expect(results.filter((r) => r.outcome === "paid")).toHaveLength(1);
    expect(results.filter((r) => r.outcome === "already_final")).toHaveLength(9);
  });
});
