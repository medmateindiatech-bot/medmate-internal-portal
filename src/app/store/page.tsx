"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/ui";
import type { storeView } from "@/server/store/service";
import { Button, Chip, field } from "../tower/kit";
import { useLiveUpdates } from "../tower/live";
import { parseExpiry, parseGs1 } from "@/lib/schedule";

/**
 * MedMate pharmacy dashboard (spec item 6). A partner pharmacy accepts or declines each order before its timer runs
 * out, packs it, has the pharmacist sign off prescription items, and hands the sealed parcel to the rider with a
 * pickup code. Built for a tablet at the counter; works on a phone.
 */
type View = Awaited<ReturnType<typeof storeView>>;
type O = View["orders"][number];
type User = { id: string; name: string; roleName: string; store: string; role: string };
type Demo = { id: string; name: string; role: string; store: string; pin: string }[] | null;

const DECLINE = ["Out of stock", "Too busy right now", "Closing soon", "Can't read the prescription", "Other"];
const LANES: { key: O["lane"][]; title: string; tone: "red" | "amber" | "green" | "plain" | "forest" }[] = [
  { key: ["new"], title: "New orders", tone: "red" },
  { key: ["accepted", "waiting"], title: "Accepted, waiting", tone: "amber" },
  { key: ["packing"], title: "Pack now", tone: "forest" },
  { key: ["ready"], title: "Ready for pickup", tone: "green" },
  { key: ["out", "done"], title: "Handed over today", tone: "plain" },
  { key: ["lost", "cancelled"], title: "Missed or cancelled", tone: "plain" },
];
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const clock = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

async function act(body: Record<string, unknown>) {
  const r = await fetch("/api/store/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = (await r?.json().catch(() => ({}))) as Record<string, unknown>;
  return r?.ok ? { ok: true as const, data: d } : { ok: false as const, error: String(d?.error ?? "No connection. Try again.") };
}

export default function StorePage() {
  const [me, setMe] = useState<User | null | undefined>(undefined);
  const [demo, setDemo] = useState<Demo>(null);
  useEffect(() => { fetch("/api/store/session", { cache: "no-store" }).then((r) => r.json()).then((d: { user: User | null; demo: Demo }) => { setMe(d.user); setDemo(d.demo); }).catch(() => setMe(null)); }, []);
  if (me === undefined) return <main className="flex min-h-dvh items-center justify-center"><p className="t-caption text-muted">Loading…</p></main>;
  if (!me) return <SignIn demo={demo} onIn={setMe} />;
  return <Dashboard onOut={() => setMe(null)} />;
}

function SignIn({ demo, onIn }: { demo: Demo; onIn: (u: User) => void }) {
  const [id, setId] = useState(""), [pin, setPin] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/store/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, pin }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { user?: User; error?: string };
    setBusy(false);
    if (r?.ok && d.user) onIn(d.user); else setErr(d?.error ?? "No connection");
  };
  return (
    <main className="brand-zone flex min-h-dvh flex-col items-center justify-center gap-4 px-6 py-10 text-white">
      <Wordmark size={30} dark />
      <p className="t-eyebrow text-gold">Pharmacy dashboard</p>
      <form className="flex w-full max-w-sm flex-col gap-3 rounded-3xl bg-surface p-5 text-ink" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Staff ID</span><input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" className={`${field} h-11`} /></label>
        <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">PIN</span><input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" className={`${field} h-11`} /></label>
        {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
        <Button type="submit" disabled={busy || !id || !pin}>Sign in</Button>
        <p className="t-caption text-muted">For MedMate partner pharmacies. Every action is recorded with your name.</p>
      </form>
      {demo && (
        <div className="max-h-64 w-full max-w-sm overflow-y-auto rounded-2xl bg-white/10 p-3 text-sm">
          <p className="t-caption mb-1 text-mint-200">Local demo accounts (not available on a deployment):</p>
          {demo.map((d) => <button key={d.id} type="button" onClick={() => { setId(d.id); setPin(d.pin); }} className="flex w-full justify-between gap-2 rounded-lg px-2 py-1 text-left hover:bg-white/10"><span className="truncate">{d.store} · {d.role}</span><span className="font-mono text-gold">{d.id} / {d.pin}</span></button>)}
        </div>
      )}
    </main>
  );
}

