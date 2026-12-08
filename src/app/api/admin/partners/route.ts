import { hasRole } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { audit, errorJson, handler, isSameOrigin, json } from "@/lib/server/http";
import { listPartners, validateLogo } from "@/lib/server/partners";

export const GET = handler("admin-partners", async (req: Request) => {
  if (!hasRole(req, "admin")) return errorJson(401, "unauthorized", "Please sign in");
  return json(await listPartners(true));
});

/** multipart/form-data: name, websiteUrl?, logo (file) */
export const POST = handler("admin-partner-create", async (req: Request) => {
  if (!hasRole(req, "admin")) return errorJson(401, "unauthorized", "Please sign in");
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  const form = await req.formData().catch(() => null);
  if (!form) return errorJson(400, "invalid_input", "Expected a form upload");

  const name = String(form.get("name") ?? "").trim();
  const websiteUrl = String(form.get("websiteUrl") ?? "").trim() || null;
  const logo = form.get("logo");
  if (!name || name.length > 80) return errorJson(400, "invalid_input", "Partner name is required (max 80 characters)");
  if (websiteUrl && !/^https?:\/\/\S+$/i.test(websiteUrl)) return errorJson(400, "invalid_input", "Website must start with https://");
  if (!(logo instanceof File)) return errorJson(400, "invalid_input", "Choose a logo file");

  const bytes = Buffer.from(await logo.arrayBuffer());
  const check = validateLogo(bytes, logo.type);
  if (!check.ok) return errorJson(400, "invalid_logo", check.message);

  const sql = db();
  const [{ next }] = await sql<{ next: number }[]>`select coalesce(max(sort_order), 0) + 1 as next from partners`;
  const [row] = await sql<{ id: string }[]>`
    insert into partners (name, website_url, logo, logo_mime, sort_order)
    values (${name}, ${websiteUrl}, ${bytes}, ${logo.type}, ${next})
    returning id`;
  await audit("admin", "partner.create", { id: row.id, name });
  return json({ id: row.id }, { status: 201 });
});
