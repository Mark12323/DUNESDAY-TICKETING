import { z } from "zod";
import { db } from "@/lib/server/db";
import { mockPaymentsAllowed } from "@/lib/server/env";
import { errorJson, handler, isSameOrigin, json } from "@/lib/server/http";
import { confirmOrderPayment } from "@/lib/server/payments/confirm";

const Body = z.object({ reference: z.string().max(40), outcome: z.enum(["success", "failed"]) });

/** Test-mode "gateway": only exists when ALLOW_MOCK_PAYMENTS=true (never on Vercel production). */
export const POST = handler("mock-pay", async (req: Request) => {
  if (!mockPaymentsAllowed()) return errorJson(404, "not_found", "Not found");
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson(400, "invalid_input", "Invalid request");
  const { reference, outcome } = parsed.data;
  const updated = await db()`
    update mock_payments set status = ${outcome} where reference = ${reference} and status = 'pending' returning reference`;
  if (updated.length === 0) return errorJson(409, "already_processed", "This test payment was already completed");
  // Simulates the provider's webhook arriving.
  const result = await confirmOrderPayment(reference, "mock");
  return json({ ok: true, result });
});
