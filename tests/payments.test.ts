import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/server/db";
import { checkIn } from "@/lib/server/checkin";
import { parsePassQrPayload, passQrPayload } from "@/lib/server/crypto";
import { createOrder, IdempotencyConflictError } from "@/lib/server/inventory";
import { confirmOrderPayment } from "@/lib/server/payments/confirm";
import { handleWebhook } from "@/lib/server/webhooks";
import { initMock, order, resetInventory, setMockPaid } from "./helpers";

beforeEach(resetInventory);
afterEach(() => vi.unstubAllGlobals());
afterAll(() => db().end());

const PAYSTACK_KEY = process.env.PAYSTACK_SECRET_KEY!;

function paystackWebhook(body: object, signWith = PAYSTACK_KEY) {
  const raw = JSON.stringify(body);
  const sig = createHmac("sha512", signWith).update(raw).digest("hex");
  return new Request("http://localhost:3000/api/webhooks/paystack", {
    method: "POST",
    headers: { "content-type": "application/json", "x-paystack-signature": sig },
    body: raw,
  });
}

/** Fakes Paystack's verify API with whatever transaction state we want. */
function stubPaystackVerify(data: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    if (String(url).includes("/transaction/verify/")) {
      return new Response(JSON.stringify({ status: true, message: "Verification successful", data }), { status: 200 });
    }
    if (String(url).includes("/refund")) {
      return new Response(JSON.stringify({ status: true, message: "Refund queued" }), { status: 200 });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  return calls;
}

async function status(orderId: string) {
  const [o] = await db()`select status from orders where id = ${orderId}`;
  return o.status as string;
}

describe("payment confirmation (mock provider)", () => {
  it("issues tickets and sends the email only after the provider confirms", async () => {
    const o = await order({ double: 1, doom: 1 });
    await initMock(o.reference, o.totalKobo);

    expect(await confirmOrderPayment(o.reference, "return")).toBe("pending");
    expect(await status(o.id)).toBe("pending");
    const [{ n: none }] = await db()`select count(*)::int as n from email_outbox where order_id = ${o.id}`;
    expect(none).toBe(0);

    await setMockPaid(o.reference);
    expect(await confirmOrderPayment(o.reference, "webhook")).toBe("paid");
    expect(await confirmOrderPayment(o.reference, "return")).toBe("already_final");

    const [mail] = await db()`select status from email_outbox where order_id = ${o.id} and kind = 'tickets'`;
    expect(mail.status).toBe("sent");
  });

  it("refuses to fulfil when the amount paid does not match, and refunds", async () => {
    const o = await order({ double: 2 });
    await initMock(o.reference, o.totalKobo);
    await setMockPaid(o.reference, 100); // paid ₦1
    expect(await confirmOrderPayment(o.reference, "webhook")).toBe("refund_pending");
    expect(await status(o.id)).toBe("refunded"); // mock refund succeeds
    const [{ n }] = await db()`select count(*)::int as n from seats where order_id = ${o.id}`;
    expect(n).toBe(0);
    const kinds = await db()`select kind from email_outbox where order_id = ${o.id}`;
    expect(kinds.map((k) => k.kind)).toEqual(["refund"]);
  });
});

describe("Paystack webhooks", () => {
  it("rejects a forged webhook (bad signature) without touching the order", async () => {
    const o = await order({ dune: 1 }, "paystack");
    const res = await handleWebhook("paystack", paystackWebhook({ event: "charge.success", data: { id: 1, reference: o.reference } }, "wrong-key"));
    expect(res.status).toBe(401);
    expect(await status(o.id)).toBe("pending");
  });

  it("does not trust the webhook body: a signed 'success' that the verify API denies issues nothing", async () => {
    const o = await order({ dune: 1 }, "paystack");
    stubPaystackVerify({ status: "abandoned", reference: o.reference, amount: o.totalKobo, currency: "NGN", id: 9 });
    const res = await handleWebhook("paystack", paystackWebhook({ event: "charge.success", data: { id: 9, reference: o.reference } }));
    expect(res.status).toBe(200);
    expect(await status(o.id)).toBe("pending");
  });

  it("verified webhook marks paid; duplicate deliveries are ignored", async () => {
    const o = await order({ double: 1 }, "paystack");
    const calls = stubPaystackVerify({ status: "success", reference: o.reference, amount: o.totalKobo, currency: "NGN", id: 777 });
    const body = { event: "charge.success", data: { id: 777, reference: o.reference } };
    expect((await handleWebhook("paystack", paystackWebhook(body))).status).toBe(200);
    expect(await status(o.id)).toBe("paid");
    const dup = await handleWebhook("paystack", paystackWebhook(body));
    expect(await dup.json()).toMatchObject({ duplicate: true });
    expect(calls.filter((c) => c.includes("/verify/"))).toHaveLength(1);
    const [{ n }] = await db()`select count(*)::int as n from payment_events`;
    expect(n).toBe(1);
  });

  it("verifies the newer Paystack-Signature header with a 5 minute window", async () => {
    const { verifyPaystackSignature } = await import("@/lib/server/payments/paystack");
    process.env.PAYSTACK_WEBHOOK_SECRET = "whsec_test_signing_secret";
    // env() is cached, so set it on the cached object for this test.
    const { env } = await import("@/lib/server/env");
    (env() as { PAYSTACK_WEBHOOK_SECRET?: string }).PAYSTACK_WEBHOOK_SECRET = "whsec_test_signing_secret";
    try {
      const raw = '{"event":"charge.success"}';
      const t = Math.floor(Date.now() / 1000);
      const sig = createHmac("sha512", "whsec_test_signing_secret").update(`${t}.${raw}`).digest("hex");
      const ok = new Headers({ "paystack-signature": `t=${t},v1=whk_1:${sig}` });
      expect(verifyPaystackSignature(raw, ok)).toBe(true);
      expect(verifyPaystackSignature(raw, ok, t + 301)).toBe(false); // replay outside window
      expect(verifyPaystackSignature(raw + " ", ok)).toBe(false); // tampered body
      const legacyOnly = new Headers({ "x-paystack-signature": createHmac("sha512", PAYSTACK_KEY).update(raw).digest("hex") });
      expect(verifyPaystackSignature(raw, legacyOnly)).toBe(false); // signing secret set ⇒ new header required
    } finally {
      (env() as { PAYSTACK_WEBHOOK_SECRET?: string }).PAYSTACK_WEBHOOK_SECRET = undefined;
    }
  });
});

describe("Flutterwave webhooks", () => {
  it("requires the verif-hash and confirms through the verify API", async () => {
    const o = await order({ doom: 2 }, "flutterwave");
    const raw = JSON.stringify({ event: "charge.completed", data: { id: 55, tx_ref: o.reference, status: "successful" } });
    const bad = new Request("http://x/api/webhooks/flutterwave", { method: "POST", headers: { "verif-hash": "nope" }, body: raw });
    expect((await handleWebhook("flutterwave", bad)).status).toBe(401);

    vi.stubGlobal("fetch", async (url: string) => {
      expect(String(url)).toContain(`verify_by_reference?tx_ref=${o.reference}`);
      return new Response(
        JSON.stringify({ status: "success", data: { status: "successful", tx_ref: o.reference, amount: o.totalKobo / 100, currency: "NGN", id: 55 } }),
        { status: 200 },
      );
    });
    const good = new Request("http://x/api/webhooks/flutterwave", {
      method: "POST",
      headers: { "verif-hash": process.env.FLUTTERWAVE_WEBHOOK_HASH! },
      body: raw,
    });
    expect((await handleWebhook("flutterwave", good)).status).toBe(200);
    expect(await status(o.id)).toBe("paid");
  });
});

describe("idempotent checkout", () => {
  it("double-clicks create one order; reusing a key for a different basket is refused", async () => {
    const key = randomUUID();
    const input = { items: { double: 2 }, email: "same@example.com", fullName: "Same Person", phone: null, idempotencyKey: key, provider: "mock" as const };
    const results = await Promise.all(Array.from({ length: 8 }, () => createOrder(input)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    const [{ n }] = await db()`select count(*)::int as n from seats where status = 'held'`;
    expect(n).toBe(4); // 2 doubles × 2 films, held once
    await expect(createOrder({ ...input, items: { double: 1 } })).rejects.toBeInstanceOf(IdempotencyConflictError);
  });
});

describe("door check-in", () => {
  async function paidPasses(items: Record<string, number>) {
    const o = await order(items);
    await initMock(o.reference, o.totalKobo);
    await setMockPaid(o.reference);
    await confirmOrderPayment(o.reference, "webhook");
    return db()<{ id: string; productId: string; code: string }[]>`select id, product_id, code from passes where order_id = ${o.id} order by product_id`;
  }

  it("a double pass works once per film; a single only at its own film", async () => {
    const passes = await paidPasses({ double: 1, dune: 1 });
    const double = passes.find((p) => p.productId === "double")!;
    const single = passes.find((p) => p.productId === "dune")!;

    expect((await checkIn({ id: double.id }, "dune", "t")).ok).toBe(true);
    expect(await checkIn({ id: double.id }, "dune", "t")).toMatchObject({ ok: false, reason: "already_used" });
    expect((await checkIn({ id: double.id }, "doom", "t")).ok).toBe(true);
    expect(await checkIn({ id: single.id }, "doom", "t")).toMatchObject({ ok: false, reason: "wrong_film" });
    expect((await checkIn({ code: single.code.toLowerCase() }, "dune", "t")).ok).toBe(true);
  });

  it("two scanners scanning the same QR at the same instant admit exactly one person", async () => {
    const [p] = await paidPasses({ doom: 1 });
    const results = await Promise.all(Array.from({ length: 6 }, () => checkIn({ id: p.id }, "doom", "t")));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("unpaid tickets are refused and QR signatures cannot be forged", async () => {
    const o = await order({ dune: 1 });
    const [p] = await db()`select id from passes where order_id = ${o.id}`;
    expect(await checkIn({ id: p.id }, "dune", "t")).toMatchObject({ ok: false, reason: "not_paid" });
    const real = passQrPayload(p.id);
    expect(parsePassQrPayload(real)).toBe(p.id);
    expect(parsePassQrPayload(real.slice(0, -2) + "xx")).toBeNull();
    expect(parsePassQrPayload(`DNS1.${randomUUID()}.${real.split(".")[2]}`)).toBeNull();
  });
});
