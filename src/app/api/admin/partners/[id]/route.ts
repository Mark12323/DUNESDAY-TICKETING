import { hasRole } from "@/lib/server/auth";
import { isUuid } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { audit, errorJson, handler, isSameOrigin, json } from "@/lib/server/http";
import { validateLogo } from "@/lib/server/partners";

/** multipart/form-data with any of: name, websiteUrl, active ("true"/"false"), sortOrder, logo */
export const PATCH = handler("admin-partner-update", async (req: Request, ctx: RouteContext<"/api/admin/partners/[id]">) => {
  if (!hasRole(req, "admin")) return errorJson(401, "unauthorized", "Please sign in");
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  const { id } = await ctx.params;
  if (!isUuid(id)) return errorJson(404, "not_found", "Not found");
  const form = await req.formData().catch(() => null);
  if (!form) return errorJson(400, "invalid_input", "Expected form data");

  const sql = db();
  const [existing] = await sql`select id from partners where id = ${id}`;
  if (!existing) return errorJson(404, "not_found", "Not found");

  const name = form.has("name") ? String(form.get("name")).trim() : null;
  if (name !== null && (!name || name.length > 80)) return errorJson(400, "invalid_input", "Invalid name");
  const websiteRaw = form.has("websiteUrl") ? String(form.get("websiteUrl")).trim() : null;
  if (websiteRaw && !/^https?:\/\/\S+$/i.test(websiteRaw)) return errorJson(400, "invalid_input", "Website must start with https://");
  const active = form.has("active") ? form.get("active") === "true" : null;
  const sortOrder = form.has("sortOrder") ? Number(form.get("sortOrder")) : null;
  if (sortOrder !== null && !Number.isInteger(sortOrder)) return errorJson(400, "invalid_input", "Invalid order");

  let logo: Buffer | null = null;
  let mime: string | null = null;
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) {
    logo = Buffer.from(await file.arrayBuffer());
    const check = validateLogo(logo, file.type);
    if (!check.ok) return errorJson(400, "invalid_logo", check.message);
    mime = file.type;
  }

  await sql`
    update partners set
      name = coalesce(${name}, name),
      website_url = case when ${websiteRaw !== null} then nullif(${websiteRaw ?? ""}, '') else website_url end,
      active = coalesce(${active}, active),
      sort_order = coalesce(${sortOrder}, sort_order),
      logo = coalesce(${logo}, logo),
      logo_mime = coalesce(${mime}, logo_mime),
      logo_version = logo_version + ${logo ? 1 : 0}
    where id = ${id}`;
  await audit("admin", "partner.update", { id, name, active, sortOrder, logoChanged: !!logo });
  return json({ ok: true });
});

export const DELETE = handler("admin-partner-delete", async (req: Request, ctx: RouteContext<"/api/admin/partners/[id]">) => {
  if (!hasRole(req, "admin")) return errorJson(401, "unauthorized", "Please sign in");
  if (!isSameOrigin(req)) return errorJson(403, "forbidden", "Bad origin");
  const { id } = await ctx.params;
  if (!isUuid(id)) return errorJson(404, "not_found", "Not found");
  const [row] = await db()<{ name: string }[]>`delete from partners where id = ${id} returning name`;
  if (!row) return errorJson(404, "not_found", "Not found");
  await audit("admin", "partner.delete", { id, name: row.name });
  return json({ ok: true });
});
