import "server-only";
import { env } from "./env";
import { hmac, safeEqual } from "./crypto";

export type Role = "admin" | "staff";
export const SESSION_COOKIE = "dns_session";

/**
 * Stateless signed session cookie: base64url(JSON) + "." + HMAC.
 * httpOnly + Secure + SameSite=Strict; mutations additionally check Origin.
 */
export function createSessionCookie(role: Role, hours = 12): string {
  const payload = Buffer.from(JSON.stringify({ r: role, e: Date.now() + hours * 3600_000 })).toString("base64url");
  const value = `${payload}.${hmac(env().SESSION_SECRET, `session:${payload}`)}`;
  const secure = env().APP_URL.startsWith("https://") ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${hours * 3600}${secure}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export function readSession(req: Request): Role | null {
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return null;
  const [payload, sig] = match.slice(SESSION_COOKIE.length + 1).split(".");
  if (!payload || !sig || !safeEqual(hmac(env().SESSION_SECRET, `session:${payload}`), sig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { r: Role; e: number };
    if (typeof data.e !== "number" || data.e < Date.now()) return null;
    return data.r === "admin" || data.r === "staff" ? data.r : null;
  } catch {
    return null;
  }
}

/** Admin can do everything staff can (check-in). */
export function hasRole(req: Request, needed: Role): boolean {
  const role = readSession(req);
  return role === "admin" || (needed === "staff" && role === "staff");
}

export function checkCredentials(input: { password?: string; pin?: string }): Role | null {
  const { ADMIN_PASSWORD, STAFF_PIN } = env();
  if (input.password && safeEqual(input.password, ADMIN_PASSWORD)) return "admin";
  if (input.pin && safeEqual(input.pin, STAFF_PIN)) return "staff";
  return null;
}
