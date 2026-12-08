import { z } from "zod";
import { checkCredentials, clearSessionCookie, createSessionCookie, readSession } from "@/lib/server/auth";
import { audit, clientIp, errorJson, handler, isSameOrigin, json, rateLimit } from "@/lib/server/http";

const Body = z.object({ password: z.string().max(200).optional(), pin: z.string().max(50).optional() });

export const GET = handler("session", async (req: Request) => json({ role: readSession(req) }));

export const POST = handler("login", async (req: Request) => {
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  const ip = clientIp(req);
  if (!(await rateLimit(`login:${ip}`, 8, 600))) {
    return errorJson(429, "rate_limited", "Too many attempts. Try again in 10 minutes.");
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson(400, "invalid_input", "Invalid request");
  const role = checkCredentials(parsed.data);
  if (!role) {
    await audit(`ip:${ip}`, "login.failed");
    return errorJson(401, "invalid_credentials", "Wrong password or PIN");
  }
  await audit(role, "login.ok", { ip });
  return json({ role }, { headers: { "Set-Cookie": createSessionCookie(role, role === "staff" ? 16 : 12) } });
});

export const DELETE = handler("logout", async (req: Request) => {
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  return json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
