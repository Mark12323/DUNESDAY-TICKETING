import { isUuid } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { errorJson, handler } from "@/lib/server/http";

export const GET = handler("partner-logo", async (_req: Request, ctx: RouteContext<"/api/partners/[id]/logo">) => {
  const { id } = await ctx.params;
  if (!isUuid(id)) return errorJson(404, "not_found", "Not found");
  const [row] = await db()<{ logo: Buffer; logoMime: string }[]>`select logo, logo_mime from partners where id = ${id}`;
  if (!row) return errorJson(404, "not_found", "Not found");
  return new Response(new Uint8Array(row.logo), {
    headers: {
      "Content-Type": row.logoMime,
      // URL carries ?v=<logo_version>, so it can be cached forever.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // If an SVG is opened directly, nothing in it can run.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
});
