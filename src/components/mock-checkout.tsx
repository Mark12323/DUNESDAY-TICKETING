"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

/** Local stand-in for the Paystack / Flutterwave hosted checkout page (test mode only). */
export function MockCheckout() {
  const params = useSearchParams();
  const reference = params.get("reference") ?? "";
  const returnUrl = params.get("return") ?? "/";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(outcome: "success" | "failed") {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/mock/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference, outcome }),
    });
    if (res.ok || res.status === 409) {
      // Only allow returning to our own site.
      const target = new URL(returnUrl, window.location.origin);
      window.location.assign(target.origin === window.location.origin ? target.toString() : "/");
      return;
    }
    setError((await res.json().catch(() => ({}))).message ?? "Test payments are disabled");
    setBusy(false);
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[#f4f5f7] p-6 text-[#111]">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#0aa36b]">Test mode · no real money</p>
        <h1 className="mt-2 text-xl font-semibold">Mock payment gateway</h1>
        <p className="mt-2 break-all text-sm text-gray-500">Reference {reference}</p>
        <div className="mt-6 space-y-3">
          <button disabled={busy} onClick={() => pay("success")} className="w-full rounded-lg bg-[#0aa36b] py-3 font-semibold text-white disabled:opacity-60">
            Simulate successful payment
          </button>
          <button disabled={busy} onClick={() => pay("failed")} className="w-full rounded-lg border border-gray-300 py-3 font-semibold disabled:opacity-60">
            Simulate failed payment
          </button>
        </div>
        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      </div>
    </main>
  );
}
