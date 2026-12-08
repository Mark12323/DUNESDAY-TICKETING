import { z } from "zod";
import { hasRole } from "@/lib/server/auth";
import { isUuid } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { processOutbox } from "@/lib/server/email/outbox";
import { audit, errorJson, handler, isSameOrigin, json } from "@/lib/server/http";
import { orderLink } from "@/lib/server/orders";
import { attemptRefund, confirmOrderPayment } from "@/lib/server/payments/confirm";

const Body = z.object({ action: z.enum(["resend_email", "retry_refund", "reconcile", "copy_link"]) });

export const POST = handler("admin-order-action", async (req: Request, ctx: RouteContext<"/api/admin/orders/[id]">) => {
  if (!hasRole(req, "admin")) return errorJson(401, "unauthorized", "Please sign in");
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  const { id } = await ctx.params;
  if (!isUuid(id)) return errorJson(404, "not_found", "Not found");
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson(400, "invalid_input", "Invalid action");
  const [order] = await db()<{ reference: string; status: string }[]>`select reference, status from orders where id = ${id}`;
  if (!order) return errorJson(404, "not_found", "Not found");

  const { action } = parsed.data;
  await audit("admin", `order.${action}`, { orderId: id });
  switch (action) {
    case "resend_email": {
      if (order.status !== "paid") return errorJson(409, "not_paid", "Tickets can only be sent for paid orders");
      return json(await processOutbox({ orderId: id, force: true }));
    }
    case "retry_refund":
      return json({ refunded: await attemptRefund(id) });
    case "reconcile":
      // Asks the payment provider again. Can only mark paid if the provider confirms.
      return json({ outcome: await confirmOrderPayment(order.reference, "sweep") });
    case "copy_link":
      return json({ link: orderLink(id) });
  }
});
