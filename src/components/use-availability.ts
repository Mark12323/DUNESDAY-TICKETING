"use client";

import { useCallback, useEffect, useState } from "react";

export type Availability = {
  screenings: { id: string; title: string; shortTitle: string; capacity: number; available: number; sold: number; held: number }[];
  products: { id: string; name: string; tagline: string; priceKobo: number; screeningIds: string[]; available: number }[];
  maxPerOrder: number;
  holdMinutes: number;
  salesOpen: boolean;
  provider: "paystack" | "flutterwave" | "mock";
};

/** Polls live seat counts (display only — checkout re-checks atomically). */
export function useAvailability(intervalMs = 10_000) {
  const [data, setData] = useState<Availability | null>(null);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/availability", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setData(await res.json());
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
    void refresh();
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), intervalMs);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, intervalMs]);

  return { data, error, refresh };
}