function Dashboard({ onOut }: { onOut: () => void }) {
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");
  const [stockOpen, setStockOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const seen = useRef<Set<string> | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/store/live", { cache: "no-store" }).catch(() => null);
    if (r?.status === 401) { onOut(); return; }
    const d = (await r?.json().catch(() => null)) as View | null;
    if (!r?.ok || !d) { setErr("Can't reach MedMate. Showing the last known orders."); return; }
    setErr("");
    const fresh = d.orders.filter((o) => o.lane === "new").map((o) => o.id);
    if (seen.current && fresh.some((id) => !seen.current!.has(id))) ring();
    seen.current = new Set(fresh);
    setV(d);
  }, [onOut]);
  useEffect(() => { void load(); }, [load]);
  useLiveUpdates(() => void load(), 10000); // new orders arrive within about a second; 10 s safety refresh
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (v) document.title = `${v.orders.filter((o) => o.lane === "new").length ? `(${v.orders.filter((o) => o.lane === "new").length}) ` : ""}${v.store.name} · MedMate`; }, [v]);

  const run = async (body: Record<string, unknown>, ok: string) => {
    const r = await act(body);
    setToast(r.ok ? ok : r.error);
    void load();
    return r;
  };
  if (!v) return <main className="flex min-h-dvh items-center justify-center"><p className="t-caption text-muted">{err || "Loading orders…"}</p></main>;
  const canOpen = v.me.role !== "counter";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="brand-zone sticky top-0 z-30 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-white">
        <Wordmark size={20} dark />
        <div className="min-w-0"><p className="font-bold leading-tight">{v.store.name}</p><p className="text-xs text-mint-200">{v.store.area}</p></div>
        {v.store.closed
          ? <span className="rounded-lg bg-red px-2.5 py-1 text-sm font-bold">Closed for today{v.store.pause ? ` · ${v.store.pause.reason}` : ""}</span>
          : <span className="rounded-lg bg-white/15 px-2.5 py-1 text-sm font-bold text-gold">Open for orders</span>}
        <button type="button" onClick={() => setStockOpen(true)} className="rounded-lg bg-white/10 px-2.5 py-1 text-sm font-semibold text-gold hover:bg-white/15">Stock{v.store.outCount ? ` · ${v.store.outCount} out` : ""}</button>
        {canOpen && <button type="button" onClick={() => run({ action: v.store.closed ? "open" : "close" }, v.store.closed ? "You're open for orders" : "Closed for today: no new orders")} className="rounded-lg px-2 py-1 text-sm font-semibold text-gold hover:bg-white/10">{v.store.closed ? "Open now" : "Close for today"}</button>}
        <dl className="flex flex-wrap gap-2 text-sm">
          {[["Offers today", v.today.offers], ["Accepted", v.today.accepted], ["Missed", v.today.missed], ["Handed over", v.today.handedOver], ["Cash riders collect", inr(v.today.cashToCollect)]].map(([k, x]) => (
            <div key={String(k)} className="rounded-lg bg-white/10 px-2.5 py-1"><dt className="text-[11px] opacity-80">{k}</dt><dd className="font-bold leading-tight">{x}</dd></div>
          ))}
        </dl>
        <div className="ml-auto flex items-center gap-3 text-sm"><span className="text-mint-200">{v.me.name} · {v.me.roleName}</span>
          <button type="button" onClick={async () => { await fetch("/api/store/session", { method: "DELETE" }).catch(() => {}); onOut(); }} className="font-semibold text-gold">Sign out</button></div>
      </header>
      {err && <p role="status" className="t-caption bg-gold-100 px-4 py-2 font-semibold text-gold-ink">{err}</p>}
      <main className="grid flex-1 gap-3 p-3 md:grid-cols-2 xl:grid-cols-3">
        {LANES.map((lane) => {
          const list = v.orders.filter((o) => lane.key.includes(o.lane));
          if (!list.length && (lane.key.includes("lost") || lane.key.includes("accepted"))) return null;
          return (
            <section key={lane.title} className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-2.5">
              <h2 className="flex items-center gap-2 px-1 font-bold">{lane.title}<Chip tone={list.length && lane.tone !== "plain" ? lane.tone : "plain"}>{list.length}</Chip></h2>
              {list.length === 0 && <p className="t-caption px-1 py-4 text-center text-muted">{lane.key.includes("new") ? "No new orders. They appear here with a sound." : "None"}</p>}
              {list.map((o) => <Card key={o.id} o={o} now={now} me={v.me} run={run} />)}
            </section>
          );
        })}
      </main>
      {stockOpen && <StockPanel canFile={canOpen} onClose={() => { setStockOpen(false); void load(); }} />}
      {toast && <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white shadow-sh3">{toast}</div>}
    </div>
  );
}

