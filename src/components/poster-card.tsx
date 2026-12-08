"use client";

import Image from "next/image";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";

/** The event poster with a gentle 3D tilt that follows the pointer. */
export function PosterCard() {
  const x = useMotionValue(0.5);
  const y = useMotionValue(0.5);
  const rx = useSpring(useTransform(y, [0, 1], [7, -7]), { stiffness: 120, damping: 18 });
  const ry = useSpring(useTransform(x, [0, 1], [-9, 9]), { stiffness: 120, damping: 18 });
  const glareX = useTransform(x, [0, 1], ["0%", "100%"]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 60, rotate: -2 }}
      whileInView={{ opacity: 1, y: 0, rotate: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-sm [perspective:1200px] sm:max-w-md"
    >
      <motion.div
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          x.set((e.clientX - r.left) / r.width);
          y.set((e.clientY - r.top) / r.height);
        }}
        onPointerLeave={() => {
          x.set(0.5);
          y.set(0.5);
        }}
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        className="relative overflow-hidden rounded-[1.4rem] shadow-[0_40px_120px_-30px_rgba(245,166,35,0.55)] ring-1 ring-cream/15"
      >
        <Image
          src="/poster.jpg"
          alt="DUNESDAY poster: save 5k on opening day plus after party. 30K Dune and Doom, 20K Dune or Doom, large popcorn and drink included. Genesis Deluxe Cinemas, Tombia Street, GRA, Port Harcourt."
          width={1600}
          height={2000}
          sizes="(min-width: 640px) 28rem, 90vw"
          className="h-auto w-full"
        />
        <motion.div
          aria-hidden
          style={{ left: glareX }}
          className="pointer-events-none absolute -top-1/4 h-[150%] w-1/3 -translate-x-1/2 rotate-12 bg-gradient-to-r from-transparent via-white/15 to-transparent mix-blend-overlay"
        />
      </motion.div>
    </motion.div>
  );
}
