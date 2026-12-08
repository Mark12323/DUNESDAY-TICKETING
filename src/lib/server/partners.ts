import "server-only";
import { db } from "./db";

export type PartnerSummary = {
  id: string;
  name: string;
  websiteUrl: string | null;
  sortOrder: number;
  active: boolean;
  logoUrl: string;
};

export const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
export const MAX_LOGO_BYTES = 1024 * 1024;

export async function listPartners(includeInactive = false): Promise<PartnerSummary[]> {
  const rows = await db()<(Omit<PartnerSummary, "logoUrl"> & { logoVersion: number })[]>`
    select id, name, website_url, sort_order, active, logo_version
      from partners
     where ${includeInactive} or active
     order by sort_order, created_at`;
  return rows.map(({ logoVersion, ...p }) => ({ ...p, logoUrl: `/api/partners/${p.id}/logo?v=${logoVersion}` }));
}

/** Checks the file really is the image type it claims (magic bytes), and strips risky SVG content. */
export function validateLogo(bytes: Buffer, mime: string): { ok: true } | { ok: false; message: string } {
  if (!ALLOWED_LOGO_TYPES.includes(mime as (typeof ALLOWED_LOGO_TYPES)[number])) {
    return { ok: false, message: "Logo must be PNG, JPEG, WebP or SVG" };
  }
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) return { ok: false, message: "Logo must be under 1 MB" };
  const head = bytes.subarray(0, 12);
  const isPng = head[0] === 0x89 && head.subarray(1, 4).toString() === "PNG";
  const isJpeg = head[0] === 0xff && head[1] === 0xd8;
  const isWebp = head.subarray(0, 4).toString() === "RIFF" && head.subarray(8, 12).toString() === "WEBP";
  const text = mime === "image/svg+xml" ? bytes.toString("utf8") : "";
  const isSvg = /<svg[\s>]/i.test(text.slice(0, 2000));
  const okType =
    (mime === "image/png" && isPng) ||
    (mime === "image/jpeg" && isJpeg) ||
    (mime === "image/webp" && isWebp) ||
    (mime === "image/svg+xml" && isSvg);
  if (!okType) return { ok: false, message: "File content does not match its type" };
  if (isSvg && /<script|on\w+\s*=|javascript:|<foreignObject|<iframe|<embed|<object/i.test(text)) {
    return { ok: false, message: "SVG contains scripts or embedded content; please export a plain SVG or PNG" };
  }
  return { ok: true };
}
