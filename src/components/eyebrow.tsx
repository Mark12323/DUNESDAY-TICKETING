/** Section label as a small glass pill with a sun dot. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={`inline-flex items-center gap-2.5 rounded-full border border-cream/15 bg-umber/40 px-3.5 py-1.5 font-display text-[0.68rem] font-semibold tracking-[0.3em] text-sun backdrop-blur-md ${className ?? ""}`}
    >
      <span className="size-1.5 rounded-full bg-sun shadow-[0_0_10px_rgba(255,217,138,0.9)]" aria-hidden />
      {children}
    </p>
  );
}
