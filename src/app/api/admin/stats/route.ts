import { hasRole } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { errorJson, handler, json } from "@/lib/server/http";
import { getAvailability } from "@/lib/server/inventory";

export const GET = handler("admin-stats", async (req: Request) => {
  if (!hasRole(req, "staff")) return errorJson(401, "unauthorized", "Please sign in");
  const sql = db();
  const availability = await getAvailability();
  const [money] = await sql<{ revenueKobo: number; paidOrders: number; pendingOrders: number; refundPending: number; refunded: number }[]>`
    select coalesce(sum(total_kobo) filter (where status = 'paid'), 0)::bigint as revenue_kobo,
           count(*) filter (where status = 'paid')::int as paid_orders,
           count(*) filter (where status = 'pending')::int as pending_orders,
           count(*) filter (where status = 'refund_pending')::int as refund_pending,
           count(*) filter (where status = 'refunded')::int as refunded
      from orders`;
  const passes = await sql<{ productId: string; name: string; sold: number }[]>`
    select pr.id as product_id, pr.name, count(p.id)::int as sold
      from products pr
      left join passes p on p.product_id = pr.id and exists (select 1 from orders o where o.id = p.order_id and o.status = 'paid')
     group by pr.id order by pr.sort_order`;
  const checkins = await sql<{ screeningId: string; checkedIn: number }[]>`
    select screening_id, count(*) filter (where status = 'checked_in')::int as checked_in from seats group by screening_id`;
  const [emails] = await sql<{ failed: number; pending: number }[]>`
    select count(*) filter (where status = 'failed')::int as failed,
           count(*) filter (where status in ('pending', 'sending'))::int as pending
      from email_outbox`;
  return json({ availability, money, passes, checkins, emails, provider: env().PAYMENT_PROVIDER });
});
