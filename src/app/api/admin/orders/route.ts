import { hasRole } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { errorJson, handler, json } from "@/lib/server/http";

/** Order search for the box office: by email, name, reference or pass code. */
export const GET = handler("admin-orders", async (req: Request) => {
  if (!hasRole(req, "admin")) return errorJson(401, "unauthorized", "Please sign in");
  const params = new URL(req.url).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 100);
  const STATUSES = ["pending", "paid", "expired", "failed", "refund_pending", "refunded"];
  const status = STATUSES.includes(params.get("status") ?? "") ? params.get("status") : null;
  const sql = db();
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = await sql`
    select o.id, o.reference, o.status, o.full_name, o.email, o.phone, o.total_kobo, o.provider, o.created_at, o.paid_at, o.note,
           (select string_agg(pr.name, ', ' order by pr.sort_order)
              from passes p join products pr on pr.id = p.product_id where p.order_id = o.id) as items,
           (select status from email_outbox e where e.order_id = o.id and e.kind = 'tickets') as email_status
      from orders o
     where (${q} = '' or o.email ilike ${like} or o.full_name ilike ${like} or o.reference ilike ${like}
            or exists (select 1 from passes p where p.order_id = o.id and p.code ilike ${like}))
       and (${status}::order_status is null or o.status = ${status}::order_status)
     order by o.created_at desc
     limit 100`;
  return json(rows);
});