function Card({ o, now, me, run }: { o: O; now: number; me: View["me"]; run: (b: Record<string, unknown>, ok: string) => Promise<unknown> }) {
  const [why, setWhy] = useState("");
  const [short, setShort] = useState(false);
  const [shortLine, setShortLine] = useState<string | null>(null);
  const [bt, setBt] = useState<Record<string, { batch: string; exp: string; gtin?: string }>>({});
  const [cold, setCold] = useState({ temp: "", box: "" });
  const [checked, setChecked] = useState(false);
  const [rx, setRx] = useState<{ kind: string; url?: string; status?: string; doctor?: string; reg?: string; meds?: string[] } | null>(null);
  const base = { ref: o.ref, orderId: o.id };
  const left = o.offer?.until ? Math.max(0, Math.ceil((o.offer.until - now) / 1000)) : null;
  const allPicked = o.lines.every((l) => bt[l.id]?.batch && parseExpiry(bt[l.id]?.exp ?? ""));
  const coldOk = !o.coldChain || (cold.temp !== "" && Number(cold.temp) >= 2 && Number(cold.temp) <= 8);
  /** A scanner types the pack's GS1 code into the batch box: split it into batch and expiry. */
  const setBatch = (id: string, v: string) => {
    const g = /[()\x1d]|^01\d{14}/.test(v) ? parseGs1(v) : null;
    const cur = bt[id] ?? { batch: "", exp: "" };
    setBt({ ...bt, [id]: g ? { batch: g.batch ?? cur.batch, exp: g.exp ? `${g.exp.slice(5)}/${g.exp.slice(2, 4)}` : cur.exp, gtin: g.gtin } : { ...cur, batch: v.toUpperCase().slice(0, 20) } });
  };
  return (
    <article className={`rounded-xl border bg-surface p-3 shadow-sh1 ${o.lane === "new" ? "border-red" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-bold">#{o.id}</span>
        {o.speed === "express" && <Chip tone="amber">Express</Chip>}
        {o.rx && <Chip tone="red">Rx</Chip>}
        {o.coldChain && <Chip tone="forest">Cold-chain</Chip>}
        <Chip>{o.pay === "cod" ? "Cash" : "Prepaid"}</Chip>
        <span className="ml-auto text-sm font-bold">{inr(o.amount)}</span>
      </div>
      <p className="t-caption mt-0.5 text-muted">{o.customer ? `${o.customer} · ` : ""}{o.area} · placed {clock(o.at)}{o.others.length ? ` · with ${o.others.map((x) => `${x.name}${x.accepted ? " ✓" : ""}`).join(", ")}` : ""}</p>
      <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
        {o.lines.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-sm">
            <span className="min-w-0 flex-1"><span className="font-semibold">{l.qty} ×</span> {l.name}{l.pack ? <span className="t-caption text-muted"> · {l.pack}</span> : null}{l.rx && <span className="ml-1"><Chip tone="red">{l.sched === "H1" ? "Schedule H1" : "Rx"}</Chip></span>}</span>
            {short && shortLine !== l.id && <Button small tone="danger" onClick={() => { if (l.subs.length) setShortLine(l.id); else { setShort(false); void run({ ...base, action: "short", itemId: l.id }, "Customer asked: get it elsewhere or remove it. Marked out of stock here."); } }}>Short</Button>}
            {short && shortLine === l.id && (
              <span className="flex w-full flex-col gap-1.5 rounded-lg bg-mint-50 p-2">
                <span className="t-caption font-semibold">Offer the same medicine in another brand you have? The customer decides.{l.rx && me.role !== "pharmacist" ? " Only the pharmacist can offer one for a prescription medicine." : ""}</span>
                {l.subs.map((s) => <Button key={s.id} small tone="secondary" disabled={l.rx && me.role !== "pharmacist"} onClick={() => { setShort(false); setShortLine(null); void run({ ...base, action: "short", itemId: l.id, subId: s.id }, `Offered ${s.name} to the customer`); }}>{s.name}{s.pack ? ` · ${s.pack}` : ""} · {inr(s.price)}</Button>)}
                <Button small tone="danger" onClick={() => { setShort(false); setShortLine(null); void run({ ...base, action: "short", itemId: l.id }, "Customer asked: get it elsewhere or remove it. Marked out of stock here."); }}>No substitute: just report it short</Button>
              </span>
            )}
            {o.lane === "packing" && (
              <span className="flex w-full gap-1.5 sm:w-auto">
                <input className={`${field} h-8 min-w-0 flex-1 sm:w-36`} placeholder="Scan pack or type batch" aria-label={`Batch of ${l.name}`} value={bt[l.id]?.batch ?? ""} onChange={(e) => setBatch(l.id, e.target.value)} />
                <input className={`${field} h-8 w-20 ${bt[l.id]?.exp && !parseExpiry(bt[l.id].exp) ? "border-red" : ""}`} placeholder="MM/YY" aria-label={`Expiry of ${l.name}`} value={bt[l.id]?.exp ?? ""} onChange={(e) => setBt({ ...bt, [l.id]: { ...(bt[l.id] ?? { batch: "" }), exp: e.target.value.slice(0, 7) } })} />
              </span>
            )}
            {l.id in (o.batches ? Object.fromEntries(o.batches.map((x) => [x.id, 1])) : {}) && o.lane !== "packing" && <span className="t-caption w-full text-muted">Batch {o.batches!.find((x) => x.id === l.id)!.batch} · exp {o.batches!.find((x) => x.id === l.id)!.exp}</span>}
          </li>
        ))}
      </ul>

      {o.lane === "new" && (
        <div className="mt-2.5 space-y-2">
          <div className="flex items-center gap-2">
            <Button onClick={() => run({ ...base, action: "accept" }, "Accepted")}>Accept order</Button>
            <span className={`text-sm font-bold ${left !== null && left <= 20 ? "text-red" : "text-ink-2"}`}>{left === null ? "" : left > 0 ? `${left}s to answer` : "Time's up"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button small tone="secondary" onClick={() => { setShort(!short); setShortLine(null); }}>{short ? "Cancel" : "An item is short…"}</Button>
            <select className={`${field} h-8`} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why you can't take it"><option value="">Can't take it: why?</option>{DECLINE.map((x) => <option key={x}>{x}</option>)}</select>
            <Button small tone="danger" disabled={!why} onClick={() => run({ ...base, action: "decline", reason: why }, "Declined: the customer will choose another pharmacy")}>Decline</Button>
          </div>
          {o.rx && <p className="t-caption text-muted">Has prescription items. You see the prescription once you accept.</p>}
        </div>
      )}
      {o.lane === "waiting" && <p className="t-caption mt-2 rounded-lg bg-gold-50 px-2 py-1.5 text-gold-ink">The customer is choosing what to do{o.issue?.mine ? " about your answer" : ""}. Nothing to do yet.</p>}
      {o.lane === "accepted" && <p className="t-caption mt-2 rounded-lg bg-gold-50 px-2 py-1.5 text-gold-ink">{o.rxPending ? "Accepted. Waiting for MedMate's pharmacist to verify the prescription; packing starts after." : `Accepted. Waiting for ${o.others.filter((x) => !x.accepted).map((x) => x.name).join(", ") || "the other pharmacy"} to accept.`}</p>}

      {o.lane === "packing" && (
        <div className="mt-2.5 space-y-2">
          {o.note && <p className="t-caption text-ink-2">Customer note: {o.note}</p>}
          {o.rxFile && (rx ? (
            rx.kind === "file" && rx.url ? (rx.url.startsWith("data:application/pdf") ? <a className="t-caption font-bold text-green-700 underline" href={rx.url} target="_blank" rel="noreferrer">Open the prescription (PDF)</a> : <img src={rx.url} alt="Prescription" className="max-h-72 w-full rounded-lg border border-line object-contain" />)
            : rx.kind === "e" ? <p className="t-caption rounded-lg bg-mint-50 px-2 py-1.5">E-prescription by Dr {rx.doctor} ({rx.reg}): {rx.meds?.join(", ")} · {rx.status}</p>
            : <p className="t-caption text-muted">No prescription file on this order.</p>
          ) : <Button small tone="secondary" onClick={async () => { const r = await act({ ...base, action: "rx" }); if (r.ok) setRx((r.data.file as typeof rx) ?? null); }}>View prescription</Button>)}
          {o.rx && (me.role === "pharmacist"
            ? <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I am the registered pharmacist and checked the prescription against these items.</label>
            : <p className="t-caption rounded-lg bg-red-bg px-2 py-1.5 text-red">Prescription items: the registered pharmacist must sign off before sealing.</p>)}
          {o.coldChain && (
            <div className="t-caption flex flex-col gap-1.5 rounded-lg bg-mint-50 px-2 py-1.5">
              <p>Cold-chain: pack last, in the insulated box with a frozen gel pack. Read the box thermometer just before sealing; it must show 2–8 °C.</p>
              <span className="flex gap-1.5">
                <input className={`${field} h-8 w-24 ${cold.temp !== "" && !coldOk ? "border-red" : ""}`} inputMode="decimal" placeholder="°C" aria-label="Cold box temperature at packing" value={cold.temp} onChange={(e) => setCold({ ...cold, temp: e.target.value.replace(/[^0-9.-]/g, "").slice(0, 5) })} />
                <input className={`${field} h-8 min-w-0 flex-1`} placeholder="Box or logger number (optional)" aria-label="Cold box or logger number" value={cold.box} onChange={(e) => setCold({ ...cold, box: e.target.value.slice(0, 30) })} />
              </span>
            </div>
          )}
          <Button disabled={!allPicked || !coldOk || (o.rx && (me.role !== "pharmacist" || !checked))} onClick={() => run({ ...base, action: "packed", rxChecked: o.rx ? checked : undefined, batches: o.lines.map((l) => ({ id: l.id, ...bt[l.id] })), cold: o.coldChain ? cold : undefined }, "Packed. Show the pickup code to the rider.")}>Packed and sealed</Button>
          {!allPicked && <p className="t-caption text-muted">Scan each pack (or type its batch and expiry) as you pick it. Packs expiring within {o.minShelfDays} days are refused.</p>}
        </div>
      )}
      {o.lane === "ready" && (
        <div className="mt-2.5 flex items-center gap-3 rounded-lg bg-mint-50 px-3 py-2">
          <div><p className="t-caption text-muted">Pickup code</p><p className="font-mono text-3xl font-bold tracking-[0.2em] text-forest">{o.pickupCode}</p></div>
          <p className="t-caption flex-1 text-ink-2">{o.rider ? `${o.rider} will read this code at the counter.` : "Waiting for a rider. Hand over only to a rider who says this code."}</p>
        </div>
      )}
      {(o.lane === "out" || o.lane === "done") && <p className="t-caption mt-2 text-muted">{o.lane === "done" ? "Delivered" : `With ${o.rider ?? "the rider"}`}{o.packed ? ` · packed ${clock(o.packed.at)} by ${o.packed.by}` : ""}</p>}
      {o.lane === "lost" && <p className="t-caption mt-2 text-muted">{o.offer?.answer === "timeout" ? "Not answered in time" : `Declined: ${o.offer?.reason ?? ""}`}. The customer chose another pharmacy.</p>}
      {o.lane === "cancelled" && <p className="t-caption mt-2 text-muted">Cancelled. Do not pack.</p>}
    </article>
  );
}

/** A clear double chime for a new order. Browsers allow sound only after the page has been tapped once. */
function ring() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = [988, 784, 988][i]; g.gain.value = 0.12;
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.18);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch { /* no audio */ }
}

type OutRow = { id: string; name: string; pack: string; at: number; by: string; how: "marked" | "short" | "file" };
/** What this pharmacy has run out of. The customer app stops sending orders that need these items here. */
function StockPanel({ canFile, onClose }: { canFile: boolean; onClose: () => void }) {
  const [out, setOut] = useState<OutRow[] | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; pack: string; out: boolean }[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useCallback(async () => { const r = await act({ action: "stock_list" }); if (r.ok) setOut((r.data as { out: OutRow[] }).out); }, []);
  useEffect(() => { void list(); }, [list]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(async () => { const r = await act({ action: "stock_find", q }); if (r.ok) setFound((r.data as { items: typeof found }).items); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const mark = async (id: string, isOut: boolean) => {
    setBusy(true);
    const r = await act({ action: "stock", id, out: isOut });
    setBusy(false);
    setNote(r.ok ? (isOut ? "Marked out of stock" : "Back in stock") : r.error);
    setFound((f) => f.map((x) => (x.id === id ? { ...x, out: isOut } : x)));
    await list();
  };
  const file = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const r = await act({ action: "stock_file", text: await f.text() });
    setBusy(false);
    if (!r.ok) { setNote(r.error); return; }
    const d = r.data as { out: number; back: number; unknownCount: number };
    setNote(`Stock file read: ${d.out} out of stock, ${d.back} back in${d.unknownCount ? `, ${d.unknownCount} lines not recognised` : ""}.`);
    await list();
  };
  const HOW = { marked: "marked", short: "reported short on an order", file: "stock file" } as const;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <aside className="flex h-full w-full max-w-md flex-col gap-3 overflow-y-auto bg-surface p-4 shadow-sh3" onClick={(e) => e.stopPropagation()} aria-label="Stock">
        <div className="flex items-center gap-2"><h2 className="t-h3 flex-1">Out of stock</h2><Button small tone="secondary" onClick={onClose}>Close</Button></div>
        <p className="t-caption text-ink-2">Customers aren&apos;t offered these items from your pharmacy. Marks clear by themselves after 14 days. Reporting an item short on an order adds it here.</p>
        <input className={`${field} w-full`} placeholder="Search a medicine to mark out or back in" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search medicines" />
        {found.length > 0 && (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {found.map((p) => <li key={p.id} className="flex items-center gap-2 px-2.5 py-1.5 text-sm"><span className="min-w-0 flex-1">{p.name}{p.pack ? <span className="t-caption text-muted"> · {p.pack}</span> : null}</span><Button small tone={p.out ? "secondary" : "danger"} disabled={busy} onClick={() => mark(p.id, !p.out)}>{p.out ? "Back in stock" : "Out of stock"}</Button></li>)}
          </ul>
        )}
        {note && <p role="status" className="t-caption font-semibold text-green-700">{note}</p>}
        {canFile && (
          <label className="t-caption flex flex-col gap-1 rounded-lg border border-dashed border-line-2 p-2.5">
            <span className="font-semibold">Upload a stock file from your billing software</span>
            <span className="text-muted">CSV with product name (or MedMate code) and quantity per line. Quantity 0 marks it out; above 0 marks it back in.</span>
            <input type="file" accept=".csv,.txt,text/csv" disabled={busy} onChange={(e) => void file(e.target.files?.[0])} />
          </label>
        )}
        {out === null ? <p className="t-caption text-muted">Loading…</p> : out.length === 0 ? <p className="t-caption text-muted">Nothing marked out of stock.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {out.map((x) => <li key={x.id} className="flex items-center gap-2 px-2.5 py-1.5 text-sm"><span className="min-w-0 flex-1">{x.name}<span className="t-caption block text-muted">{HOW[x.how]} by {x.by} · {new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></span><Button small tone="secondary" disabled={busy} onClick={() => mark(x.id, false)}>Back in stock</Button></li>)}
          </ul>
        )}
      </aside>
    </div>
  );
}
