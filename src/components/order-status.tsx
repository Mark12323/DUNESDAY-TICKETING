"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EVENT } from "@/lib/shared/event";
import { formatNaira } from "@/lib/shared/money";

type Ticket = { passId: string; code: string; productName: string; films: { id: string; title: string; shortTitle: string; checkedIn: boolean }[]; qrUrl: string };
type Order = {
  id: string;
  reference: string;
  status: "pending" | "paid" | "expired" | "failed" | "refund_pending" | "refunded";
  fullName: string;
  email: string;
  totalKobo: number;
  holdExpiresAt: string;
  lines: { productId: string; productName: string; quantity: number; unitPriceKobo: number }[];
  authorizationUrl: string | null;
  tickets: Ticket[];
};

export function OrderStatus() {
  const { id } = useParams<{ id: string }>();
  const token = useSearchParams().get("t");
  const [order, setOrder] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const started = useRef(0);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    started.current = Date.now();
    async function poll() {
      try {
        const res = await fetch(`/api/orders/${id}?t=${encodeURIComponent(token ?? "")}`, { cache: "no-store" });
        if (res.status === 404) {
          if (alive) setMissing(true);
          return;
        }
        if (res.ok) {
          const o = (await res.json()) as Order;
          if (!alive) return;
          setOrder(o);
          if (o.status !== "pending") return; // final state — stop polling
        }
      } catch {
        // offline blip: keep polling
      }
      const elapsed = Date.now() - started.current;
      if (alive) timer = setTimeout(poll, elapsed < 120_000 ? 2500 : 8000);
    }
    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, token]);

  return (
    <main className="relative min-h-dvh overflow-hidden bg-night px-5 pb-20 pt-10 sm:px-8">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] bg-[radial-gradient(ellipse_at_top,rgba(224,122,46,0.45),transparent_65%)] no-print" />
      <div className="relative mx-auto max-w-4xl">
        <Link href="/" className="no-print font-display text-sm tracking-[0.4em] text-cream/70 hover:text-cream">
          ← DUNESDAY
        </Link>
        <AnimatePresence mode="wait">
          {missing ? (
            <Panel key="missing" title="We couldn't find that order">
              Check that you opened the full link from your email. If you paid and can&apos;t find your tickets, contact the box office
              with your payment receipt.
            </Panel>
          ) : !order ? (
            <Waiting key="loading" title="Loading your order…" />
          ) : order.status === "pending" ? (
            <Pending key="pending" order={order} />
          ) : order.status === "paid" ? (
            <Paid key="paid" order={order} />
          ) : order.status === "expired" || order.status === "failed" ? (
            <Panel key="expired" title={order.status === "failed" ? "Payment didn't go through" : "Your seat hold ended"}>
              No money was taken for this order, and the seats have been released. You can{" "}
              <Link href="/#tickets" className="text-sun underline">
                start a new order
              </Link>
              . If your bank shows a charge, it will update automatically — or contact us with reference {order.reference}.
            </Panel>
          ) : (
            <Panel key="refund" title={order.status === "refunded" ? "You've been refunded" : "Refund in progress"}>
              Your payment for {order.reference} arrived after your seat hold ended and the film had sold out, so we couldn&apos;t
              issue tickets. {order.status === "refunded" ? "We've refunded" : "We're refunding"} {formatNaira(order.totalKobo)} to
              your original payment method; banks usually take 3–10 working days. We&apos;ve emailed you the details.
            </Panel>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      className="mx-auto mt-24 max-w-xl rounded-[1.6rem] border border-cream/15 bg-umber/70 p-8 text-center"
    >
      <h1 className="font-display text-2xl font-semibold text-cream">{title}</h1>
      <p className="mt-4 leading-relaxed text-cream/75">{children}</p>
    </motion.section>
  );
}

