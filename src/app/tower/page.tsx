"use client";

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
import { MapTab } from "./partners-map";
import { Customers, SupportChat } from "./customers";
import { Returns } from "./returns";
import { Activity, Board, Handover, Queue } from "./views";
import { Pharmacies } from "./pharmacies";
import { LiveDot, navCounts, Palette, Shortcuts, SideNav, TAB_LIST, tabLabel, TIcon, useShortcuts, type Tab } from "./shell";


/**
 * MedMate Order Control Tower (staff only). Watches every live order and lists only the ones that need a person.
 * Pharmacies, riders and the system move orders; staff step in on exceptions. Spec: "MedMate Order Control Tower Spec".
 */
type Me = { id: string; name: string; role: string; roleName: string };
type Demo = { id: string; name: string; role: string; pin: string }[] | null;
type Ways = { google: boolean; pin: boolean };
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
  const [tab, setTabState] = useState<Tab>("queue");
  const [custKey, setCustKey] = useState<string | null>(null);
  const [openId, setOpenIdState] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [sound, setSound] = useState(true);
  const [alerts, setAlerts] = useState(false);
  const [stale, setStale] = useState(false);
  const [okAt, setOkAt] = useState<number | null>(null);
  const [city, setCity] = useState("");
  const [rail, setRailState] = useState(false);
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");
  const seen = useRef<Set<string> | null>(null);

  // The section and the open order live in the address (?tab=board&order=NM-1), so a link shows a colleague the same
  // screen and the browser's Back button works. The last section is also kept for this browser tab.
  const writeUrl = (t: Tab, o: string | null, push: boolean) => {
    const u = new URL(window.location.href);
    u.searchParams.set("tab", t);
    if (o) u.searchParams.set("order", o); else u.searchParams.delete("order");
    if (u.href === window.location.href) return;
    window.history[push ? "pushState" : "replaceState"](null, "", u);
  };
  const setTab = useCallback((t: Tab) => { setTabState(t); setOpenIdState(null); writeUrl(t, null, true); try { sessionStorage.setItem("tower-tab", t); } catch { /* ignore */ } }, []);
  const tabRef = useRef(tab); tabRef.current = tab;
  const setOpenId = useCallback((id: string | null) => { setOpenIdState(id); writeUrl(tabRef.current, id, !!id); }, []);
  useEffect(() => {
    const read = () => {
      const p = new URLSearchParams(window.location.search);
      let t = p.get("tab");
      if (!t) { try { t = sessionStorage.getItem("tower-tab"); } catch { /* ignore */ } }
      if (t === "riderhub") t = "riders";
      setTabState(TAB_LIST.some((x) => x.k === t) ? (t as Tab) : "queue");
      setOpenIdState(p.get("order"));
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tower/live${city ? `?city=${encodeURIComponent(city)}` : ""}`, { cache: "no-store" }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as (Snap & { error?: string }) | null;
    if (r?.status === 401) { onOut(d?.error); return; }
    if (!r?.ok || !d) { setStale(true); setErr(d?.error ?? "Can't reach the server. Showing the last known picture."); return; }
    setStale(false); setErr(""); setOkAt(Date.now());
    // A new urgent problem plays a short sound once (spec S1) and, if turned on, shows a desktop alert while the tower
    // is in the background; amber and grey stay quiet.
    const reds = d.problems.filter((p) => p.level === "red");
    const fresh = seen.current ? reds.filter((p) => !seen.current!.has(p.id)) : [];
    if (fresh.length && sound) beep();
    if (fresh.length && alerts && document.hidden && "Notification" in window && Notification.permission === "granted") {
      try { const n = new Notification(`${fresh.length} new urgent problem${fresh.length === 1 ? "" : "s"}`, { body: fresh.slice(0, 3).map((p) => `${p.orderId ? `#${p.orderId}: ` : ""}${p.title}`).join("\n"), tag: "tower-urgent" }); n.onclick = () => { window.focus(); setTab("queue"); }; } catch { /* not allowed */ }
    }
    seen.current = new Set(reds.map((p) => p.id));
    setSnap(d);
  }, [onOut, sound, alerts, city, setTab]);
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
  useEffect(() => {
    try {
      const c = sessionStorage.getItem("tower-city"); if (c) setCity(c);
      setSound(localStorage.getItem("tower-sound") !== "off");
      setAlerts(localStorage.getItem("tower-alerts") === "on");
      setRailState(localStorage.getItem("tower-rail") === "on");
      const th = localStorage.getItem("medmate-theme"); if (th === "light" || th === "dark") setTheme(th);
    } catch { /* storage blocked */ }
  }, []);
  useEffect(() => { if (snap) document.title = `${snap.stats.red ? `(${snap.stats.red}) ` : ""}${tabLabel(tab)} · Control Tower`; }, [snap, tab]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);

  const setRail = (v: boolean) => { setRailState(v); try { localStorage.setItem("tower-rail", v ? "on" : "off"); } catch { /* ignore */ } };
  const toggleSound = () => { const v = !sound; setSound(v); setToast(v ? "Sound on for new urgent problems" : "Sound off"); try { localStorage.setItem("tower-sound", v ? "on" : "off"); } catch { /* ignore */ } };
  const toggleAlerts = async () => {
    if (!("Notification" in window)) { setToast("This browser can't show desktop alerts"); return; }
    let v = !alerts;
    if (v && Notification.permission !== "granted") v = (await Notification.requestPermission()) === "granted";
    if (!v && !alerts) { setToast("Desktop alerts are blocked in this browser's site settings"); return; }
    setAlerts(v); setToast(v ? "Desktop alerts on: new urgent problems show while the tower is in the background" : "Desktop alerts off");
    try { localStorage.setItem("tower-alerts", v ? "on" : "off"); } catch { /* ignore */ }
  };
  const cycleTheme = () => {
    const next = theme === "system" ? "dark" : theme === "dark" ? "light" : "system";
    setTheme(next);
    try { localStorage.setItem("medmate-theme", next); } catch { /* ignore */ }
    const w = window as unknown as { __mmTheme?: () => void };
    if (w.__mmTheme) w.__mmTheme(); else document.documentElement.dataset.theme = next === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : next;
    setToast(next === "system" ? "Theme follows this computer" : next === "dark" ? "Dark theme" : "Light theme");
  };
  const pickCity = (c: string) => { setCity(c); try { sessionStorage.setItem("tower-city", c); } catch { /* ignore */ } };

  const done = (msg: string) => { setToast(msg); void load(); };
  const signOut = async () => { await fetch("/api/tower/session", { method: "DELETE" }).catch(() => {}); onOut(); };
  const order = snap && openId ? snap.orders.find((o) => o.id === openId) : null;
  const s = snap?.stats;
  const counts = navCounts(snap);

  useShortcuts({ palette: () => setPalette(true), help: () => setHelp(true), rail: () => setRail(!rail), go: setTab, blocked: palette || help });
  useEffect(() => {
    if (!openId || palette || help) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.("input,textarea,select")) setOpenId(null); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [openId, palette, help, setOpenId]);

  const actions = [
    { id: "sound", label: sound ? "Turn sound off" : "Turn sound on", hint: "A short tone for each new urgent problem", icon: sound ? "mute" : "speaker", run: toggleSound },
    { id: "alerts", label: alerts ? "Turn desktop alerts off" : "Turn desktop alerts on", hint: "Show new urgent problems while the tower is in the background", icon: "desktop", run: () => void toggleAlerts() },
    { id: "theme", label: `Theme: ${theme === "system" ? "switch to dark" : theme === "dark" ? "switch to light" : "follow this computer"}`, icon: "moon", run: cycleTheme },
    { id: "rail", label: rail ? "Show section names" : "Collapse the side menu", icon: rail ? "expand" : "collapse", keys: "[", run: () => setRail(!rail) },
    { id: "refresh", label: "Refresh now", icon: "refill", run: () => { void load(); setToast("Refreshed"); } },
    { id: "print", label: "Print fallback sheet", hint: "A paper copy for when the tower or the apps are down", icon: "print", run: () => window.open("/tower/print", "_blank", "noreferrer") },
    { id: "link", label: "Copy a link to this screen", hint: "Opens the same section and order for a colleague", icon: "share", run: () => { void navigator.clipboard?.writeText(window.location.href).then(() => setToast("Link copied"), () => setToast("Couldn't copy; use the address bar")); } },
    ...(snap && snap.cities.length > 1 ? snap.cities.filter((c) => c.id !== snap.city.id).map((c) => ({ id: `city:${c.id}`, label: `Switch city to ${c.name}`, icon: "pin", run: () => pickCity(c.id) })) : []),
    { id: "help", label: "Keyboard shortcuts", icon: "keyboard", keys: "?", run: () => setHelp(true) },
    { id: "out", label: "Sign out", icon: "logout", run: () => void signOut() },
  ];

  // The numbers strip: each one opens the list behind it.
  const kpis: { k: string; v: number | string; tone?: "red" | "amber"; to: Tab; hint: string }[] = s ? [
    { k: "Urgent", v: s.red, tone: s.red ? "red" : undefined, to: "queue", hint: "Red problems: act now" },
    { k: "Soon", v: s.amber, tone: s.amber ? "amber" : undefined, to: "queue", hint: "Amber problems: act before they turn red" },
    { k: "Late now", v: s.late, tone: s.late ? "red" : undefined, to: "board", hint: "Live orders past their promised time" },
    { k: "Live orders", v: s.live, to: "board", hint: "Placed, packing or out for delivery" },
    { k: "Riders out", v: s.ridersOut, to: "riders", hint: "Riders carrying a live order" },
    { k: "Delivered today", v: s.deliveredToday, to: "reports", hint: "Delivered since midnight" },
    { k: "On time", v: s.onTimePct === null ? "–" : `${s.onTimePct}%`, tone: s.onTimePct !== null && s.onTimePct < 85 ? "amber" : undefined, to: "reports", hint: "Share of today's deliveries within the promise" },
    { k: "Need a person", v: `${s.needsPerson}%`, to: "queue", hint: "Share of live orders with an open problem. Lower is better" },
  ] : [];

  return (
    <div className="flex h-dvh overflow-hidden bg-page">
      <aside className="hidden shrink-0 lg:block">
        <SideNav tab={tab} go={setTab} counts={counts} rail={rail} setRail={setRail} />
      </aside>
      {menu && (
        <div className="fixed inset-0 z-50 flex lg:hidden" onMouseDown={(e) => { if (e.target === e.currentTarget) setMenu(false); }} style={{ background: "rgb(20 32 26 / 0.45)" }}>
          <div className="h-full shadow-sh3"><SideNav tab={tab} go={setTab} counts={counts} rail={false} setRail={setRail} mobile close={() => setMenu(false)} /></div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-30 shrink-0 border-b border-line bg-surface">
          <div className="flex h-14 items-center gap-3 px-3 sm:px-5">
            <button type="button" onClick={() => setMenu(true)} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 lg:hidden" aria-label="Open menu"><TIcon name="menu" size={20} /></button>
            <div className="min-w-0">
              <p className="t-eyebrow hidden text-[10px] text-muted sm:block">{TAB_LIST.find((x) => x.k === tab)?.group}</p>
              <h1 className="truncate text-[17px] font-bold leading-tight text-ink">{tabLabel(tab)}</h1>
            </div>
            <button type="button" onClick={() => setPalette(true)} className="ml-auto flex h-9 min-w-0 items-center gap-2 rounded-xl border border-line-2 bg-surface-2 px-3 text-sm text-muted hover:border-green sm:w-72 md:w-80" aria-label="Search and commands (Command K)">
              <TIcon name="search" size={16} /><span className="hidden truncate sm:inline">Search orders, people, commands…</span>
              <kbd className="t-micro ml-auto hidden rounded border border-line-2 bg-surface px-1.5 py-0.5 sm:inline">⌘K</kbd>
            </button>
            <span className="hidden md:inline-flex"><LiveDot at={okAt} stale={stale} /></span>
            {snap && snap.cities.length > 1 ? (
              <select aria-label="City" value={snap.city.id} onChange={(e) => pickCity(e.target.value)} className={`${field} hidden h-9 font-semibold sm:block`}>
                {snap.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ) : snap && <span className="hidden text-sm font-semibold text-ink-2 sm:inline">{snap.city.name}</span>}
            <button type="button" onClick={toggleSound} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-pressed={sound} aria-label={sound ? "Sound on" : "Sound off"} title={sound ? "Sound on for new urgent problems" : "Sound off"}><TIcon name={sound ? "speaker" : "mute"} size={18} /></button>
            <div className="relative">
              <button type="button" onClick={() => setUserMenu(!userMenu)} aria-expanded={userMenu} aria-haspopup="menu" className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 hover:bg-surface-2">
                <span className="flex size-8 items-center justify-center rounded-full bg-forest text-[13px] font-bold text-gold">{me.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                <span className="hidden text-left leading-tight xl:block"><span className="block text-[13px] font-semibold text-ink">{me.name}</span><span className="block text-[11px] text-muted">{me.roleName}</span></span>
              </button>
              {userMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserMenu(false)} />
                  <div role="menu" className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-xl bg-surface py-1 shadow-sh3 ring-1 ring-line">
                    <p className="border-b border-line px-3 py-2"><span className="block text-sm font-semibold">{me.name}</span><span className="t-caption text-muted">{me.roleName} · every action is recorded with your name</span></p>
                    {actions.filter((a) => ["alerts", "theme", "link", "print", "help", "out"].includes(a.id)).map((a) => (
                      <button key={a.id} type="button" role="menuitem" onClick={() => { setUserMenu(false); a.run(); }} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-surface-2 ${a.id === "out" ? "border-t border-line font-semibold text-red" : "text-ink-2"}`}>
                        <TIcon name={a.icon} size={16} />{a.label}{a.keys && <kbd className="t-micro ml-auto rounded border border-line-2 px-1">{a.keys}</kbd>}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
          {s && (
            <div className="flex gap-2 overflow-x-auto border-t border-line px-3 py-2 sm:px-5" role="list" aria-label="Right now">
              {kpis.map((x) => (
                <button key={x.k} type="button" role="listitem" onClick={() => setTab(x.to)} title={`${x.hint}. Opens ${tabLabel(x.to)}.`}
                  className={`flex shrink-0 items-baseline gap-2 rounded-lg px-3 py-1.5 text-left transition hover:ring-2 hover:ring-green ${x.tone === "red" ? "bg-[#c2392d] text-white" : x.tone === "amber" ? "bg-gold text-[#1b3d29]" : "bg-surface-2 text-ink ring-1 ring-line"}`}>
                  <span className={`text-[12px] font-semibold ${x.tone ? "" : "text-muted"}`}>{x.k}</span><span className="text-[16px] font-bold tabular-nums">{x.v}</span>
                </button>
              ))}
              <span className="ml-auto shrink-0 md:hidden"><LiveDot at={okAt} stale={stale} /></span>
            </div>
          )}
        </header>

        <main className="flex-1 overflow-y-auto px-3 py-4 sm:px-5" id="tower-main">
          {err && <p role="status" className={`t-caption mb-3 rounded-lg px-3 py-2 font-semibold ${stale ? "bg-gold-100 text-gold-ink" : "bg-red-bg text-red"}`}>{err}</p>}
          {!snap ? <Skeleton /> : (
            <>
              {tab === "queue" && <Queue snap={snap} open={setOpenId} onDone={done} goTab={setTab} />}
              {tab === "board" && <Board snap={snap} open={setOpenId} />}
              {tab === "map" && <MapTab snap={snap} open={setOpenId} />}
              {tab === "pharmacies" && <Pharmacies snap={snap} onDone={done} />}
              {tab === "riders" && <RiderHub role={me.role} live={{ snap, open: setOpenId, onDone: done }} />}
              {tab === "handover" && <Handover snap={snap} onDone={done} />}
              {tab === "activity" && <Activity open={setOpenId} />}
              {tab === "settings" && <SettingsView onDone={done} />}
              {tab === "returns" && <Returns snap={snap} onDone={done} open={setOpenId} />}
              {tab === "reports" && <Reports city={snap.city.id} />}
              {tab === "compliance" && <Compliance role={me.role} />}
              {tab === "cases" && <Cases role={me.role} me={me.name} />}
              {tab === "ops" && <Operations role={me.role} />}
              {tab === "business" && <Business role={me.role} />}
              {tab === "customers" && <Customers role={me.role} openKey={custKey} />}
              {tab === "chat" && <SupportChat role={me.role} me={me.name} toCustomer={(k) => { setCustKey(k); setTab("customers"); }} />}
            </>
          )}
        </main>
      </div>

      {snap && order && <OrderDrawer o={order} problems={snap.problems.filter((p) => p.orderId === order.id)} me={snap.me} now={snap.now} claims={snap.claims} approvals={snap.approvals} onClose={() => setOpenId(null)} onDone={done} />}
      {snap && openId && !order && <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-surface px-4 py-2.5 text-sm shadow-sh3 ring-1 ring-line">Order #{openId} is not live or from today in this city.<button type="button" className="font-semibold text-green-700 underline" onClick={() => setOpenId(null)}>Close</button></div>}
      <Palette open={palette} close={() => setPalette(false)} snap={snap} go={setTab} openOrder={(id) => setOpenId(id)} actions={actions} />
      <Shortcuts open={help} close={() => setHelp(false)} />
      {toast && <div role="status" className="fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white shadow-sh3">{toast}</div>}
    </div>
  );
}

/** Grey shapes while the first picture loads, so the screen doesn't jump. */
function Skeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading live orders" role="status">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-16 rounded-xl bg-surface-3" />)}</div>
      <div className="h-10 w-2/3 rounded-xl bg-surface-3" />
      {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-20 rounded-2xl bg-surface-3" />)}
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
