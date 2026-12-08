import { safeEqual } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";
import { errorJson, handler, json } from "@/lib/server/http";
import { sweep } from "@/lib/server/sweep";

export const maxDuration = 60;

// Vercel Cron calls this with "Authorization: Bearer <CRON_SECRET>".
export const GET = handler("cron-sweep", async (req: Request) => {
  if (!safeEqual(req.headers.get("authorization"), `Bearer ${env().CRON_SECRET}`)) {
    return errorJson(401, "unauthorized", "Unauthorized");
  }
  return json(await sweep());
});
