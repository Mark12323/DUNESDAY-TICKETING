import "server-only";
import { z } from "zod";

/**
 * Environment is validated lazily (on first use) so `next build` works
 * without secrets, but any request that needs a missing/invalid value fails
 * loudly instead of misbehaving.
 */
const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    APP_URL: z.string().url(),

    PAYMENT_PROVIDER: z.enum(["paystack", "flutterwave", "mock"]).default("paystack"),
    PAYSTACK_SECRET_KEY: z.string().optional(),
    PAYSTACK_WEBHOOK_SECRET: z.string().optional(),
    FLUTTERWAVE_SECRET_KEY: z.string().optional(),
    FLUTTERWAVE_WEBHOOK_HASH: z.string().optional(),
    ALLOW_MOCK_PAYMENTS: z.string().optional(),

    TICKET_SIGNING_SECRET: z.string().min(32, "TICKET_SIGNING_SECRET must be at least 32 characters"),
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
    ADMIN_PASSWORD: z.string().min(12, "ADMIN_PASSWORD must be at least 12 characters"),
    STAFF_PIN: z.string().min(6, "STAFF_PIN must be at least 6 characters"),
    CRON_SECRET: z.string().min(16, "CRON_SECRET must be at least 16 characters"),

    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("DUNESDAY Tickets <tickets@example.com>"),
    EMAIL_REPLY_TO: z.string().optional(),

    TURNSTILE_SECRET_KEY: z.string().optional(),

    HOLD_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
    MAX_PASSES_PER_ORDER: z.coerce.number().int().min(1).max(10).default(4),
    SALES_OPEN: z.enum(["true", "false"]).default("true"),
    SALES_CLOSE_AT: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENT_PROVIDER === "paystack" && !env.PAYSTACK_SECRET_KEY) {
      ctx.addIssue({ code: "custom", path: ["PAYSTACK_SECRET_KEY"], message: "required when PAYMENT_PROVIDER=paystack" });
    }
    if (env.PAYMENT_PROVIDER === "flutterwave" && (!env.FLUTTERWAVE_SECRET_KEY || !env.FLUTTERWAVE_WEBHOOK_HASH)) {
      ctx.addIssue({
        code: "custom",
        path: ["FLUTTERWAVE_SECRET_KEY"],
        message: "FLUTTERWAVE_SECRET_KEY and FLUTTERWAVE_WEBHOOK_HASH are required when PAYMENT_PROVIDER=flutterwave",
      });
    }
    if (env.PAYMENT_PROVIDER === "mock" && !mockPaymentsAllowed(env.ALLOW_MOCK_PAYMENTS)) {
      ctx.addIssue({ code: "custom", path: ["PAYMENT_PROVIDER"], message: "mock payments are not allowed here" });
    }
  });

export type Env = z.infer<typeof schema>;

/** Mock payments only with an explicit opt-in, and never on a Vercel production deployment. */
export function mockPaymentsAllowed(flag = process.env.ALLOW_MOCK_PAYMENTS): boolean {
  return flag === "true" && process.env.VERCEL_ENV !== "production";
}

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function appOrigin(): string {
  return new URL(env().APP_URL).origin;
}
