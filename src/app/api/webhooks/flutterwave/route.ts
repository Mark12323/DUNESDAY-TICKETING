import { handler } from "@/lib/server/http";
import { handleWebhook } from "@/lib/server/webhooks";

// Configure in the Flutterwave dashboard: https://<your-domain>/api/webhooks/flutterwave
export const POST = handler("webhook-flutterwave", (req: Request) => handleWebhook("flutterwave", req));
