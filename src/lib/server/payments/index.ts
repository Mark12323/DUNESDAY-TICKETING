import "server-only";
import { env, mockPaymentsAllowed } from "../env";
import { flutterwave } from "./flutterwave";
import { mock } from "./mock";
import { paystack } from "./paystack";
import type { PaymentProvider, ProviderName } from "./types";

export function getProvider(name: string): PaymentProvider {
  switch (name) {
    case "paystack":
      return paystack;
    case "flutterwave":
      return flutterwave;
    case "mock":
      if (!mockPaymentsAllowed()) throw new Error("mock payments are disabled");
      return mock;
    default:
      throw new Error(`unknown payment provider ${name}`);
  }
}

/** The provider new checkouts use. Switch at launch with PAYMENT_PROVIDER. */
export function activeProvider(): PaymentProvider {
  return getProvider(env().PAYMENT_PROVIDER as ProviderName);
}

export type { PaymentProvider, ProviderName } from "./types";
