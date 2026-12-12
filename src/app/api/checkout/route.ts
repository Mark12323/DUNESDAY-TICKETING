import { z } from "zod";
import { orderAccessToken } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";
import { clientIp, errorJson, handler, isSameOrigin, json, rateLimit } from "@/lib/server/http";
import {
  CheckoutInputError,
  IdempotencyConflictError,
  SoldOutError,
  createOrder,
  releaseOrder,
  saveAuthorizationUrl,
} from "@/lib/server/inventory";
import { log } from "@/lib/server/log";
import { orderLink } from "@/lib/server/orders";
import { activeProvider, getProvider } from "@/lib/server/payments";
import { verifyTurnstile } from "@/lib/server/turnstile";

const qty = z.number().int().min(0).max(10);

const Body = z.object({
  items: z.object({ double: qty.optional(), dune: qty.optional(), doom: qty.optional(), doomsday_lite: qty.optional() }).strict(),
  fullName: z.string().trim().min(2, "Enter your full name").max(120),
  email: z.string().trim().email("Enter a valid email address").max(200),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
  idempotencyKey: z.string().uuid(),
  turnstileToken: z.string().max(4096).optional(),
});

export const POST = handler("checkout", async (req: Request) => {
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");

  const { SALES_OPEN, SALES_CLOSE_AT } = env();
  if (SALES_OPEN !== "true" || (SALES_CLOSE_AT && Date.now() >= Date.parse(SALES_CLOSE_AT))) {
    return errorJson(403, "sales_closed", "Ticket sales are closed.");
  }

  const ip = clientIp(req);
  if (!(await rateLimit(`checkout:${ip}`, 12, 60))) {
    return errorJson(429, "rate_limited", "Too many attempts. Please wait a minute and try again.");
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return errorJson(400, "invalid_input", parsed.error.issues[0]?.message ?? "Invalid request");
  }
  const body = parsed.data;

  if (!(await verifyTurnstile(body.turnstileToken, ip))) {
    return errorJson(400, "bot_check_failed", "Please complete the security check and try again.");
  }

  const provider = activeProvider();
  let order;
  try {
    order = await createOrder({
      items: body.items as Record<string, number>,
      email: body.email,
      fullName: body.fullName,
      phone: body.phone || null,
      idempotencyKey: body.idempotencyKey,
      provider: provider.name,
    });
  } catch (err) {
    if (err instanceof SoldOutError) {
      return errorJson(409, "sold_out", err.available === 0
        ? `${err.screeningTitle} is sold out.`
        : `Only ${err.available} ${err.screeningTitle} seat${err.available === 1 ? "" : "s"} left right now.`,
        { screeningId: err.screeningId, available: err.available });
    }
    if (err instanceof CheckoutInputError) return errorJson(400, "invalid_input", err.message);
    if (err instanceof IdempotencyConflictError) return errorJson(409, "idempotency_conflict", err.message);
    throw err;
  }

  const token = orderAccessToken(order.id);

  // Retried request (double click / refresh): hand back the same checkout.
  if (order.reused) {
    if (order.status === "pending" && order.authorizationUrl) {
      return json({ orderId: order.id, token, reference: order.reference, authorizationUrl: order.authorizationUrl });
    }
    return json({ orderId: order.id, token, reference: order.reference, redirect: orderLink(order.id) });
  }

  try {
    const { authorizationUrl } = await getProvider(order.provider).initialize({
      reference: order.reference,
      amountKobo: order.totalKobo,
      email: order.email,
      fullName: order.fullName,
      phone: order.phone,
      callbackUrl: orderLink(order.id),
      description: `DUNESDAY ${order.reference}`,
    });
    await saveAuthorizationUrl(order.id, authorizationUrl);
    return json({
      orderId: order.id,
      token,
      reference: order.reference,
      authorizationUrl,
      holdExpiresAt: order.holdExpiresAt,
      totalKobo: order.totalKobo,
    });
  } catch (err) {
    log("error", "checkout.provider_init_failed", { orderId: order.id, err });
    await releaseOrder(order.id, "failed", "payment provider could not start checkout");
    return errorJson(502, "provider_unavailable", "We couldn't reach the payment provider. Your seats were released — please try again.");
  }
});
