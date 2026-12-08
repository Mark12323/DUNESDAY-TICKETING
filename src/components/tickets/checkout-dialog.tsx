"use client";

import Script from "next/script";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatNaira } from "@/lib/shared/money";
import type { Availability } from "../use-availability";
import type { Basket } from "./ticket-selector";

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const PROVIDER_LABEL = { paystack: "Paystack", flutterwave: "Flutterwave", mock: "test checkout" } as const;

type Props = {
  open: boolean;
  onClose: () => void;
  basket: Basket;
  availability: Availability;
  totalKobo: number;
  onSoldOut: (message: string) => void;
};

export function CheckoutDialog({ open, onClose, basket, availability, totalKobo, onSoldOut }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One idempotency key per checkout attempt: retries after a network error or
  // a double click reuse it, so the server creates exactly one order.
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      keyRef.current = crypto.randomUUID();
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: basket,
          fullName: form.get("fullName"),
          email: form.get("email"),
          phone: form.get("phone") || "",
          idempotencyKey: keyRef.current,
          turnstileToken: form.get("cf-turnstile-response") || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && (body.authorizationUrl || body.redirect)) {
        try {
          sessionStorage.setItem("dunesday:lastOrder", JSON.stringify({ id: body.orderId, t: body.token }));
        } catch {}
        window.location.assign(body.authorizationUrl ?? body.redirect);
        return; // keep the button busy while the browser navigates
      }
      if (res.status === 409 && body.error === "sold_out") {
        onSoldOut(`${body.message} Your basket was cleared — please choose again.`);
      } else {
        setError(body.message ?? "Something went wrong. Please try again.");
        if (body.error === "idempotency_conflict") keyRef.current = crypto.randomUUID();
      }
    } catch {
      setError("Network problem — check your connection and try again. You won't be charged twice.");
    }
    setBusy(false);
  }

  const lines = availability.products.filter((p) => basket[p.id as keyof Basket] > 0);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && !busy && onClose()}
      aria-labelledby="checkout-title"
      className="m-auto w-[min(34rem,calc(100vw-1.5rem))] max-h-[92dvh] overflow-visible bg-transparent p-0 text-cream backdrop:bg-night/80 backdrop:backdrop-blur-sm"
    >
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="max-h-[92dvh] overflow-y-auto rounded-[1.6rem] border border-sun/30 bg-[linear-gradient(170deg,#4a2010,#1c0b04_70%)] p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-display text-xs tracking-[0.3em] text-sun/80">12 . 18 . 26</p>
                <h2 id="checkout-title" className="mt-1 font-display text-2xl font-semibold">
                  Your tickets
                </h2>
              </div>
              <button onClick={onClose} disabled={busy} aria-label="Close" className="grid size-10 place-items-center rounded-full text-2xl text-cream/70 hover:bg-cream/10">
                ×
              </button>
            </div>

            <ul className="mt-5 divide-y divide-cream/10 rounded-2xl border border-cream/10 bg-night/40 px-4">
              {lines.map((p) => {
                const q = basket[p.id as keyof Basket];
                return (
                  <li key={p.id} className="flex items-center justify-between py-3 text-sm">
                    <span>
                      {q} × {p.name}
                    </span>
                    <span className="tabular-nums">{formatNaira(q * p.priceKobo)}</span>
                  </li>
                );
              })}
              <li className="flex items-center justify-between py-3 font-display font-semibold">
                <span>Total</span>
                <span className="text-lg tabular-nums">{formatNaira(totalKobo)}</span>
              </li>
            </ul>
            <p className="mt-2 text-xs text-cream/60">Every ticket includes a large popcorn &amp; drink and entry to the after party.</p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <Field label="Full name" name="fullName" autoComplete="name" required minLength={2} maxLength={120} />
              <Field label="Email (your tickets are sent here)" name="email" type="email" autoComplete="email" required maxLength={200} />
              <Field label="Phone (optional)" name="phone" type="tel" autoComplete="tel" maxLength={20} pattern="\+?[0-9 \(\)\-]{7,20}" />

              {TURNSTILE_SITE_KEY && (
                <>
                  <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
                  <div className="cf-turnstile" data-sitekey={TURNSTILE_SITE_KEY} data-theme="dark" />
                </>
              )}

              {error && (
                <p role="alert" className="rounded-xl border border-ember/50 bg-ember/15 p-3 text-sm">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="relative w-full overflow-hidden rounded-full bg-sun py-4 font-display text-base font-bold text-umber transition hover:bg-cream disabled:cursor-wait disabled:opacity-80"
              >
                {busy ? "Holding your seats…" : `Pay ${formatNaira(totalKobo)}`}
                {busy && (
                  <motion.span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                    animate={{ x: ["-100%", "300%"] }}
                    transition={{ repeat: Infinity, duration: 1.1, ease: "linear" }}
                  />
                )}
              </button>
              <p className="text-center text-xs leading-relaxed text-cream/60">
                Your seats are held for {availability.holdMinutes} minutes while you pay securely with {PROVIDER_LABEL[availability.provider]}.
                Tickets are emailed only after your payment is confirmed.
              </p>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </dialog>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-cream/80">{label}</span>
      <input
        {...props}
        className="w-full rounded-xl border border-cream/15 bg-night/60 px-4 py-3 text-base text-cream placeholder:text-cream/30 focus:border-sun focus:outline-none"
      />
    </label>
  );
}
