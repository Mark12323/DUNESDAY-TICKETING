import "server-only";
import { db } from "./db";
import { log } from "./log";

export type CheckInResult =
  | { ok: true; code: string; productName: string; holder: string; film: string; seat: string }
  | { ok: false; reason: "not_found" | "wrong_film" | "already_used" | "not_paid"; message: string; detail?: Record<string, unknown> };

/**
 * Admits one pass to one film. The conditional UPDATE (status = 'sold') is the
 * lock: if two door staff scan the same QR at the same moment, exactly one
 * UPDATE matches and the other sees "already used".
 */
export async function checkIn(pass: { id?: string; code?: string }, screeningId: string, actor: string): Promise<CheckInResult> {
  const sql = db();
  const [p] = await sql<{ id: string; code: string; productName: string; holder: string; orderStatus: string }[]>`
    select p.id, p.code, pr.name as product_name, o.full_name as holder, o.status as order_status
      from passes p join products pr on pr.id = p.product_id join orders o on o.id = p.order_id
     where ${pass.id ? sql`p.id = ${pass.id}` : sql`p.code = ${(pass.code ?? "").trim().toUpperCase()}`}`;
  if (!p) return { ok: false, reason: "not_found", message: "Ticket not found." };
  if (p.orderStatus !== "paid") return { ok: false, reason: "not_paid", message: "This ticket was never paid for." };

  const [admitted] = await sql<{ label: string; title: string }[]>`
    update seats s set status = 'checked_in', checked_in_at = now()
      from screenings sc
     where s.pass_id = ${p.id} and s.screening_id = ${screeningId} and s.status = 'sold' and sc.id = s.screening_id
    returning s.label, sc.short_title as title`;
  if (admitted) {
    log("info", "checkin.ok", { passId: p.id, screeningId, actor });
    return { ok: true, code: p.code, productName: p.productName, holder: p.holder, film: admitted.title, seat: admitted.label };
  }

  const [seat] = await sql<{ status: string; checkedInAt: Date | null }[]>`
    select status, checked_in_at from seats where pass_id = ${p.id} and screening_id = ${screeningId}`;
  if (!seat) {
    return { ok: false, reason: "wrong_film", message: `${p.productName} ticket — not valid for this film.`, detail: { code: p.code } };
  }
  return {
    ok: false,
    reason: "already_used",
    message: "Already checked in.",
    detail: { code: p.code, holder: p.holder, at: seat.checkedInAt },
  };
}
