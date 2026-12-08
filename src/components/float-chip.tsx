"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

/** Glassy label with a sun-coloured icon well, the building block for every floating element. */
export function Chip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-cream/20 bg-umber/45 py-1 pl-1 pr-3.5 font-display text-xs font-medium text-cream shadow-[0_10px_34px_-10px_rgba(28,11,4,0.75)] backdrop-blur-md sm:text-[0.8rem]">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sun text-umber">{icon}</span>
      {children}
    </span>
  );
}

/**
 * A chip tethered to a point: ringed dot on the anchor, a hairline, then the chip.
 * Place the wrapper's top-left corner exactly on the anchor.
 */
export function TetheredChip({
  dir = "right",
  icon,
  children,
}: {
  dir?: "left" | "right";
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  const left = dir === "left";
  return (
    <span className={`flex -translate-y-1/2 items-center ${left ? "-translate-x-full flex-row-reverse" : ""}`}>
      <span
        className={`size-2.5 shrink-0 rounded-full bg-cream shadow-[0_0_0_4px_rgba(253,240,213,0.25),0_0_14px_rgba(255,217,138,0.9)] ${left ? "-mr-[5px]" : "-ml-[5px]"}`}
      />
      <span className={`h-px w-8 sm:w-14 ${left ? "bg-gradient-to-l" : "bg-gradient-to-r"} from-cream/90 to-cream/25`} />
      <Chip icon={icon}>{children}</Chip>
    </span>
  );
}

/**
 * Drifts its children in from one side as it enters the viewport and back out as it leaves,
 * with a little vertical parallax. Position it absolutely inside a relative parent.
 */
export function ScrollFloat({
  from = "left",
  className,
  floatDelay = 0,
  children,
}: {
  from?: "left" | "right";
  className?: string;
  floatDelay?: number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const s = from === "left" ? -1 : 1;
  const x = useTransform(scrollYProgress, [0, 0.3, 0.7, 1], [s * 140, 0, 0, s * 140]);
  const y = useTransform(scrollYProgress, [0, 1], [60, -60]);
  const opacity = useTransform(scrollYProgress, [0.05, 0.28, 0.72, 0.95], [0, 1, 1, 0]);

  return (
    <motion.div ref={ref} aria-hidden style={reduce ? undefined : { x, y, opacity }} className={`pointer-events-none absolute z-20 ${className ?? ""}`}>
      <span className="block animate-float" style={{ animationDelay: `${floatDelay}s` }}>
        {children}
      </span>
    </motion.div>
  );
}
