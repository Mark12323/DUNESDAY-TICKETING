import { handler, json } from "@/lib/server/http";
import { listPartners } from "@/lib/server/partners";

export const GET = handler("partners", async () => {
  const partners = await listPartners(false);
  return json(
    partners.map(({ id, name, websiteUrl, logoUrl }) => ({ id, name, websiteUrl, logoUrl })),
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=300" } },
  );
});
