"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";

type Partner = { id: string; name: string; websiteUrl: string | null; logoUrl: string };

/** Partner logos come from the database (managed in /admin), so new partners appear without a redeploy. */
export function PartnerStrip({ variant = "hero" }: { variant?: "hero" | "section" }) {
  const [partners, setPartners] = useState<Partner[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/partners")
      .then((r) => (r.ok ? r.json() : []))
      .then((p: Partner[]) => alive && setPartners(p))
      .catch(() => alive && setPartners([]));
    return () => {
      alive = false;
    };
  }, []);

  if (!partners) return <div className={variant === "hero" ? "h-10 sm:h-12" : "h-16"} />;
  if (partners.length === 0) return null;

  const hero = variant === "hero";
  return (
    <ul
      className={
        hero
          ? "flex flex-wrap items-center justify-center gap-x-8 gap-y-3 sm:gap-x-12"
          : "flex flex-wrap items-center justify-center gap-x-12 gap-y-8 sm:gap-x-16"
      }
      aria-label="Partners"
    >
      {partners.map((p, i) => {
        const img = (
          // eslint-disable-next-line @next/next/no-img-element -- logos are DB-served and already sized; next/image adds nothing here
          <img
            src={p.logoUrl}
            alt={p.name}
            loading={hero ? "eager" : "lazy"}
            className={
              hero
                ? "h-7 w-auto max-w-[150px] object-contain opacity-60 transition-opacity duration-300 hover:opacity-100 sm:h-9 sm:max-w-[190px]"
                : "h-10 w-auto max-w-[200px] object-contain opacity-80 transition-opacity duration-300 hover:opacity-100 sm:h-12"
            }
          />
        );
        return (
          <motion.li
            key={p.id}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 + i * 0.12, duration: 0.8, ease: "easeOut" }}
          >
            {p.websiteUrl ? (
              <a href={p.websiteUrl} target="_blank" rel="noopener noreferrer" aria-label={p.name}>
                {img}
              </a>
            ) : (
              img
            )}
          </motion.li>
        );
      })}
    </ul>
  );
}
