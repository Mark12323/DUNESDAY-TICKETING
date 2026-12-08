"use client";

import { motion } from "motion/react";
import { EVENT } from "@/lib/shared/event";
import { TicketIcon } from "./icons";
import { PartnerStrip } from "./partner-strip";
import { PosterBackdrop } from "./poster-backdrop";
import { useAvailability } from "./use-availability";

const LETTERS = "DUNESDAY".split("");
const ease = [0.16, 1, 0.3, 1] as const;

export function Hero() {
  const { data } = useAvailability(15_000);

  return (
    // No `isolate` here: the fixed backdrop must join the page-level stacking context so every
    // later section paints over it.
    <section className="relative flex min-h-[100svh] flex-col overflow-hidden" aria-labelledby="hero-title">
      <PosterBackdrop data={data} />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pb-8 pt-6 sm:px-8 sm:pt-8">
        <PartnerStrip />

        <motion.p
          initial={{ opacity: 0, letterSpacing: "0.6em" }}
          animate={{ opacity: 0.8, letterSpacing: "0.25em" }}
          transition={{ duration: 1.6, ease, delay: 0.3 }}
          className="mt-6 text-center font-display text-xl font-medium text-cream/80 sm:mt-8 sm:text-3xl"
        >
          <span className="sr-only">{EVENT.dateLabel}</span>
          <span aria-hidden>{EVENT.posterDate}</span>
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, ease, delay: 0.7 }}
          className="mt-8 flex items-center justify-center gap-3 sm:mt-10 sm:gap-6"
        >
          <span className="font-display text-4xl font-semibold tracking-tight text-cream sm:text-7xl">save</span>
          <span className="shine font-display text-6xl font-bold leading-none tracking-tight sm:text-[8.5rem]">5k</span>
          <span className="max-w-[9rem] font-display text-sm font-medium leading-snug text-cream sm:max-w-none sm:text-2xl">
            on opening day
            <br />+ after party
          </span>
        </motion.div>

        {/* Vertical DUNESDAY, letter by letter, like the poster */}
        <h1 id="hero-title" className="relative mx-auto mt-6 flex flex-col items-center sm:mt-8" aria-label="DUNESDAY">
          {LETTERS.map((ch, i) => (
            <motion.span
              key={i}
              aria-hidden
              initial={{ opacity: 0, y: 18, filter: "blur(8px)" }}
              animate={{ opacity: 0.9, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.9, ease, delay: 1.1 + i * 0.12 }}
              className="font-display text-[1.9rem] font-extralight leading-[1.06] text-cream [text-shadow:0_0_22px_rgba(58,26,12,0.55)] sm:text-[2.9rem]"
            >
              {ch}
            </motion.span>
          ))}
        </h1>

        <div className="mt-auto grid gap-8 pt-10 [text-shadow:0_2px_18px_rgba(42,18,8,0.6)] sm:grid-cols-[1fr_auto] sm:items-end">
          <motion.div
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 1.1, ease, delay: 2.1 }}
            className="space-y-3"
          >
            <PriceLine price="30K" label="Dune & Doom" />
            <PriceLine price="20K" label="Dune / Doom" />
            <div className="flex items-center gap-3 pt-1 font-display text-sm font-medium leading-tight text-cream sm:text-base">
              <span className="text-3xl font-light" aria-hidden>+</span>
              <span>
                Large Popcorn &amp;
                <br />
                Drink Included
              </span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 1.1, ease, delay: 2.3 }}
            className="flex flex-col items-start gap-5 sm:items-end sm:text-right"
          >
            <address className="font-display text-base font-medium not-italic leading-snug text-cream sm:text-xl">
              {EVENT.venue}
              <br />
              {EVENT.address[0]}
              <br />
              {EVENT.address[1]}.
            </address>
            <a
              href="#tickets"
              className="group inline-flex items-center gap-3 rounded-full bg-cream py-1.5 pl-1.5 pr-6 font-display text-base font-semibold text-umber shadow-[0_10px_40px_-10px_rgba(255,217,138,0.7)] transition hover:bg-sun active:scale-[0.98]"
            >
              <span className="grid size-10 place-items-center rounded-full bg-umber text-sun transition-transform duration-500 group-hover:rotate-[-12deg]">
                <TicketIcon />
              </span>
              Get tickets
              <span className="transition-transform group-hover:translate-x-1" aria-hidden>→</span>
            </a>
            {data && (
              <p className="text-xs text-cream/75 sm:text-sm" aria-live="polite">
                {data.screenings.map((s) => `${s.shortTitle}: ${s.available} left`).join("  ·  ")}
              </p>
            )}
          </motion.div>
        </div>

        <p className="mt-8 text-center font-display text-xs font-semibold tracking-[0.2em] text-cream/70">
          FILMED FOR <span className="text-sm font-bold text-cream">IMAX</span>
        </p>
      </div>
    </section>
  );
}

function PriceLine({ price, label }: { price: string; label: string }) {
  return (
    <p className="font-display leading-none">
      <span className="block text-6xl font-bold tracking-tight text-cream sm:text-7xl">
        <span className="sr-only">₦</span>
        {price}
      </span>
      <span className="mt-1 block text-lg font-medium text-cream sm:text-xl">{label}</span>
    </p>
  );
}
