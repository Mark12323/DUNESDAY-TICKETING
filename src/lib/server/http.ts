import "server-only";
import { connection } from "next/server";
import { appOrigin } from "./env";
import { db } from "./db";
import { log } from "./log";

export function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", headers.get("Cache-Control") ?? "no-store");
  return Response.json(data, { ...init, headers });
}

export function errorJson(status: number, error: string, message: string, extra: Record<string, unknown> = {}) {
  return json({ error, message, ...extra }, { status });
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/**
 * CSRF defence for state-changing browser requests: the Origin header must be
 * our own site. (Webhooks are authenticated by signature instead.)
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === appOrigin();
  } catch {
    return false;
  }
}

/**
 * Fixed-window rate limiter stored in Postgres, so it works across serverless
 * instances without extra infrastructure. Returns true when allowed.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [row] = await db()<{ count: number }[]>`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                   then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
                          then now() else rate_limits.window_start end
    returning count`;
  const allowed = row.count <= limit;
  if (!allowed) log("warn", "rate_limited", { key });
  return allowed;
}

export async function audit(actor: string, action: string, details: Record<string, unknown> = {}) {
  await db()`insert into audit_log (actor, action, details) values (${actor}, ${action}, ${db().json(details as never)})`;
}

/** Wraps a route handler so unexpected errors become a clean 500 and get logged. */
export function handler<A extends unknown[]>(name: string, fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    // API routes are always request-time. Awaiting connection() outside the
    // try block lets Next.js stop build-time prerendering cleanly.
    await connection();
    try {
      return await fn(...args);
    } catch (err) {
      log("error", `route.${name}.unhandled`, { err, stack: (err as Error)?.stack?.split("\n").slice(0, 4).join(" | ") });
      return errorJson(500, "server_error", "Something went wrong on our side. Please try again.");
    }
  };
}
