import QRCode from "qrcode";
import { isUuid, passQrPayload, passSignature, safeEqual } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { errorJson, handler } from "@/lib/server/http";

/** QR image used in emails (email clients block inline data: images). */
export const GET = handler("ticket-qr", async (req: Request, ctx: RouteContext<"/api/tickets/[passId]/qr">) => {
  const { passId } = await ctx.params;
  const sig = new URL(req.url).searchParams.get("s");
  if (!isUuid(passId) || !safeEqual(passSignature(passId), sig)) return errorJson(404, "not_found", "Not found");

  const [row] = await db()`
    select 1 from passes p join orders o on o.id = p.order_id where p.id = ${passId} and o.status = 'paid'`;
  if (!row) return errorJson(404, "not_found", "Not found");

  const png = await QRCode.toBuffer(passQrPayload(passId), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 480,
    color: { dark: "#2a1208", light: "#fdf0d5" },
  });
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
});
