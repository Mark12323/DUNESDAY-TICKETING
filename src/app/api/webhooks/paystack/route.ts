import { handler } from "@/lib/server/http";
import { handleWebhook } from "@/lib/server/webhooks";

// Configure in the Paystack dashboard: https://<your-domain>/api/webhooks/paystack
export const POST = handler("webhook-paystack", (req: Request) => handleWebhook("paystack", req));
