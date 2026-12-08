"use client";

import { useEffect, useState } from "react";
import { formatNaira } from "@/lib/shared/money";
import { api } from "./admin-app";

type Stats = {
  availability: { screenings: { id: string; title: string; capacity: number; available: number; sold: number; held: number }[] };
  money: { revenueKobo: number; paidOrders: number; pendingOrders: number; refundPending: number; refunded: number };
  passes: { productId: string; name: string; sold: number }[];
  checkins: { screeningId: string; checkedIn: number }[];
  emails: { failed: number; pending: number };
  provider: string;
};

export function OverviewPanel() {
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api<Stats>("/api/admin/stats")
        .then((d) => alive && (setS(d), setError(null)))
        .catch((e) => alive && setError(e.message));
    void load();
    const t = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (error) return <p className="text-ember">{error}</p>;
  if (!s) return <p className="text-cream/60">Loading…</p>;

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue (paid)" value={formatNaira(s.money.revenueKobo)} />
        <Stat label="Paid orders" value={String(s.money.paidOrders)} />
        <Stat label="Awaiting payment" value={String(s.money.pendingOrders)} />
        <Stat label="Payment gateway" value={s.provider} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {s.availability.screenings.map((sc) => {
          const checked = s.checkins.find((c) => c.screeningId === sc.id)?.checkedIn ?? 0;
          return (
            <div key={sc.id} className="rounded-2xl border border-cream/12 bg-umber/50 p-6">
              <p className="font-display text-lg font-semibold">{sc.title}</p>
              <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-night">
                <div className="bg-sun" style={{ width: `${(sc.sold / sc.capacity) * 100}%` }} title="Sold" />
                <div className="bg-ember/70" style={{ width: `${(sc.held / sc.capacity) * 100}%` }} title="Held" />
              </div>
              <dl className="mt-4 grid grid-cols-4 gap-2 text-center text-sm">
                <Mini label="Sold" value={sc.sold} />
                <Mini label="Held" value={sc.held} />
                <Mini label="Left" value={sc.available} />
                <Mini label="Checked in" value={checked} />
              </dl>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-cream/12 bg-umber/50 p-6">
          <p className="font-display font-semibold">Tickets sold by type</p>
          <ul className="mt-3 space-y-2 text-sm">
            {s.passes.map((p) => (
              <li key={p.productId} className="flex justify-between">
                <span className="text-cream/80">{p.name}</span>
                <span className="tabular-nums">{p.sold}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-cream/12 bg-umber/50 p-6">
          <p className="font-display font-semibold">Needs attention</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li className="flex justify-between"><span className="text-cream/80">Refunds pending</span><Flag n={s.money.refundPending} /></li>
            <li className="flex justify-between"><span className="text-cream/80">Refunded</span><span>{s.money.refunded}</span></li>
            <li className="flex justify-between"><span className="text-cream/80">Ticket emails failing</span><Flag n={s.emails.failed} /></li>
            <li className="flex justify-between"><span className="text-cream/80">Emails queued</span><span>{s.emails.pending}</span></li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-cream/12 bg-umber/50 p-5">
      <p className="text-xs uppercase tracking-widest text-cream/50">{label}</p>
      <p className="mt-2 font-display text-2xl font-semibold capitalize">{value}</p>
    </div>
  );
}
function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-cream/50">{label}</dt>
      <dd className="font-display text-xl tabular-nums">{value}</dd>
    </div>
  );
}
function Flag({ n }: { n: number }) {
  return <span className={n > 0 ? "rounded-full bg-ember px-2 font-semibold text-night" : ""}>{n}</span>;
}