function Waiting({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mx-auto mt-24 max-w-xl text-center">
      <div className="relative mx-auto size-40" aria-hidden>
        <motion.div
          className="absolute inset-0 rounded-full border border-cream/30"
          animate={{ scale: [1, 1.15, 1], opacity: [0.6, 0.15, 0.6] }}
          transition={{ repeat: Infinity, duration: 2.6, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute inset-8 rounded-full bg-[radial-gradient(circle,#fff3c4,#ffc861_55%,#f5a623_70%,transparent_72%)]"
          animate={{ y: [6, -6, 6] }}
          transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
        />
      </div>
      <h1 className="mt-8 font-display text-2xl font-semibold text-cream" aria-live="polite">
        {title}
      </h1>
      {children && <div className="mt-4 text-cream/75">{children}</div>}
    </motion.section>
  );
}

function Pending({ order }: { order: Order }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Date.parse(order.holdExpiresAt) - now);
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  return (
    <Waiting title="Confirming your payment…">
      <p>We&apos;re checking with the payment provider. This page updates by itself — tickets appear here the moment payment is confirmed.</p>
      {left > 0 && (
        <p className="mt-4 font-display text-sm text-cream/60">
          Seats held for <span className="tabular-nums text-cream">{mm}:{String(ss).padStart(2, "0")}</span>
        </p>
      )}
      {order.authorizationUrl && (
        <a href={order.authorizationUrl} className="mt-8 inline-block rounded-full border border-cream/30 px-6 py-3 font-display text-sm font-semibold text-cream hover:border-sun hover:text-sun">
          Haven&apos;t paid yet? Return to payment
        </a>
      )}
    </Waiting>
  );
}

function Paid({ order }: { order: Order }) {
  const first = order.fullName.split(" ")[0];
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-12">
      <div className="text-center">
        <motion.p
          initial={{ opacity: 0, letterSpacing: "0.8em" }}
          animate={{ opacity: 1, letterSpacing: "0.35em" }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
          className="font-display text-xs font-semibold text-sun"
        >
          PAYMENT CONFIRMED · {order.reference}
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.2 }}
          className="mt-4 font-display text-4xl font-semibold text-cream sm:text-5xl"
        >
          You&apos;re in, {first}.
        </motion.h1>
        <p className="mx-auto mt-4 max-w-lg text-cream/75">
          {order.tickets.length} ticket{order.tickets.length > 1 ? "s" : ""} · {formatNaira(order.totalKobo)}. We&apos;ve emailed them to{" "}
          <span className="text-cream">{order.email}</span>. Each guest shows their own QR code at the door.
        </p>
        <div className="no-print mt-6 flex justify-center gap-3">
          <button onClick={() => window.print()} className="rounded-full bg-cream px-6 py-3 font-display text-sm font-bold text-umber hover:bg-sun">
            Print / save PDF
          </button>
        </div>
      </div>

      <div className="mt-12 grid gap-8 sm:grid-cols-2">
        {order.tickets.map((t, i) => (
          <motion.article
            key={t.passId}
            initial={{ opacity: 0, rotateY: -80, y: 30 }}
            animate={{ opacity: 1, rotateY: 0, y: 0 }}
            transition={{ duration: 0.9, delay: 0.4 + i * 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformPerspective: 1200 }}
            className="ticket-notch break-inside-avoid overflow-hidden rounded-[1.4rem] bg-cream text-umber shadow-[0_30px_80px_-30px_rgba(245,166,35,0.6)]"
          >
            <div className="bg-[linear-gradient(135deg,#c2611f,#7a3412)] px-6 py-5 text-cream">
              <p className="font-display text-[0.65rem] tracking-[0.35em] opacity-80">
                TICKET {i + 1} OF {order.tickets.length}
              </p>
              <p className="mt-1 font-display text-2xl font-semibold">{t.productName}</p>
              <p className="text-sm opacity-85">{t.films.map((f) => f.title).join(" + ")}</p>
            </div>
            <div className="border-t-2 border-dashed border-umber/20 px-6 pb-6 pt-5 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed, per-ticket QR image from our API */}
              <img src={t.qrUrl} alt={`QR code for ticket ${t.code}`} width={220} height={220} className="mx-auto rounded-xl" />
              <p className="mt-3 font-mono text-lg tracking-[0.2em]">{t.code}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {t.films.map((f) => (
                  <span key={f.id} className={`rounded-full px-3 py-1 text-xs font-semibold ${f.checkedIn ? "bg-umber/15 text-umber/60 line-through" : "bg-amber/25 text-clay"}`}>
                    {f.shortTitle} {f.checkedIn ? "· used" : "· valid"}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-xs text-umber/70">
                {EVENT.dateLabel} · {EVENT.venue}, {EVENT.address.join(", ")}
                <br />
                Large popcorn &amp; drink included
              </p>
            </div>
          </motion.article>
        ))}
      </div>
    </motion.section>
  );
}
