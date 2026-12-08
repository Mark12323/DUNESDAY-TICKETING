"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { EVENT } from "@/lib/shared/event";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), mins: Math.floor((s % 3600) / 60), secs: s % 60 };
}

export function Countdown() {
  const target = Date.parse(EVENT.dateISO);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock starts on the client only (avoids hydration mismatch)
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (now !== null && now >= target) {
    return <p className="font-display text-2xl font-semibold text-sun">It&apos;s DUNESDAY. See you at the cinema.</p>;
  }
  const p = parts(now === null ? 0 : target - now);
  const cells: [string, number][] = [
    ["days", p.days],
    ["hours", p.hours],
    ["mins", p.mins],
    ["secs", p.secs],
  ];

  return (
    <div className="flex gap-3 sm:gap-5" role="timer" aria-label="Time until opening day">
      {cells.map(([label, value]) => (
        <div key={label} className="w-[4.4rem] rounded-2xl border border-cream/15 bg-umber/60 px-2 py-3 text-center backdrop-blur sm:w-24 sm:py-4">
          <div className="relative h-9 overflow-hidden font-display text-3xl font-semibold tabular-nums text-cream sm:h-12 sm:text-5xl">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={now === null ? "–" : value}
                initial={{ y: "100%", opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "-100%", opacity: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0"
              >
                {now === null ? "–" : String(value).padStart(2, "0")}
              </motion.span>
            </AnimatePresence>
          </div>
          <div className="mt-1 text-[0.7rem] uppercase tracking-[0.2em] text-cream/60">{label}</div>
        </div>
      ))}
    </div>
  );
}
