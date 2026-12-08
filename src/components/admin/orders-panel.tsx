"use client";

import { useCallback, useEffect, useState } from "react";
import { formatNaira } from "@/lib/shared/money";
import { api } from "./admin-app";

type Row = {
  id: string;
  reference: string;
  status: string;
  fullName: string;
  email: string;
  phone: string | null;
  totalKobo: number;
  provider: string;
  createdAt: string;
  items: string | null;
  emailStatus: string | null;
  note: string | null;
};

const STATUS_STYLE: Record<string, string> = {
  paid: "bg-sun/90 text-night",
  pending: "bg-cream/15 text-cream",
  expired: "bg-cream/5 text-cream/50",
  failed: "bg-cream/5 text-cream/50",
  refund_pending: "bg-ember text-night",
  refunded: "bg-clay text-cream",
};

export function OrdersPanel() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ q, status });
    setRows(await api<Row[]>(`/api/admin/orders?${params}`).catch(() => []));
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function act(id: string, action: string) {
    setMsg(null);
    try {
      const r = await api<Record<string, unknown>>(`/api/admin/orders/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (action === "copy_link" && typeof r.link === "string") {
        await navigator.clipboard.writeText(r.link);
        setMsg("Ticket link copied — send it to the customer.");
      } else setMsg(`${action.replace("_", " ")}: ${JSON.stringify(r)}`);
      void load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, email, reference or ticket code"
          className="min-w-[16rem] flex-1 rounded-xl border border-cream/15 bg-umber/50 px-4 py-3 text-sm focus:border-sun focus:outline-none"
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-cream/15 bg-umber/50 px-4 py-3 text-sm">
          <option value="">All statuses</option>
          {Object.keys(STATUS_STYLE).map((s) => (
            <option key={s} value={s}>{s.replace("_", " ")}</option>
          ))}
        </select>
      </div>
      {msg && <p className="mt-4 rounded-xl bg-umber/70 p-3 text-sm">{msg}</p>}
      <div className="mt-6 overflow-x-auto rounded-2xl border border-cream/12">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-umber/70 text-xs uppercase tracking-wider text-cream/60">
            <tr>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Tickets</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream/10">
            {rows?.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-medium">{r.fullName}</p>
                  <p className="text-cream/60">{r.email}</p>
                  <p className="font-mono text-xs text-cream/40">{r.reference} · {r.provider}</p>
                </td>
                <td className="px-4 py-3 text-cream/80">{r.items}</td>
                <td className="px-4 py-3 tabular-nums">{formatNaira(r.totalKobo)}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[r.status] ?? ""}`}>{r.status.replace("_", " ")}</span>
                  {r.emailStatus && <p className="mt-1 text-xs text-cream/50">email: {r.emailStatus}</p>}
                  {r.note && <p className="mt-1 max-w-[14rem] text-xs text-cream/50">{r.note}</p>}
                </td>
                <td className="space-x-2 whitespace-nowrap px-4 py-3">
                  {r.status === "paid" && (
                    <>
                      <Btn onClick={() => act(r.id, "resend_email")}>Resend email</Btn>
                      <Btn onClick={() => act(r.id, "copy_link")}>Copy link</Btn>
                    </>
                  )}
                  {(r.status === "pending" || r.status === "expired") && <Btn onClick={() => act(r.id, "reconcile")}>Check payment</Btn>}
                  {r.status === "refund_pending" && <Btn onClick={() => act(r.id, "retry_refund")}>Retry refund</Btn>}
                </td>
              </tr>
            ))}
            {rows?.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-cream/50">No orders found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Btn(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className="rounded-full border border-cream/20 px-3 py-1.5 text-xs hover:border-sun hover:text-sun" />;
}
