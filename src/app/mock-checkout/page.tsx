import type { Metadata } from "next";
import { Suspense } from "react";
import { MockCheckout } from "@/components/mock-checkout";

export const metadata: Metadata = { title: "Test payment", robots: { index: false, follow: false } };

export default function MockCheckoutPage() {
  return (
    <Suspense fallback={null}>
      <MockCheckout />
    </Suspense>
  );
}
