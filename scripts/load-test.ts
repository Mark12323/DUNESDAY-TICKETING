/**
 * Fires N simultaneous checkouts at a running server and verifies that the
 * number of successful orders never exceeds the seats that were left.
 *
 * Run against a LOCAL or preview deployment that uses PAYMENT_PROVIDER=mock:
 *   BASE_URL=http://localhost:3000 N=400 npx tsx scripts/load-test.ts
 *
 * (Each request uses a distinct x-real-ip so the per-IP rate limit doesn't
 * hide the race. Vercel overwrites that header, so on Vercel use a local run.)
 */
import { randomUUID } from "node:crypto";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const N = Number(process.env.N ?? 400);
const ITEMS = JSON.parse(process.env.ITEMS ?? '{"double":1}') as Record<string, number>;

type Avail = { screenings: { id: string; available: number }[] };

async function availability(): Promise<Avail> {
  const r = await fetch(`${BASE}/api/availability`, { cache: "no-store" });
  return r.json();
}

async function main() {
  const before = await availability();
  console.log("before:", before.screenings.map((s) => `${s.id}=${s.available}`).join(" "));
  const started = Date.now();
  const results = await Promise.all(
    Array.from({ length: N }, async (_, i) => {
      const r = await fetch(`${BASE}/api/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE, "x-real-ip": `10.9.${i >> 8}.${i & 255}` },
        body: JSON.stringify({
          items: ITEMS,
          fullName: `Load Tester ${i}`,
          email: `load${i}@example.com`,
          idempotencyKey: randomUUID(),
        }),
      });
      const body = await r.json().catch(() => ({}));
      return { status: r.status, error: body.error as string | undefined };
    }),
  );
  const ms = Date.now() - started;
  const tally = results.reduce<Record<string, number>>((acc, r) => {
    const k = r.status === 200 ? "ok" : `${r.status}:${r.error}`;
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
  const after = await availability();
  console.log(`${N} requests in ${ms}ms →`, tally);
  console.log("after: ", after.screenings.map((s) => `${s.id}=${s.available}`).join(" "));

  // Seats each successful order consumed per film.
  const perOrder = { dune: (ITEMS.double ?? 0) + (ITEMS.dune ?? 0), doom: (ITEMS.double ?? 0) + (ITEMS.doom ?? 0) };
  const ok = tally.ok ?? 0;
  let pass = true;
  for (const s of before.screenings) {
    const used = (s.available - (after.screenings.find((a) => a.id === s.id)?.available ?? 0));
    const expected = ok * perOrder[s.id as "dune" | "doom"];
    const check = used === expected && (after.screenings.find((a) => a.id === s.id)?.available ?? 0) >= 0;
    console.log(`${s.id}: ${used} seats taken by ${ok} orders (expected ${expected}) ${check ? "✓" : "✗"}`);
    pass &&= check;
  }
  const maxPossible = Math.min(
    ...before.screenings.map((s) => (perOrder[s.id as "dune" | "doom"] ? Math.floor(s.available / perOrder[s.id as "dune" | "doom"]) : Infinity)),
  );
  console.log(`successful orders: ${ok}, maximum possible: ${maxPossible} ${ok <= maxPossible ? "✓" : "✗ OVERSOLD"}`);
  pass &&= ok <= maxPossible;
  process.exit(pass ? 0 : 1);
}

void main();
