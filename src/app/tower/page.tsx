"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/ui";
import { OrderDrawer } from "./drawer";
import { useLiveUpdates } from "./live";
import { Button, field, type Snap } from "./kit";
import { SettingsView } from "./settings";
import { Reports } from "./reports";
import { Compliance } from "./compliance";
import { Cases } from "./cases";
import { Operations } from "./ops";
import { Business } from "./business";
import { RiderHub } from "./riderhub";
import { Customers, SupportChat } from "./customers";
import { Returns } from "./returns";
import { Activity, Board, Handover, Pharmacies, Queue } from "./views";

const LiveMap = dynamic(() => import("./live-map"), { ssr: false, loading: () => <p className="t-caption text-muted">Loading map…</p> });

/**
 * MedMate Order Control Tower (staff only). Watches every live order and lists only the ones that need a person.
 * Pharmacies, riders and the system move orders; staff step in on exceptions. Spec: "MedMate Order Control Tower Spec".
 */
type Me = { id: string; name: string; role: string; roleName: string };
type Demo = { id: string; name: string; role: string; pin: string }[] | null;
type Ways = { google: boolean; pin: boolean };
const TABS = [["queue", "Problems"], ["board", "Live board"], ["map", "Map"], ["pharmacies", "Pharmacies"], ["business", "Pharmacy business"], ["riders", "Riders"], ["customers", "Customers"], ["chat", "Support chat"], ["cases", "Complaints and refunds"], ["returns", "Returns"], ["ops", "Operations"], ["reports", "Reports"], ["compliance", "Compliance"], ["handover", "Shift handover"], ["activity", "Activity log"], ["settings", "Settings"]] as const;
type Tab = (typeof TABS)[number][0];
/** Safety refresh; changes arrive at once through the live update stream. */
const POLL_MS = 15000;

export default function Tower() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [demo, setDemo] = useState<Demo>(null);
  const [notice, setNotice] = useState("");
  const [ways, setWays] = useState<Ways>({ google: false, pin: true });
  useEffect(() => {
    fetch("/api/tower/session", { cache: "no-store" }).then((r) => r.json()).then((d: { staff: Me | null; idle?: boolean; demo: Demo; google?: boolean; pin?: boolean }) => {
      setMe(d.staff); setDemo(d.demo); setWays({ google: !!d.google, pin: d.pin !== false });
      const err = new URLSearchParams(window.location.search).get("err");
      if (err) { setNotice(err); window.history.replaceState(null, "", "/tower"); }
      if (d.idle) setNotice("Signed out after 30 minutes without activity. Sign in again.");
    }).catch(() => setMe(null));
  }, []);
  if (me === undefined) return <main className="flex min-h-dvh items-center justify-center"><p className="t-caption text-muted">Loading…</p></main>;
  if (!me) return <SignIn demo={demo} notice={notice} ways={ways} onIn={(m) => { setNotice(""); setMe(m); }} />;
  return <Shell me={me} onOut={(why) => { setNotice(why ?? ""); setMe(null); }} />;
}

function SignIn({ demo, notice, ways, onIn }: { demo: Demo; notice: string; ways: Ways; onIn: (m: Me) => void }) {
  const [id, setId] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/tower/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, pin }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { staff?: Me; error?: string };
    setBusy(false);
    if (r?.ok && d.staff) onIn(d.staff); else setErr(d?.error ?? "No connection");
  };
  return (
    <main className="brand-zone flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-white">
      <Wordmark size={30} dark />
      <p className="t-eyebrow text-gold">Order Control Tower</p>
      {ways.google && (
        <a href="/api/tower/google" className="flex h-12 w-full max-w-sm items-center justify-center gap-2 rounded-2xl bg-white font-semibold text-ink shadow-sh2">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.4 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-3.9-13.5-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>
          Sign in with Google
        </a>
      )}
      {!ways.pin && notice && <p className="t-caption max-w-sm rounded-lg bg-gold-50 px-3 py-2 font-semibold text-gold-ink" role="status">{notice}</p>}
      {ways.pin && <form className="flex w-full max-w-sm flex-col gap-3 rounded-3xl bg-surface p-5 text-ink" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Staff ID</span><input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" className={`${field} h-11`} /></label>
        <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">PIN</span><input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" className={`${field} h-11`} /></label>
        {notice && !err && <p className="t-caption rounded-lg bg-gold-50 px-3 py-2 font-semibold text-gold-ink" role="status">{notice}</p>}
        {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
        <Button type="submit" disabled={busy || !id || !pin}>Sign in</Button>
        <p className="t-caption text-muted">For MedMate operations staff only. Every action is recorded with your name.</p>
      </form>}
      {demo && (
        <div className="w-full max-w-sm rounded-2xl bg-white/10 p-4 text-sm">
          <p className="t-caption mb-2 text-mint-200">Local demo accounts (not available on a deployment):</p>
          {demo.map((d) => <button key={d.id} type="button" onClick={() => { setId(d.id); setPin(d.pin); }} className="flex w-full justify-between rounded-lg px-2 py-1 text-left hover:bg-white/10"><span>{d.name} · {d.role}</span><span className="font-mono text-gold">{d.id} / {d.pin}</span></button>)}
        </div>
      )}
    </main>
  );
}

