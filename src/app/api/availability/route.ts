import { getAvailability } from "@/lib/server/inventory";
import { env } from "@/lib/server/env";
import { handler, json } from "@/lib/server/http";

export const GET = handler("availability", async () => {
  const availability = await getAvailability();
  const { SALES_OPEN, SALES_CLOSE_AT } = env();
  const salesOpen = SALES_OPEN === "true" && (!SALES_CLOSE_AT || Date.now() < Date.parse(SALES_CLOSE_AT));
  return json(
    { ...availability, salesOpen, provider: env().PAYMENT_PROVIDER, holdMinutes: env().HOLD_MINUTES },
    // Display only; a 2s shared cache absorbs launch-minute refresh storms.
    { headers: { "Cache-Control": "public, s-maxage=2, stale-while-revalidate=5" } },
  );
});
