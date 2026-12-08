export function formatNaira(kobo: number, opts: { compact?: boolean } = {}): string {
  const naira = kobo / 100;
  if (opts.compact && naira >= 1000 && naira % 1000 === 0) return `₦${naira / 1000}K`;
  return `₦${naira.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}
