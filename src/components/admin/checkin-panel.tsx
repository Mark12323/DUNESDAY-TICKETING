"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./admin-app";

type Result =
  | { ok: true; code: string; productName: string; holder: string; film: string; seat: string }
  | { ok: false; reason: string; message: string; detail?: { code?: string; holder?: string; at?: string } };

export function CheckInPanel() {
  const [film, setFilm] = useState<"dune" | "doom">("dune");
  const [result, setResult] = useState<(Result & { seq: number }) | null>(null);
  const seq = useRef(0);
  const [camera, setCamera] = useState<"off" | "on" | "error">("off");
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<{ stop: () => void; destroy: () => void } | null>(null);
  const lastScan = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const filmRef = useRef(film);
  useEffect(() => {
    filmRef.current = film;
  }, [film]);

  const submit = useCallback(async (payload: { qr?: string; code?: string }) => {
    try {
      const r = await api<Result>("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ screeningId: filmRef.current, ...payload }),
      });
      setResult({ ...r, seq: ++seq.current });
      if ("vibrate" in navigator) navigator.vibrate(r.ok ? 80 : [60, 60, 60]);
    } catch (e) {
      setResult({ ok: false, reason: "error", message: (e as Error).message, seq: ++seq.current });
    }
  }, []);

  async function startCamera() {
    if (!videoRef.current) return;
    try {
      const { default: QrScanner } = await import("qr-scanner");
      const scanner = new QrScanner(
        videoRef.current,
        (res) => {
          const now = Date.now();
          // Ignore the same code held in front of the camera for 3s.
          if (res.data === lastScan.current.value && now - lastScan.current.at < 3000) return;
          lastScan.current = { value: res.data, at: now };
          void submit({ qr: res.data });
        },
        { preferredCamera: "environment", highlightScanRegion: true, maxScansPerSecond: 5 },
      );
      await scanner.start();
      scannerRef.current = scanner;
      setCamera("on");
    } catch {
      setCamera("error");
    }
  }

  useEffect(() => () => scannerRef.current?.destroy(), []);

  return (
    <div className="mx-auto max-w-xl">
      <div className="grid grid-cols-2 gap-1 rounded-full border border-cream/15 bg-umber/60 p-1">
        {(["dune", "doom"] as const).map((f) => (
          <button key={f} onClick={() => setFilm(f)} className={`rounded-full py-3 font-display font-semibold ${film === f ? "bg-cream text-umber" : "text-cream/70"}`}>
            {f === "dune" ? "Dune door" : "Doom door"}
          </button>
        ))}
      </div>

      <div className="relative mt-6 aspect-square overflow-hidden rounded-[1.6rem] border border-cream/15 bg-umber/60">
        <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
        {camera !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div>
              <button onClick={startCamera} className="rounded-full bg-sun px-6 py-3 font-display font-bold text-umber">
                Start camera
              </button>
              {camera === "error" && <p className="mt-3 text-sm text-ember">Camera unavailable — allow camera access or type the code below.</p>}
            </div>
          </div>
        )}
        <AnimatePresence>
          {result && (
            <motion.div
              key={result.seq}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setResult(null)}
              className={`absolute inset-0 grid cursor-pointer place-items-center p-6 text-center ${result.ok ? "bg-[#0f7a4a]/95" : "bg-[#9b1c1c]/95"}`}
              role="status"
            >
              <div>
                <p className="font-display text-5xl font-bold">{result.ok ? "ADMIT" : "STOP"}</p>
                {result.ok ? (
                  <>
                    <p className="mt-3 text-xl">{result.holder}</p>
                    <p className="mt-1 text-sm opacity-85">{result.productName} · {result.film} · {result.code}</p>
                  </>
                ) : (
                  <>
                    <p className="mt-3 text-xl">{result.message}</p>
                    {result.detail?.at && <p className="mt-1 text-sm opacity-85">at {new Date(result.detail.at).toLocaleTimeString()}</p>}
                    {result.detail?.holder && <p className="text-sm opacity-85">{result.detail.holder} · {result.detail.code}</p>}
                  </>
                )}
                <p className="mt-6 text-xs opacity-70">Tap to scan next</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
          if (code) void submit({ code });
          e.currentTarget.reset();
        }}
        className="mt-6 flex gap-2"
      >
        <input name="code" placeholder="Or type code, e.g. DNS-7K3Q-9XPA" autoCapitalize="characters" className="flex-1 rounded-xl border border-cream/15 bg-umber/50 px-4 py-3 font-mono uppercase" />
        <button className="rounded-xl bg-cream px-5 font-semibold text-umber">Check</button>
      </form>
    </div>
  );
}
