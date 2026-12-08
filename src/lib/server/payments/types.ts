export type ProviderName = "paystack" | "flutterwave" | "mock";

export type InitializeParams = {
  reference: string;
  amountKobo: number;
  email: string;
  fullName: string;
  phone: string | null;
  callbackUrl: string;
  description: string;
};

export type Verification = {
  /** success = money captured; failed = definitively failed; pending = not (yet) paid */
  status: "success" | "pending" | "failed";
  reference: string | null;
  amountKobo: number;
  currency: string | null;
  providerTxnId: string | null;
};

export type WebhookEvent =
  | { valid: false; reason: string }
  | {
      valid: true;
      eventKey: string;
      eventType: string;
      /** Our order reference, when the event concerns a charge. */
      reference: string | null;
      isCharge: boolean;
      payload: unknown;
    };

export interface PaymentProvider {
  readonly name: ProviderName;
  initialize(params: InitializeParams): Promise<{ authorizationUrl: string }>;
  /** Asks the provider's API (never the browser) whether a payment succeeded. */
  verify(reference: string): Promise<Verification>;
  /** Authenticates a webhook (signature) and extracts what we need. */
  parseWebhook(rawBody: string, headers: Headers): WebhookEvent;
  refund(params: { reference: string; providerTxnId: string | null; amountKobo: number }): Promise<{ ok: boolean; detail: string }>;
}

export class ProviderError extends Error {
  constructor(
    public readonly provider: ProviderName,
    message: string,
    public readonly status?: number,
  ) {
    super(`[${provider}] ${message}`);
    this.name = "ProviderError";
  }
}

/** fetch with a hard timeout and one retry on network failure (idempotent calls only). */
export async function providerFetch(
  provider: ProviderName,
  url: string,
  init: RequestInit & { retry?: boolean } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const attempt = async () => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const text = await res.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      throw new ProviderError(provider, `non-JSON response (${res.status})`, res.status);
    }
    return { status: res.status, body };
  };
  try {
    return await attempt();
  } catch (err) {
    if (init.retry && !(err instanceof ProviderError)) return attempt();
    throw err instanceof ProviderError ? err : new ProviderError(provider, `network error: ${(err as Error).message}`);
  }
}
