import { isUuid, verifyOrderAccessToken } from "@/lib/server/crypto";
import { clientIp, errorJson, handler, json, rateLimit } from "@/lib/server/http";
import { log } from "@/lib/server/log";
import { getOrderView } from "@/lib/server/orders";
import { confirmOrderPayment } from "@/lib/server/payments/confirm";

/**
 * Order status for the customer's order page. Requires the access token from
 * the order link. While the order is pending it re-checks with the payment
 * provider (at most every 4s per order) so tickets appear even if the
 * webhook is slow — but only the provider's answer can mark it paid.
 */
export const GET = handler("order", async (req: Request, ctx: RouteContext<"/api/orders/[id]">) => {
  const { id } = await ctx.params;
  const token = new URL(req.url).searchParams.get("t");
  if (!isUuid(id) || !verifyOrderAccessToken(id, token)) return errorJson(404, "not_found", "Order not found");

  let order = await getOrderView(id);
  if (!order) return errorJson(404, "not_found", "Order not found");

  const recentlyChecked = order.lastVerifiedAt && Date.now() - order.lastVerifiedAt.getTime() < 4000;
  if ((order.status === "pending" || order.status === "expired") && !recentlyChecked && (await rateLimit(`order-poll:${clientIp(req)}`, 60, 60))) {
    try {
      const outcome = await confirmOrderPayment(order.reference, "return");
      if (outcome !== "pending") order = (await getOrderView(id))!;
    } catch (err) {
      log("warn", "order.confirm_on_view_failed", { orderId: id, err });
    }
  }

  return json({
    id: order.id,
    reference: order.reference,
    status: order.status,
    fullName: order.fullName,
    email: order.email,
    totalKobo: order.totalKobo,
    holdExpiresAt: order.holdExpiresAt,
    paidAt: order.paidAt,
    lines: order.lines,
    authorizationUrl: order.status === "pending" && order.holdExpiresAt.getTime() > Date.now() ? order.authorizationUrl : null,
    tickets: order.tickets.map((t) => ({
      passId: t.passId,
      code: t.code,
      productName: t.productName,
      films: t.films.map((f) => ({ id: f.id, title: f.title, shortTitle: f.shortTitle, checkedIn: f.status === "checked_in" })),
      qrUrl: t.qrUrl,
    })),
  });
});
