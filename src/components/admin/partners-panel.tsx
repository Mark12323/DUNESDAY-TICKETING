"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./admin-app";

type Partner = { id: string; name: string; websiteUrl: string | null; sortOrder: number; active: boolean; logoUrl: string };

export function PartnersPanel() {
  const [list, setList] = useState<Partner[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(() => api<Partner[]>("/api/admin/partners").then(setList).catch((e) => setMsg(e.message)), []);
  useEffect(() => {
    void load();
  }, [load]);

  async function patch(id: string, fields: Record<string, string | Blob>) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    try {
      await api(`/api/admin/partners/${id}`, { method: "PATCH", body: fd });
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function move(index: number, dir: -1 | 1) {
    const other = list[index + dir];
    if (!other) return;
    const a = list[index];
    await patch(a.id, { sortOrder: String(other.sortOrder) });
    await patch(other.id, { sortOrder: String(a.sortOrder === other.sortOrder ? a.sortOrder + dir : a.sortOrder) });
  }

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/partners", { method: "POST", body: new FormData(e.currentTarget) });
      formRef.current?.reset();
      setMsg("Partner added — it's live on the site now.");
      await load();
    } catch (err) {
      setMsg((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <div>
        <p className="mb-3 text-sm text-cream/60">Logos show on the site in this order. Transparent PNG or SVG in a light colour looks best on the dark background.</p>
        <ul className="space-y-3">
          {list.map((p, i) => (
            <li key={p.id} className={`flex items-center gap-4 rounded-2xl border border-cream/12 bg-umber/50 p-4 ${p.active ? "" : "opacity-50"}`}>
              <div className="grid h-14 w-32 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,#7a3412,#3a1a0c)] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.name}</p>
                <p className="truncate text-xs text-cream/50">{p.websiteUrl ?? "no link"}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-1.5">
                <Small onClick={() => move(i, -1)} disabled={i === 0} label="Move up">↑</Small>
                <Small onClick={() => move(i, 1)} disabled={i === list.length - 1} label="Move down">↓</Small>
                <Small onClick={() => patch(p.id, { active: String(!p.active) })} label={p.active ? "Hide" : "Show"}>{p.active ? "Hide" : "Show"}</Small>
                <label className="cursor-pointer rounded-full border border-cream/20 px-3 py-1.5 text-xs hover:border-sun">
                  Replace logo
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => e.target.files?.[0] && patch(p.id, { logo: e.target.files[0] })} />
                </label>
                <Small
                  onClick={async () => {
                    if (!confirm(`Remove ${p.name} from the site?`)) return;
                    await api(`/api/admin/partners/${p.id}`, { method: "DELETE" }).catch((e) => setMsg(e.message));
                    await load();
                  }}
                  label="Delete"
                >
                  Delete
                </Small>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <form ref={formRef} onSubmit={add} className="h-fit space-y-4 rounded-2xl border border-cream/12 bg-umber/50 p-6">
        <p className="font-display text-lg font-semibold">Add a partner</p>
        <label className="block text-sm">
          <span className="mb-1 block text-cream/70">Name</span>
          <input name="name" required maxLength={80} className="w-full rounded-xl border border-cream/15 bg-night/60 px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-cream/70">Website (optional)</span>
          <input name="websiteUrl" type="url" placeholder="https://" className="w-full rounded-xl border border-cream/15 bg-night/60 px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-cream/70">Logo (PNG, JPEG, WebP or SVG, max 1 MB)</span>
          <input name="logo" type="file" required accept="image/png,image/jpeg,image/webp,image/svg+xml" className="w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-cream file:px-4 file:py-2 file:text-umber" />
        </label>
        <button disabled={busy} className="w-full rounded-full bg-sun py-3 font-display font-bold text-umber hover:bg-cream disabled:opacity-60">
          {busy ? "Uploading…" : "Add partner"}
        </button>
        {msg && <p className="text-sm text-cream/80">{msg}</p>}
      </form>
    </div>
  );
}

function Small({ children, label, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...props} aria-label={label} className="rounded-full border border-cream/20 px-3 py-1.5 text-xs hover:border-sun disabled:opacity-30">
      {children}
    </button>
  );
}
