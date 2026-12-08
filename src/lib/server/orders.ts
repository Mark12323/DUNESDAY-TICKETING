import "server-only";
import { db } from "./db";
import { env } from "./env";
import { orderAccessToken, passSignature } from "./crypto";

export type TicketView = {
  passId: string;
  code: string;
  productId: string;
  productName: string;
  films: { id: string; title: string; shortTitle: string; status: string; checkedInAt: Date | null }[];
  qrUrl: string;
};

export type OrderView = {
  id: string;
  reference: string;
  status: string;
  email: string;
  fullName: string;
  totalKobo: number;
  provider: string;
  holdExpiresAt: Date;
  paidAt: Date | null;
  authorizationUrl: string | null;
  lastVerifiedAt: Date | null;
  lines: { productId: string; productName: string; quantity: number; unitPriceKobo: number }[];
  /** Only populated for paid orders. */
  tickets: TicketView[];
};

export function orderLink(orderId: string): string {
  const url = new URL(`/order/${orderId}`, env().APP_URL);
  url.searchParams.set("t", orderAccessToken(orderId));
  return url.toString();
}

export function ticketQrUrl(passId: string): string {
  const url = new URL(`/api/tickets/${passId}/qr`, env().APP_URL);
  url.searchParams.set("s", passSignature(passId));
  return url.toString();
}

export async function getOrderView(orderId: string): Promise<OrderView | null> {
  const sql = db();
  const [order] = await sql<Omit<OrderView, "lines" | "tickets">[]>`
    select id, reference, status, email, full_name, total_kobo, provider, hold_expires_at, paid_at,
           authorization_url, last_verified_at
      from orders where id = ${orderId}`;
  if (!order) return null;

  const lines = await sql<OrderView["lines"]>`
    select p.product_id, pr.name as product_name, count(*)::int as quantity, p.unit_price_kobo
      from passes p join products pr on pr.id = p.product_id
     where p.order_id = ${orderId}
     group by p.product_id, pr.name, pr.sort_order, p.unit_price_kobo
     order by pr.sort_order`;

  let tickets: TicketView[] = [];
  if (order.status === "paid") {
    const rows = await sql<
      { passId: string; code: string; productId: string; productName: string; screeningId: string; title: string; shortTitle: string; status: string; checkedInAt: Date | null }[]
    >`
      select p.id as pass_id, p.code, p.product_id, pr.name as product_name,
             sc.id as screening_id, sc.title, sc.short_title, s.status, s.checked_in_at
        from passes p
        join products pr on pr.id = p.product_id
        join seats s on s.pass_id = p.id and s.status in ('sold', 'checked_in')
        join screenings sc on sc.id = s.screening_id
       where p.order_id = ${orderId}
       order by pr.sort_order, p.created_at, p.id, sc.sort_order`;
    const byPass = new Map<string, TicketView>();
    for (const r of rows) {
      let t = byPass.get(r.passId);
      if (!t) {
        t = { passId: r.passId, code: r.code, productId: r.productId, productName: r.productName, films: [], qrUrl: ticketQrUrl(r.passId) };
        byPass.set(r.passId, t);
      }
      t.films.push({ id: r.screeningId, title: r.title, shortTitle: r.shortTitle, status: r.status, checkedInAt: r.checkedInAt });
    }
    tickets = [...byPass.values()];
  }
  return { ...order, lines, tickets };
}