function Shell({ me, onOut }: { me: Me; onOut: (why?: string) => void }) {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("queue");
  const [custKey, setCustKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [sound, setSound] = useState(true);
  const [stale, setStale] = useState(false);
  const [city, setCity] = useState("");
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tower/live${city ? `?city=${encodeURIComponent(city)}` : ""}`, { cache: "no-store" }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as (Snap & { error?: string }) | null;
    if (r?.status === 401) { onOut(d?.error); return; }
    if (!r?.ok || !d) { setStale(true); setErr(d?.error ?? "Can't reach the server. Showing the last known picture."); return; }
    setStale(false); setErr("");
    // A new urgent problem plays a short sound once (spec S1); amber and grey stay quiet.
    const reds = d.problems.filter((p) => p.level === "red").map((p) => p.id);
    if (seen.current && sound && reds.some((id) => !seen.current!.has(id))) beep();
    seen.current = new Set(reds);
    setSnap(d);
  }, [onOut, sound, city]);
  useEffect(() => { void load(); }, [load]);
  useLiveUpdates(() => void load(), POLL_MS);
  // Clicks and typing keep the session open (a heartbeat at most once a minute). A screen left alone signs out after
  // 30 minutes: the server refuses the next refresh, and the sign-in screen says why.
  useEffect(() => {
    let last = Date.now();
    const beat = () => {
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      void fetch("/api/tower/session", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
    };
    const evs = ["pointerdown", "keydown", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, beat, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, beat));
  }, []);
  const restoring = useRef<string | null | undefined>(undefined);
  useEffect(() => { try { const c = sessionStorage.getItem("tower-city"); if (c) setCity(c); } catch { /* ignore */ } }, []);
  useEffect(() => { try { { const t = sessionStorage.getItem("tower-tab"); const next = t === "riderhub" ? "riders" : TABS.some(([k]) => k === t) ? (t as Tab) : "queue"; restoring.current = next; setTab(next); } setSound(localStorage.getItem("tower-sound") !== "off"); } catch { /* storage blocked */ } }, []);
  // Don't overwrite the saved tab with the first render's default before it has been restored.
  useEffect(() => { if (restoring.current === undefined || (restoring.current !== null && tab !== restoring.current)) return; restoring.current = null; try { sessionStorage.setItem("tower-tab", tab); } catch { /* ignore */ } }, [tab]);
  useEffect(() => { if (snap) document.title = `${snap.stats.red ? `(${snap.stats.red}) ` : ""}Control Tower · MedMate`; }, [snap]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);

  const done = (msg: string) => { setToast(msg); void load(); };
  const signOut = async () => { await fetch("/api/tower/session", { method: "DELETE" }).catch(() => {}); onOut(); };
  const order = snap && openId ? snap.orders.find((o) => o.id === openId) : null;
  const s = snap?.stats;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="brand-zone sticky top-0 z-30 text-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <div className="flex items-center gap-3"><Wordmark size={22} dark /><span className="t-eyebrow text-gold">Control Tower</span></div>
          {s && (
            <dl className="flex flex-wrap gap-2 text-sm">
              <Stat k="Live orders" v={s.live} />
              <Stat k="Urgent" v={s.red} tone={s.red ? "red" : undefined} />
              <Stat k="Soon" v={s.amber} tone={s.amber ? "amber" : undefined} />
              <Stat k="Late now" v={s.late} tone={s.late ? "red" : undefined} />
              <Stat k="Riders out" v={s.ridersOut} />
              <Stat k="Delivered today" v={s.deliveredToday} />
              <Stat k="On time" v={s.onTimePct === null ? "–" : `${s.onTimePct}%`} />
              <Stat k="Need a person" v={`${s.needsPerson}%`} />
            </dl>
          )}
          <div className="ml-auto flex items-center gap-3 text-sm">
            {snap && snap.cities.length > 1 ? (
              <select aria-label="City" value={snap.city.id} onChange={(e) => { setCity(e.target.value); try { sessionStorage.setItem("tower-city", e.target.value); } catch { /* ignore */ } }} className="h-8 rounded-lg bg-white/10 px-2 text-sm font-semibold text-white outline-none [&>option]:text-ink">
                {snap.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ) : snap && <span className="font-semibold text-gold">{snap.city.name}</span>}
            <button type="button" onClick={() => { const v = !sound; setSound(v); try { localStorage.setItem("tower-sound", v ? "on" : "off"); } catch { /* ignore */ } }} className="rounded-lg px-2 py-1 text-mint-200 hover:bg-white/10" aria-pressed={sound}>{sound ? "🔔 Sound on" : "🔕 Sound off"}</button>
            <a href="/tower/print" target="_blank" rel="noreferrer" className="rounded-lg px-2 py-1 text-mint-200 hover:bg-white/10" title="A paper copy for when the tower or the apps are down">Print fallback sheet</a>
            <span className="text-mint-200">{me.name} · {me.roleName}</span>
            <button type="button" onClick={signOut} className="rounded-lg px-2 py-1 font-semibold text-gold hover:bg-white/10">Sign out</button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4" aria-label="Control tower sections">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} className={`whitespace-nowrap rounded-t-xl px-4 py-2 text-sm font-semibold ${tab === k ? "bg-page text-ink" : "text-mint-200 hover:text-white"}`}>
              {label}{k === "queue" && snap ? ` · ${snap.problems.filter((p) => p.level !== "grey").length}` : k === "returns" && snap?.returns.length ? ` · ${snap.returns.length}` : k === "chat" && snap?.chatsWaiting ? ` · ${snap.chatsWaiting}` : ""}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 px-5 py-4">
        {err && <p role="status" className={`t-caption mb-3 rounded-lg px-3 py-2 font-semibold ${stale ? "bg-gold-100 text-gold-ink" : "bg-red-bg text-red"}`}>{err}</p>}
        {!snap ? <p className="t-caption text-muted">Loading live orders…</p> : (
          <>
            {tab === "queue" && <Queue snap={snap} open={setOpenId} onDone={done} goTab={setTab} />}
            {tab === "board" && <Board snap={snap} open={setOpenId} />}
            {tab === "map" && <LiveMap snap={snap} open={setOpenId} />}
            {tab === "pharmacies" && <Pharmacies snap={snap} onDone={done} />}
            {tab === "riders" && <RiderHub role={me.role} live={{ snap, open: setOpenId, onDone: done }} />}
            {tab === "handover" && <Handover snap={snap} onDone={done} />}
            {tab === "activity" && <Activity open={setOpenId} />}
            {tab === "settings" && <SettingsView onDone={done} />}
            {tab === "returns" && <Returns snap={snap} onDone={done} open={setOpenId} />}
            {tab === "reports" && <Reports city={snap.city.id} />}
            {tab === "compliance" && <Compliance role={me.role} />}
            {tab === "cases" && <Cases role={me.role} />}
            {tab === "ops" && <Operations role={me.role} />}
            {tab === "business" && <Business role={me.role} />}
            {tab === "customers" && <Customers role={me.role} openKey={custKey} />}
            {tab === "chat" && <SupportChat role={me.role} toCustomer={(k) => { setCustKey(k); setTab("customers"); }} />}
          </>
        )}
      </main>

      {snap && order && <OrderDrawer o={order} problems={snap.problems.filter((p) => p.orderId === order.id)} me={snap.me} now={snap.now} claims={snap.claims} approvals={snap.approvals} onClose={() => setOpenId(null)} onDone={done} />}
      {toast && <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white shadow-sh3">{toast}</div>}
    </div>
  );
}

function Stat({ k, v, tone }: { k: string; v: number | string; tone?: "red" | "amber" }) {
  return (
    <div className={`rounded-lg px-2.5 py-1 ${tone === "red" ? "bg-red text-white" : tone === "amber" ? "bg-gold text-forest" : "bg-white/10"}`}>
      <dt className="text-[11px] leading-tight opacity-80">{k}</dt><dd className="font-bold leading-tight">{v}</dd>
    </div>
  );
}

/** Two short tones. Browsers allow sound only after the page has been clicked once. */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.22].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = i ? 660 : 880; g.gain.value = 0.08;
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.16);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch { /* no audio */ }
}
