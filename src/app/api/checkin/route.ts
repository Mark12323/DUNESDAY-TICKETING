import { z } from "zod";
import { hasRole, readSession } from "@/lib/server/auth";
import { checkIn } from "@/lib/server/checkin";
import { parsePassQrPayload } from "@/lib/server/crypto";
import { errorJson, handler, isSameOrigin, json, rateLimit, clientIp } from "@/lib/server/http";

const Body = z.object({
  screeningId: z.enum(["dune", "doom"]),
  qr: z.string().max(200).optional(),
  code: z.string().max(20).optional(),
});

export const POST = handler("checkin", async (req: Request) => {
  if (!hasRole(req, "staff")) return errorJson(401, "unauthorized", "Please sign in");
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  if (!(await rateLimit(`checkin:${clientIp(req)}`, 120, 60))) return errorJson(429, "rate_limited", "Slow down");
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.qr && !parsed.data.code)) return errorJson(400, "invalid_input", "Scan a QR code or type a ticket code");

  const { qr, code, screeningId } = parsed.data;
  let passId: string | undefined;
  if (qr) {
    passId = parsePassQrPayload(qr) ?? undefined;
    if (!passId) return json({ ok: false, reason: "invalid", message: "Not a valid DUNESDAY ticket (signature check failed)." });
  }
  const result = await checkIn({ id: passId, code }, screeningId, readSession(req) ?? "unknown");
  return json(result);
});
