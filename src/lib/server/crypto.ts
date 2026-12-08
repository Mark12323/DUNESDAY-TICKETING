import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

// Crockford base32 without ambiguous characters (no I, L, O, U).
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] & 31];
  return out;
}

/** Payment reference sent to the provider, e.g. DNSDAY-8K2QJ7WX4M */
export function newOrderReference(): string {
  return `DNSDAY-${randomCode(10)}`;
}

/** Human readable pass code printed on tickets, e.g. DNS-7K3Q-9XPA */
export function newPassCode(): string {
  return `DNS-${randomCode(4)}-${randomCode(4)}`;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hmac(secret: string, data: string, encoding: "hex" | "base64url" = "base64url"): string {
  return createHmac("sha256", secret).update(data).digest(encoding);
}

/** Constant-time string comparison that does not leak length via early exit. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

// --- Order access tokens -----------------------------------------------------
// The link in the customer's email / redirect carries ?t=<token>. It is derived
// from the order id with a server secret, so nothing secret is stored in the DB
// and the same link can be re-issued (idempotent checkout retries, resend email).

export function orderAccessToken(orderId: string): string {
  return hmac(env().SESSION_SECRET, `order-access:${orderId}`).slice(0, 32);
}

export function verifyOrderAccessToken(orderId: string, token: string | null | undefined): boolean {
  return safeEqual(orderAccessToken(orderId), token ?? "");
}

// --- Ticket QR payloads ------------------------------------------------------
// QR content: DNS1.<passId>.<signature>. The scanner rejects anything that is
// not signed with TICKET_SIGNING_SECRET before touching the database.

const QR_PREFIX = "DNS1";

export function passSignature(passId: string): string {
  return hmac(env().TICKET_SIGNING_SECRET, `pass:${passId}`).slice(0, 32);
}

export function passQrPayload(passId: string): string {
  return `${QR_PREFIX}.${passId}.${passSignature(passId)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePassQrPayload(payload: string): string | null {
  const parts = payload.trim().split(".");
  if (parts.length !== 3 || parts[0] !== QR_PREFIX || !UUID.test(parts[1])) return null;
  return safeEqual(passSignature(parts[1]), parts[2]) ? parts[1] : null;
}

export function isUuid(value: string): boolean {
  return UUID.test(value);
}
