"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { formatNaira } from "@/lib/shared/money";
import { useAvailability, type Availability } from "../use-availability";
import { CheckoutDialog } from "./checkout-dialog";

export type Basket = { double: number; dune: number; doom: number; doomsday_lite: number };
const EMPTY: Basket = { double: 0, dune: 0, doom: 0, doomsday_lite: 0 };

const COPY: Record<string, { title: string; films: string; perks: string[] }> = {
  double: { title: "Dune & Doom", films: "Both films · one pass, scanned at each door", perks: ["2 films back to back", "Large popcorn & drink", "After party"] },
  dune: { title: "Dune", films: "Dune: Part Three", perks: ["1 film", "Large popcorn & drink", "After party"] },
  doom: { title: "Doom", films: "Avengers: Doomsday", perks: ["1 film", "Large popcorn & drink", "After party"] },
  doomsday_lite: { title: "Avengers Doomsday Exclusive Lite", films: "Avengers: Doomsday", perks: ["1 film"] },
};

/** Seats each film needs for a basket (a double uses one of each). */
function seatNeeds(b: Basket) {
  return { dune: b.double + b.dune, doom: b.double + b.doom + b.doomsday_lite };
}

export function TicketSelector() {
  const { data, error, refresh } = useAvailability(8_000);
  const [basket, setBasket] = useState<Basket>(EMPTY);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const totals = useMemo(() => {
    if (!data) return { count: 0, kobo: 0 };
    const price = (id: string) => data.products.find((p) => p.id === id)?.priceKobo ?? 0;
    return {
      count: Object.values(basket).reduce((sum, quantity) => sum + quantity, 0),
      kobo: Object.entries(basket).reduce((sum, [id, quantity]) => sum + quantity * price(id), 0),
    };
  }, [basket, data]);

  function canAdd(id: keyof Basket, av: Availability): boolean {
    if (totals.count >= av.maxPerOrder) return false;
    const next = { ...basket, [id]: basket[id] + 1 };
    const need = seatNeeds(next);
    const left = Object.fromEntries(av.screenings.map((s) => [s.id, s.available]));
    return need.dune <= (left.dune ?? 0) && need.doom <= (left.doom ?? 0);
  }

  const change = (id: keyof Basket, delta: number) => {
    setNotice(null);
    setBasket((b) => ({ ...b, [id]: Math.max(0, b[id] + delta) }));
  };

  return (
    <div className="relative">
      {/* Live seats per film */}
      <div className="mb-10 grid gap-4 sm:grid-cols-2">
        {(data?.screenings ?? [{ id: "dune", shortTitle: "Dune", title: "Dune: Part Three", capacity: 206, available: -1 } as Availability["screenings"][number], { id: "doom", shortTitle: "Doom", title: "Avengers: Doomsday", capacity: 206, available: -1 } as Availability["screenings"][number]]).map((s) => (
          <SeatMeter key={s.id} title={s.title} capacity={s.capacity} available={s.available} />
        ))}
      </div>

      {error && !data && (
        <p className="mb-6 rounded-xl border border-ember/40 bg-ember/10 p-4 text-sm">
          Couldn&apos;t load live availability.{" "}
          <button className="underline" onClick={() => refresh()}>
            Try again
          </button>
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-4">
        {(data?.products ?? []).map((p, i) => {
          const copy = COPY[p.id] ?? { title: p.name, films: p.tagline, perks: [] };
          const qty = basket[p.id as keyof Basket] ?? 0;
          const soldOut = p.available <= 0;
          const featured = p.id === "double";
          return (
            <motion.article
              key={p.id}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.8, delay: i * 0.12, ease: [0.16, 1, 0.3, 1] }}
              className={`group relative flex flex-col overflow-hidden rounded-[1.6rem] border p-6 transition-colors sm:p-7 ${
                featured
                  ? "border-sun/50 bg-[linear-gradient(160deg,#c2611f_0%,#7a3412_55%,#3a1a0c_100%)] shadow-[0_30px_80px_-30px_rgba(245,166,35,0.6)]"
                  : "border-cream/12 bg-umber/70"
              } ${qty > 0 ? "ring-2 ring-sun" : ""}`}
            >
              {featured && (
                <span className="mb-3 self-start rounded-full bg-cream px-3 py-1 font-display text-[0.65rem] font-bold uppercase tracking-[0.18em] text-umber">
                  Best value
                </span>
              )}
              {!featured && <span className="mb-3 hidden h-[1.45rem] lg:block" aria-hidden />}
              <h3 className="font-display text-2xl font-semibold text-cream">{copy.title}</h3>
              <p className="mt-1 text-sm text-cream/70">{copy.films}</p>
              <p className="mt-6 font-display text-5xl font-bold tracking-tight text-cream">
                {formatNaira(p.priceKobo, { compact: true })}
              </p>
              <ul className="mt-5 space-y-2 text-sm text-cream/85">
                {copy.perks.map((perk) => (
                  <li key={perk} className="flex items-center gap-2">
                    <span className="size-1.5 rounded-full bg-sun" aria-hidden />
                    {perk}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex items-center justify-between pt-8">
                <span className="text-sm text-cream/70">
                  {soldOut ? "Sold out" : p.available <= 20 ? `Only ${p.available} left` : `${p.available} available`}
                </span>
                <Stepper
                  label={copy.title}
                  value={qty}
                  onMinus={() => change(p.id as keyof Basket, -1)}
                  onPlus={() => change(p.id as keyof Basket, 1)}
                  canPlus={!!data && data.salesOpen && !soldOut && canAdd(p.id as keyof Basket, data)}
                />
              </div>
            </motion.article>
          );
        })}
        {!data &&
          [0, 1, 2, 3].map((i) => <div key={i} className="h-80 animate-pulse rounded-[1.6rem] border border-cream/10 bg-umber/50" />)}
      </div>

      {data && !data.salesOpen && (
        <p className="mt-6 text-center text-cream/80">Ticket sales are closed.</p>
      )}
      {data && totals.count >= data.maxPerOrder && (
        <p className="mt-6 text-center text-sm text-cream/70">Maximum {data.maxPerOrder} tickets per order.</p>
      )}
      {notice && (
        <p role="alert" className="mt-6 rounded-xl border border-ember/50 bg-ember/15 p-4 text-center text-sm">
          {notice}
        </p>
      )}

      {/* Sticky basket bar */}
      <AnimatePresence>
        {totals.count > 0 && (
          <motion.div
            initial={{ y: 120, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 120, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className="fixed inset-x-0 bottom-0 z-40 p-3 sm:p-5"
          >
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 rounded-full border border-sun/40 bg-night/90 py-2.5 pl-6 pr-2.5 shadow-[0_20px_60px_-10px_rgba(0,0,0,0.8)] backdrop-blur-md">
              <div className="min-w-0">
                <p className="truncate text-xs text-cream/70">
                  {totals.count} ticket{totals.count > 1 ? "s" : ""}
                </p>
                <motion.p key={totals.kobo} initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="font-display text-xl font-bold text-cream">
                  {formatNaira(totals.kobo)}
                </motion.p>
              </div>
              <button
                onClick={() => setOpen(true)}
                className="rounded-full bg-sun px-6 py-3 font-display text-sm font-bold text-umber transition hover:bg-cream active:scale-[0.98] sm:px-8"
              >
                Checkout →
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {data && (
        <CheckoutDialog
          open={open}
          onClose={() => setOpen(false)}
          basket={basket}
          availability={data}
          totalKobo={totals.kobo}
          onSoldOut={(message) => {
            setOpen(false);
            setNotice(message);
            setBasket(EMPTY);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function Stepper({ label, value, onMinus, onPlus, canPlus }: { label: string; value: number; onMinus: () => void; onPlus: () => void; canPlus: boolean }) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-cream/20 bg-night/40 p-1">
      <button
        onClick={onMinus}
        disabled={value === 0}
        aria-label={`Remove one ${label} ticket`}
        className="grid size-10 place-items-center rounded-full text-xl text-cream transition hover:bg-cream/10 disabled:opacity-30"
      >
        −
      </button>
      <span className="w-7 text-center font-display text-lg font-semibold tabular-nums" aria-live="polite" aria-label={`${value} ${label} tickets`}>
        {value}
      </span>
      <button
        onClick={onPlus}
        disabled={!canPlus}
        aria-label={`Add one ${label} ticket`}
        className="grid size-10 place-items-center rounded-full bg-cream text-xl text-umber transition hover:bg-sun disabled:bg-cream/20 disabled:text-cream/40"
      >
        +
      </button>
    </div>
  );
}

function SeatMeter({ title, capacity, available }: { title: string; capacity: number; available: number }) {
  const loading = available < 0;
  const taken = loading ? 0 : capacity - available;
  const pct = loading ? 0 : (taken / capacity) * 100;
  return (
    <div className="rounded-2xl border border-cream/12 bg-umber/50 p-5">
      <div className="flex items-baseline justify-between">
        <p className="font-display text-sm font-medium text-cream/90">{title}</p>
        <p className="font-display text-sm tabular-nums text-cream/70">
          {loading ? "…" : available === 0 ? "Sold out" : `${available} of ${capacity} seats left`}
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-night/70" role="progressbar" aria-label={`${title} seats taken`} aria-valuemin={0} aria-valuemax={capacity} aria-valuenow={taken}>
        <motion.div
          className="h-full rounded-full bg-[linear-gradient(90deg,#f5a623,#ffd98a)]"
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
    </div>
  );
}
