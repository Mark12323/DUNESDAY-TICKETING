import "server-only";
import { formatNaira } from "@/lib/shared/money";
import type { OrderView } from "../orders";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const EVENT_LINE = "Friday 18 December 2026 · Genesis Deluxe Cinemas, Tombia Street, GRA, Port Harcourt";

function shell(title: string, inner: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(title)}</title></head>
<body style="margin:0;background:#1c0b04;font-family:Helvetica,Arial,sans-serif;color:#fdf0d5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1c0b04">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#3a1a0c;border-radius:18px;overflow:hidden">
<tr><td style="background:#c2611f;padding:28px 28px 22px;text-align:center">
  <div style="letter-spacing:14px;font-size:22px;font-weight:300;color:#fdf0d5">DUNESDAY</div>
  <div style="margin-top:6px;font-size:12px;letter-spacing:4px;color:#fbe3b8">12 . 18 . 26</div>
</td></tr>
<tr><td style="padding:28px">${inner}</td></tr>
<tr><td style="padding:18px 28px 26px;font-size:12px;line-height:1.6;color:#d9b48a;border-top:1px solid #5a2b14">
  ${EVENT_LINE}<br>Large popcorn &amp; drink included with every ticket.
</td></tr>
</table></td></tr></table></body></html>`;
}

export function ticketsEmail(order: OrderView, link: string) {
  const first = esc(order.fullName.split(" ")[0] ?? order.fullName);
  const cards = order.tickets
    .map(
      (t, i) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;background:#fdf0d5;border-radius:14px">
<tr><td style="padding:20px;text-align:center;color:#2a1208">
  <div style="font-size:12px;letter-spacing:3px;color:#9a4a16">TICKET ${i + 1} OF ${order.tickets.length}</div>
  <div style="font-size:22px;font-weight:bold;margin:6px 0 2px">${esc(t.productName)}</div>
  <div style="font-size:13px;color:#6b3a1c">${t.films.map((f) => esc(f.title)).join(" + ")}</div>
  <img src="${esc(t.qrUrl)}" width="200" height="200" alt="QR code for ticket ${esc(t.code)}" style="display:block;margin:16px auto;border:0">
  <div style="font-family:Courier,monospace;font-size:16px;letter-spacing:2px">${esc(t.code)}</div>
  ${t.films.length > 1 ? `<div style="font-size:12px;color:#6b3a1c;margin-top:8px">Scanned once at each film.</div>` : ""}
</td></tr></table>`,
    )
    .join("");

  const html = shell(
    "Your DUNESDAY tickets",
    `<p style="font-size:16px;margin:0 0 6px">Hi ${first},</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#f3d9b1">Your payment of <b>${formatNaira(order.totalKobo)}</b> is confirmed (ref ${esc(order.reference)}). Show these QR codes at the door — each person needs their own.</p>
${cards}
<p style="text-align:center;margin:24px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#f5a623;color:#2a1208;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">View tickets online</a></p>`,
  );

  const text = [
    `Hi ${order.fullName},`,
    ``,
    `Your DUNESDAY payment of ${formatNaira(order.totalKobo)} is confirmed (ref ${order.reference}).`,
    ``,
    ...order.tickets.map((t, i) => `Ticket ${i + 1}: ${t.productName} (${t.films.map((f) => f.title).join(" + ")}) — code ${t.code}`),
    ``,
    `View your QR codes: ${link}`,
    ``,
    EVENT_LINE,
  ].join("\n");

  return { subject: `Your DUNESDAY tickets (${order.tickets.length}) — ${order.reference}`, html, text };
}

export function refundEmail(order: OrderView & { note?: string | null }, link: string) {
  const html = shell(
    "About your DUNESDAY order",
    `<p style="font-size:16px;margin:0 0 12px">Hi ${esc(order.fullName.split(" ")[0] ?? "")},</p>
<p style="font-size:15px;line-height:1.6;color:#f3d9b1">We received your payment for order ${esc(order.reference)}, but we couldn't issue your tickets — your payment arrived after your seat hold ended and the film had sold out in the meantime.</p>
<p style="font-size:15px;line-height:1.6;color:#f3d9b1">We've started a full refund of <b>${formatNaira(order.totalKobo)}</b> to your original payment method. Banks usually take 3–10 working days to show it. We're sorry for the disappointment.</p>
<p style="text-align:center;margin:24px 0 0"><a href="${esc(link)}" style="color:#f5a623">Check your order status</a></p>`,
  );
  const text = `Hi ${order.fullName},\n\nWe received your payment for order ${order.reference}, but couldn't issue tickets because the film sold out after your seat hold ended. A full refund of ${formatNaira(order.totalKobo)} has been started; banks usually take 3–10 working days.\n\nOrder status: ${link}`;
  return { subject: `About your DUNESDAY order ${order.reference} — refund`, html, text };
}
