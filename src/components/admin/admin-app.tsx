"use client";

import { useEffect, useState } from "react";
import { CheckInPanel } from "./checkin-panel";
import { OrdersPanel } from "./orders-panel";
import { OverviewPanel } from "./overview-panel";
import { PartnersPanel } from "./partners-panel";

type Role = "admin" | "staff" | null;
type Tab = "overview" | "orders" | "partners" | "checkin";

export async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message ?? `Request failed (${res.status})`);
  return body as T;
}

export function AdminApp() {
  const [role, setRole] = useState<Role | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("overview");

  useEffect(() => {
    api<{ role: Role }>("/api/admin/session")
      .then((r) => {
        setRole(r.role);
        if (r.role === "staff") setTab("checkin");
      })
      .catch(() => setRole(null));
  }, []);

  if (role === undefined) return <main className="min-h-dvh bg-night" />;
  if (!role) return <Login onLogin={(r) => { setRole(r); setTab(r === "staff" ? "checkin" : "overview"); }} />;

  const tabs: [Tab, string][] =
    role === "admin"
      ? [["overview", "Overview"], ["orders", "Orders"], ["partners", "Partners"], ["checkin", "Check-in"]]
      : [["checkin", "Check-in"]];

  return (
    <main className="min-h-dvh bg-night px-4 pb-16 pt-6 sm:px-8">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-display text-lg tracking-[0.4em] text-cream">DUNESDAY</p>
          <p className="text-xs uppercase tracking-widest text-cream/50">Box office · {role}</p>
        </div>
        <nav className="flex flex-wrap gap-1 rounded-full border border-cream/15 bg-umber/60 p-1">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${tab === id ? "bg-cream text-umber" : "text-cream/80 hover:text-cream"}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <button
          onClick={async () => {
            await api("/api/admin/session", { method: "DELETE" }).catch(() => {});
            setRole(null);
          }}
          className="text-sm text-cream/60 underline-offset-4 hover:underline"
        >
          Sign out
        </button>
      </header>
      <div className="mx-auto mt-8 max-w-6xl">
        {tab === "overview" && <OverviewPanel />}
        {tab === "orders" && <OrdersPanel />}
        {tab === "partners" && <PartnersPanel />}
        {tab === "checkin" && <CheckInPanel />}
      </div>
    </main>
  );
}

function Login({ onLogin }: { onLogin: (role: Role) => void }) {
  const [mode, setMode] = useState<"admin" | "staff">("admin");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const secret = String(new FormData(e.currentTarget).get("secret") ?? "");
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ role: Role }>("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "admin" ? { password: secret } : { pin: secret }),
      });
      onLogin(r.role);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_top,#7a3412,#1c0b04_70%)] p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-[1.6rem] border border-cream/15 bg-night/70 p-8 backdrop-blur">
        <p className="text-center font-display text-xl tracking-[0.4em] text-cream">DUNESDAY</p>
        <p className="mt-1 text-center text-xs uppercase tracking-widest text-cream/50">Box office</p>
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-umber/70 p-1 text-sm">
          {(["admin", "staff"] as const).map((m) => (
            <button type="button" key={m} onClick={() => setMode(m)} className={`rounded-full py-2 ${mode === m ? "bg-cream text-umber" : "text-cream/70"}`}>
              {m === "admin" ? "Admin" : "Door staff"}
            </button>
          ))}
        </div>
        <label className="mt-6 block">
          <span className="mb-1.5 block text-sm text-cream/80">{mode === "admin" ? "Password" : "Staff PIN"}</span>
          <input
            name="secret"
            type="password"
            inputMode={mode === "staff" ? "numeric" : undefined}
            autoComplete={mode === "admin" ? "current-password" : "off"}
            required
            className="w-full rounded-xl border border-cream/15 bg-night/60 px-4 py-3 text-cream focus:border-sun focus:outline-none"
          />
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}
        <button disabled={busy} className="mt-6 w-full rounded-full bg-sun py-3 font-display font-bold text-umber hover:bg-cream disabled:opacity-60">
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
