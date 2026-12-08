import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderStatus } from "@/components/order-status";

export const metadata: Metadata = {
  title: "Your DUNESDAY tickets",
  robots: { index: false, follow: false },
  referrer: "no-referrer", // the URL contains the order's access token
};

export default function OrderPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <OrderStatus />
    </Suspense>
  );
}
