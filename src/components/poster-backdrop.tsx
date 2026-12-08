"use client";

import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { PopcornIcon, SeatIcon, SparkIcon } from "./icons";
import { TetheredChip } from "./float-chip";
import type { Availability } from "./use-availability";

// Deterministic pseudo-random so server and client render identical particles.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
const rand = seeded(1812);
const DUST = Array.from({ length: 34 }, () => ({
  left: rand() * 100,
  top: 35 + rand() * 60,
  size: 1 + rand() * 2.6,
  dur: 9 + rand() * 12,
  delay: -rand() * 20,
  drift: 30 + rand() * 90,
}));

/**
 * Soft blurred patches over the type printed into the poster artwork (in % of the poster),
 * so the live, animated hero copy on top doesn't fight a second copy underneath.
 */
const VEILS = [
  { x: 12, y: -3, w: 76, h: 17 }, // partner logos + date
  { x: 10, y: 11, w: 84, h: 16 }, // "save 5k on opening day"
  { x: 40, y: 23, w: 20, h: 42 }, // vertical DUNESDAY
  { x: -8, y: 71, w: 40, h: 33 }, // 30K / 20K / popcorn
  { x: 55, y: 87, w: 50, h: 16 }, // venue address
  { x: 36, y: 92, w: 28, h: 10 }, // FILMED FOR IMAX
];

type Anchor = { x: number; y: number; dir: "left" | "right"; icon: React.ReactNode; label: string };

/**
 * The poster as a full-screen, fixed backdrop. It sits behind the whole page: the hero floats over
 * it, then it slowly zooms and dims as later sections scroll in over the top. Tethered chips are
 * pinned to points on the artwork (the characters, the sun) and slide away as you leave the hero.
 */
export function PosterBackdrop({ data }: { data: Availability | null }) {
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const scale = useTransform(scrollY, [0, 1100], [1.06, 1.2]);
  const lift = useTransform(scrollY, [0, 1100], [0, -50]);
  const dim = useTransform(scrollY, [0, 450, 1000], [0.12, 0.5, 0.8]);
  const chipsOpacity = useTransform(scrollY, [0, 260, 620], [1, 1, 0]);
  const outLeft = useTransform(scrollY, [0, 620], [0, -160]);
  const outRight = useTransform(scrollY, [0, 620], [0, 160]);

  const seats = (id: string) => {
    const s = data?.screenings.find((x) => x.id === id);
    return s ? `${s.available} seats left` : "206 seats";
  };
  const anchors: Anchor[] = [
    { x: 24, y: 50.5, dir: "left", icon: <SeatIcon />, label: `Dune · ${seats("dune")}` },
    { x: 79.5, y: 47, dir: "left", icon: <SeatIcon />, label: `Doom · ${seats("doom")}` },
    { x: 72, y: 57, dir: "left", icon: <SparkIcon />, label: "After party access" },
    { x: 31, y: 58, dir: "left", icon: <PopcornIcon />, label: "Popcorn & drink included" },
  ];

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-night">
      {/* A 4:5 box that always covers the viewport, so % positions map onto the artwork itself. */}
      <motion.div
        style={reduce ? { scale: 1.06 } : { scale, y: lift }}
        className="absolute left-1/2 top-1/2 aspect-[4/5] w-[max(100vw,80svh)] -translate-x-1/2 -translate-y-1/2 origin-[50%_58%]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 1.08 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 2.2, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0"
        >
          <Image
            src="/poster.jpg"
            alt=""
            fill
            preload
            fetchPriority="high"
            sizes="(min-aspect-ratio: 4/5) 100vw, 80vh"
            className="object-cover"
          />
        </motion.div>

        {VEILS.map((v, i) => (
          <div
            key={i}
            className="veil absolute bg-[#b4521c]/15 backdrop-blur-[30px]"
            style={{ left: `${v.x}%`, top: `${v.y}%`, width: `${v.w}%`, height: `${v.h}%` }}
          />
        ))}

        {/* Our halo, breathing over the poster's own ring */}
        <div className="absolute left-1/2 top-[61.5%] w-[92%] -translate-x-1/2 -translate-y-1/2">
          <div className="animate-halo aspect-square w-full rounded-full border border-cream/25 shadow-[0_0_90px_8px_rgba(255,217,138,0.12),inset_0_0_140px_rgba(255,217,138,0.14)]" />
        </div>

        {/* Tethered chips pinned to the artwork */}
        {anchors.map((a, i) => (
          <motion.div
            key={a.label.split(" ·")[0]}
            style={{
              left: `${a.x}%`,
              top: `${a.y}%`,
              ...(reduce ? {} : { opacity: chipsOpacity, x: a.dir === "left" ? outLeft : outRight }),
            }}
            // Desktop only: on phones the hero copy fills the screen and the chips would sit on top of it.
            className="absolute hidden md:block"
          >
            <div>
              <motion.div
                initial={{ opacity: 0, x: a.dir === "left" ? 24 : -24 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 2.4 + i * 0.18 }}
              >
                <span className="block animate-float" style={{ animationDelay: `${-i * 3.5}s` }}>
                  <TetheredChip dir={a.dir} icon={a.icon}>
                    {a.label}
                  </TetheredChip>
                </span>
              </motion.div>
            </div>
          </motion.div>
        ))}
      </motion.div>

      {/* Readability: dark at the top and bottom edges, then the whole thing dims as you scroll on */}
      {/* Phones get a deeper top fade: backdrop blur weakens near the screen edge, so the poster's printed
          "on opening day + after party" could otherwise ghost through beside the hero copy. */}
      <div className="absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-night/90 via-night/60 to-transparent sm:h-[38%] sm:from-night/85 sm:via-night/35" />
      <div className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-night/90 via-night/40 to-transparent" />
      <motion.div style={{ opacity: reduce ? 0.5 : dim }} className="absolute inset-0 bg-night" />

      {/* Blowing sand */}
      <div className="absolute inset-0 motion-reduce:hidden">
        {DUST.map((d, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-sun"
            style={
              {
                left: `${d.left}%`,
                top: `${d.top}%`,
                width: d.size,
                height: d.size,
                opacity: 0,
                animation: `dust ${d.dur}s linear ${d.delay}s infinite`,
                "--drift": `${d.drift}px`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <style>{`@keyframes dust{0%{transform:translate3d(0,0,0);opacity:0}15%{opacity:.75}85%{opacity:.5}100%{transform:translate3d(var(--drift),-60px,0);opacity:0}}`}</style>
    </div>
  );
}
