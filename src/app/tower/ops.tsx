"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Tiles, Toggle, textMatch, useUrlState, type Col } from "./grid";

/**
 * Operations (Tier 2): automatic dispatch, delivery times learned from real orders, pharmacy stock, the customer
 * message outbox, refunds and cash reconciliation, pharmacy partner records with scorecards and payouts, rider
 * records with earnings and hours, and fraud checks. Support sees everything and changes nothing.
 */
type Sub = "dispatch" | "eta" | "stock" | "outbox" | "payments" | "partners" | "riders" | "fraud";
const SUBS: [Sub, string, boolean][] = [["dispatch", "Dispatch", false], ["eta", "Delivery times", false], ["stock", "Pharmacy stock", false], ["outbox", "Messages", false], ["payments", "Refunds and cash", true], ["partners", "Pharmacy partners", true], ["riders", "Rider records", true], ["fraud", "Fraud checks", true]];
export const iso = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
export const date = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const when = (t: number) => `${date(t)}, ${clock(t)}`;

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export function useOps<T = Any>(q: string | null) {
  const [d, setD] = useState<T | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    if (!q) return;
    setErr("");
    fetch(`/api/tower/ops?${q}`, { cache: "no-store" }).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error); setD(j); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q]);
  useEffect(() => { load(); }, [load]);
  return { d, err, reload: load };
}
export async function opsAct(body: Any): Promise<{ error: string | null; data: Any }> {
  const r = await fetch("/api/tower/ops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = (await r?.json().catch(() => ({}))) ?? {};
  return { error: r?.ok ? null : String(d.error ?? "Could not save"), data: d };
}
export const Box = ({ title, note, right, children }: { title: string; note?: string; right?: React.ReactNode; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-line bg-surface p-4">
    <div className="mb-1 flex flex-wrap items-center gap-2"><h3 className="t-title flex-1">{title}</h3>{right}</div>
    {note && <Note text={note} />}
    {children}
  </section>
);
/** A section's explanation: short ones in full; a long one shows its first sentence and "More" for the rest. */
function Note({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const cut = text.search(/\.(\s|$)/);
  const short = text.length <= 140 || cut < 0 || cut > 160 ? null : text.slice(0, cut + 1);
  return (
    <p className="t-caption mb-3 text-muted">
      {open || !short ? text : short}
      {short && <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="ml-1 font-semibold text-green-700 hover:underline">{open ? "Less" : "More"}</button>}
    </p>
  );
}
export const Err = ({ e }: { e: string }) => (e ? <p className="t-caption font-bold text-red" role="alert">{e}</p> : null);
/** Plain text of a table cell, for sorting. */
const cellText = (n: React.ReactNode): string => {
  if (n === null || n === undefined || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(cellText).join("");
  const p = (n as { props?: { children?: React.ReactNode } }).props;
  return p ? cellText(p.children) : "";
};
/** "₹1,240", "12 min", "4★" and "#NM-1" sort as numbers where they are numbers. */
const cellSort = (t: string): string | number | null => {
  if (!t || t === "–") return null;
  const n = t.replace(/[₹,\s]|min|km|★|%/g, "");
  return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : t.toLowerCase();
};
/** Columns holding a time sort by when the row happened (rows arrive newest first), not by the words. */
const TIME_COL = /^(when|date|case|low rating|period)$/i;
/**
 * A small list with the same look as DataTable: click a heading to sort, "Show more" after 100 rows. No CSV, because
 * these lists sit inside a person's profile.
 */
export const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => {
  const idx = rows.map((_, i) => i);
  const cols: Col<number>[] = head.map((h, j) => ({
    key: `c${j}`, label: h,
    sort: h ? (TIME_COL.test(h) ? (i: number) => -i : (i: number) => cellSort(cellText(rows[i][j]))) : undefined,
    render: (i: number) => rows[i][j],
  }));
  return <DataTable rows={idx} cols={cols} rowKey={(i) => String(i)} noCsv />;
};
function Range({ from, to, set }: { from: string; to: string; set: (f: string, t: string) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <input type="date" className={`${field} h-8`} value={from} max={to} onChange={(e) => set(e.target.value, to)} aria-label="From" />
      to <input type="date" className={`${field} h-8`} value={to} min={from} max={iso(Date.now())} onChange={(e) => set(from, e.target.value)} aria-label="To" />
    </span>
  );
}
export function useRange(days: number, name = "dates") {
  const [r, setR] = useUrlState(name, { from: iso(Date.now() - days * 864e5), to: iso(Date.now()) });
  return { ...r, q: `from=${r.from}&to=${r.to}`, el: <Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} /> };
}
export const Alerts = ({ list }: { list: { level: "red" | "amber"; text: string }[] }) => (list.length ? <span className="flex flex-wrap gap-1">{list.map((a) => <Chip key={a.text} tone={a.level}>{a.text}</Chip>)}</span> : <Chip tone="green">Papers in order</Chip>);

export function Operations({ role }: { role: string }) {
  const [sub, setSub] = useUrlState<Sub>("sub", "dispatch");
  const subs = SUBS.filter(([, , money]) => !money || role !== "agent");
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-1.5">{subs.map(([k, t]) => <button key={k} type="button" onClick={() => setSub(k)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${sub === k ? "bg-forest text-white" : "bg-surface text-ink-2 ring-1 ring-line"}`}>{t}</button>)}</nav>
      {sub === "dispatch" && <Dispatch role={role} />}
      {sub === "eta" && <Eta role={role} />}
      {sub === "stock" && <Stock role={role} />}
      {sub === "outbox" && <Outbox role={role} />}
      {sub === "payments" && <Payments role={role} />}
      {sub === "partners" && <Partners role={role} />}
      {sub === "riders" && <RiderRecords role={role} />}
      {sub === "fraud" && <Fraud role={role} />}
    </div>
  );
}

// ------------------------------------------------------------------ dispatch
function Dispatch({ role }: { role: string }) {
  const { d, err, reload } = useOps("view=dispatch");
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [q, setQ] = useUrlState("q", "");
  const [state, setState] = useUrlState("state", "");
  const [ph, setPh] = useUrlState("ph", "");
  const [cash, setCash] = useUrlState("cash", false);
  const [express, setExpress] = useUrlState("express", false);
  const [rf, setRf] = useUrlState("rf", "all");
  const [rq, setRq] = useUrlState("rq", "");
  useEffect(() => { const t = setInterval(() => { reload(); setNow(Date.now()); }, 10000); return () => clearInterval(t); }, [reload]);
  if (!d) return <Err e={err} />;
  const stateOf = (w: Any) => (!w.dispatch ? "first" : w.dispatch.open ? "open" : "offered");
  const STATE: Record<string, string> = { first: "Waiting for the first offer", offered: "Offered to a rider", open: "Open to all riders" };
  const waitMin = (w: Any) => Math.round((now - (w.packedAt ?? w.at)) / 60000);
  const waiting: Any[] = d.waiting.filter((w: Any) => (!state || stateOf(w) === state) && (!ph || w.pharmacy === ph) && (!cash || w.pay === "cod") && (!express || w.speed === "express") && textMatch(q, w.id, w.pharmacy, w.dispatch?.name));
  const busy = (r: Any) => r.trips.length > 0, stale = (r: Any) => r.seenMinAgo === null || r.seenMinAgo > 5;
  const RF: [string, string, (r: Any) => boolean][] = [["all", "All on duty", () => true], ["free", "Free", (r) => !busy(r)], ["busy", "On a trip", busy], ["noloc", "No location", (r) => !r.located], ["stale", "Not seen 5+ min", stale]];
  const riders: Any[] = d.riders.filter((r: Any) => RF.find((x) => x[0] === rf)![2](r) && textMatch(rq, r.name, r.phone, ...r.trips));
  const wcols: Col<Any>[] = [
    { key: "id", label: "Order", sort: (w) => w.id, render: (w) => <span className="font-semibold">#{w.id}<span className="t-caption block font-normal text-muted">placed {clock(w.at)}{w.speed === "express" ? " · Express" : ""}</span></span> },
    { key: "ph", label: "Pharmacy", sort: (w) => w.pharmacy, render: (w) => w.pharmacy },
    { key: "wait", label: "Packed, waiting", sort: (w) => waitMin(w), csv: (w) => waitMin(w), render: (w) => <span className={waitMin(w) >= 10 ? "font-semibold text-red" : ""}>{waitMin(w)} min</span> },
    { key: "state", label: "Now", sort: (w) => ["first", "offered", "open"].indexOf(stateOf(w)), csv: (w) => (w.dispatch && !w.dispatch.open ? `Offered to ${w.dispatch.name}` : STATE[stateOf(w)]), render: (w) => !w.dispatch ? <Chip>Waiting for the first offer</Chip> : w.dispatch.open ? <Chip tone="amber">Open to all riders</Chip> : <span>Offered to <b>{w.dispatch.name}</b> · {w.dispatch.km} km{w.dispatch.grouped ? ` · grouped with #${w.dispatch.grouped}` : ""} · {w.secondsLeft}s left</span> },
    { key: "tried", label: "Riders tried", sort: (w) => w.dispatch?.tried?.length ?? 0, render: (w) => w.dispatch?.tried?.length ?? 0 },
    { key: "total", label: "Value", sort: (w) => w.total, render: (w) => <span>{inr(w.total)}{w.pay === "cod" && <span className="t-micro block text-gold-ink">cash</span>}</span> },
    { key: "act", label: "", render: (w) => role !== "support" && !w.dispatch?.open ? <Button small tone="secondary" onClick={async () => { const r = await opsAct({ action: "open_all", ref: w.ref, orderId: w.id }); setMsg(r.error ?? ""); reload(); }}>Offer to all now</Button> : null },
  ];
  const rcols: Col<Any>[] = [
    { key: "name", label: "Rider", sort: (r) => r.name, render: (r) => <b>{r.name}</b> },
    { key: "phone", label: "Phone", sort: (r) => r.phone, csv: (r) => `••••${r.phone}`, render: (r) => `••••${r.phone}` },
    { key: "seen", label: "Last seen", sort: (r) => r.seenMinAgo, render: (r) => r.seenMinAgo === null ? "–" : <span className={r.seenMinAgo > 5 ? "font-semibold text-red" : ""}>{r.seenMinAgo} min ago</span> },
    { key: "loc", label: "Location", sort: (r) => (r.located ? 1 : 0), csv: (r) => (r.located ? "yes" : "no"), render: (r) => r.located ? "Yes" : <Chip tone="amber">No location</Chip> },
    { key: "trips", label: "Trips now", sort: (r) => r.trips.length, csv: (r) => r.trips.join(" "), render: (r) => r.trips.length ? r.trips.map((t: string) => `#${t}`).join(", ") : <span className="text-green-700">Free</span> },
  ];
  return (
    <div className="space-y-4">
      <Tiles cols="lg:grid-cols-7" items={[
        ["Waiting for a rider", d.waiting.length, d.waiting.length > 0],
        ["Waiting 10+ min", d.waiting.filter((w: Any) => waitMin(w) >= 10).length, d.waiting.some((w: Any) => waitMin(w) >= 10)],
        ["Offered now", d.waiting.filter((w: Any) => stateOf(w) === "offered").length],
        ["Open to all", d.waiting.filter((w: Any) => stateOf(w) === "open").length],
        ["Riders on duty", d.riders.length],
        ["Free riders", d.riders.filter((r: Any) => !busy(r)).length, d.waiting.length > 0 && !d.riders.some((r: Any) => !busy(r))],
        ["No location", d.riders.filter((r: Any) => !r.located).length, d.riders.some((r: Any) => !r.located)],
      ]} />
      <Box title={`Orders waiting for a rider · ${waiting.length} of ${d.waiting.length}`} note={d.ops.autoDispatch ? `Each packed order is offered to the best rider for ${d.ops.offerSec} s (nearest, least busy, or already collecting nearby within ${d.ops.groupKm} km), up to ${d.ops.tries} riders, then to everyone on duty. Change this in Settings. Refreshes every 10 seconds.` : "Automatic dispatch is off (Settings): every packed order is shown to every rider on duty."}>
        <Err e={msg} />
        <div className="mb-3"><FilterBar active={!!(q || state || ph || cash || express)} clear={() => { setQ(""); setState(""); setPh(""); setCash(false); setExpress(false); }}>
          <Search value={q} set={setQ} placeholder="Order, pharmacy, rider" />
          <Sel label="Now" all="Any state" value={state} set={setState} options={countBy(d.waiting as Any[], stateOf, (k) => STATE[k])} />
          <Sel label="Pharmacy" all="Any pharmacy" value={ph} set={setPh} options={countBy(d.waiting as Any[], (w) => w.pharmacy)} />
          <Toggle on={cash} set={setCash}>Cash</Toggle><Toggle on={express} set={setExpress}>Express</Toggle>
        </FilterBar></div>
        <DataTable rows={waiting} cols={wcols} rowKey={(w) => w.id} initialSort={["wait", "desc"]} csvName="waiting-for-rider" empty={d.waiting.length ? "No waiting order matches these filters." : "No packed order is waiting for a rider."} />
      </Box>
      <Box title={`Riders on duty · ${riders.length} of ${d.riders.length}`} note="A rider without a recent location can't be chosen automatically; they still see trips opened to everyone.">
        <div className="mb-3 flex flex-wrap items-center gap-2"><Pills label="Riders" value={rf} set={setRf} options={RF.map(([k, t, fn]) => [k, t, (d.riders as Any[]).filter(fn).length])} /><Search value={rq} set={setRq} placeholder="Rider, last 4 digits, order" width="w-48" /></div>
        <DataTable rows={riders} cols={rcols} rowKey={(r) => `${r.phone}-${r.name}`} initialSort={["trips", "asc"]} csvName="riders-on-duty" empty={d.riders.length ? "No rider matches." : "No rider is on duty."} />
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ delivery times
function Eta({ role }: { role: string }) {
  const { d, err, reload } = useOps("view=eta");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [q, setQ] = useUrlState("q", "");
  const [f, setF] = useUrlState("f", { low: false, differs: false, few: false });
  useEffect(() => { if (d) setEdit(Object.fromEntries(Object.entries(d.applied.times).map(([k, v]) => [k, String(v)]))); }, [d]);
  if (!d) return <Err e={err} />;
  const canApply = role === "manager";
  const rows: Any[] = d.base.map((p: Any) => ({ ...p, s: d.stats.find((s: Any) => s.ph === p.id && s.part === "all") ?? null, now: d.applied.times[p.id] ?? p.eta }));
  const test = { low: (r: Any) => r.s?.onTimePct != null && r.s.onTimePct < 90, differs: (r: Any) => !!r.s?.suggested && r.s.suggested !== r.now, few: (r: Any) => !r.s?.suggested };
  const shown = rows.filter((r) => textMatch(q, r.name) && (Object.keys(f) as (keyof typeof f)[]).every((k) => !f[k] || test[k](r)));
  const num = (v: number | null | undefined, unit = " min") => (v == null ? "–" : `${v}${unit}`);
  const withStats = rows.filter((r) => r.s?.n);
  const orders = withStats.reduce((t, r) => t + r.s.n, 0);
  const onTime = orders ? Math.round(withStats.reduce((t, r) => t + (r.s.onTimePct ?? 0) * r.s.n, 0) / orders) : null;
  const cols: Col<Any>[] = [
    { key: "name", label: "Pharmacy", sort: (r) => r.name, render: (r) => <b>{r.name}</b> },
    { key: "n", label: "Orders", sort: (r) => r.s?.n ?? 0, render: (r) => r.s?.n ?? 0 },
    { key: "hand", label: "Hand-over", sort: (r) => r.s?.handoverMin, render: (r) => num(r.s?.handoverMin) },
    { key: "km", label: "Ride per km", sort: (r) => r.s?.minPerKm, render: (r) => num(r.s?.minPerKm) },
    { key: "med", label: "Median", sort: (r) => r.s?.medianMin, render: (r) => num(r.s?.medianMin) },
    { key: "p80", label: "80% within", sort: (r) => r.s?.p80Min, render: (r) => num(r.s?.p80Min) },
    { key: "prom", label: "Promised", sort: (r) => r.s?.promisedMin, render: (r) => num(r.s?.promisedMin) },
    { key: "on", label: "On time", sort: (r) => r.s?.onTimePct, render: (r) => r.s?.onTimePct != null ? <Chip tone={r.s.onTimePct >= 90 ? "green" : r.s.onTimePct >= 75 ? "amber" : "red"}>{r.s.onTimePct}%</Chip> : "–" },
    { key: "now", label: "Promise now", sort: (r) => r.now, render: (r) => `${r.now} min${d.applied.times[r.id] ? "" : " (catalogue)"}` },
    { key: "sug", label: "Suggested", sort: (r) => r.s?.suggested ?? null, csv: (r) => r.s?.suggested ?? "", render: (r) => r.s?.suggested ? <button type="button" disabled={!canApply} className="font-semibold text-green-700 underline disabled:no-underline" onClick={() => setEdit({ ...edit, [r.id]: String(r.s.suggested) })}>{r.s.suggested} min</button> : <span className="text-muted">too few orders</span> },
    { key: "edit", label: "New promise", render: (r) => <input disabled={!canApply} className={`${field} h-8 w-20`} inputMode="numeric" placeholder={`${r.eta}`} value={edit[r.id] ?? ""} onChange={(e) => setEdit({ ...edit, [r.id]: e.target.value.replace(/\D/g, "").slice(0, 3) })} aria-label={`Promised minutes for ${r.name}`} /> },
  ];
  const partRows: Any[] = d.base.map((p: Any) => ({ id: p.id, name: p.name, parts: Object.fromEntries(d.parts.map((part: Any) => [part.k, d.stats.find((x: Any) => x.ph === p.id && x.part === part.k) ?? null])) }));
  const pcols: Col<Any>[] = [
    { key: "name", label: "Pharmacy", sort: (r) => r.name, render: (r) => r.name },
    ...d.parts.map((part: Any): Col<Any> => ({ key: part.k, label: `${part.k[0].toUpperCase()}${part.k.slice(1)} (${part.label})`, sort: (r) => r.parts[part.k]?.medianMin ?? null, csv: (r) => r.parts[part.k]?.medianMin ?? "",
      render: (r) => { const s = r.parts[part.k]; return s ? <span>{s.medianMin} min median<span className="t-micro block text-muted">{s.n} orders</span></span> : "–"; } })),
  ];
  return (
    <div className="space-y-4">
      <Tiles items={[["Orders measured (4 weeks)", orders], ["On time overall", onTime === null ? "–" : `${onTime}%`, onTime !== null && onTime < 90], ["Pharmacies below 90% on time", rows.filter(test.low).length, rows.some(test.low)], ["Suggestion differs from promise", rows.filter(test.differs).length], ["Too few orders to suggest", rows.filter(test.few).length], ["Rain mode", d.rain ? `On, +${d.rainExtraMin} min` : "Off", !!d.rain]]} />
      <Box title="Rain mode" right={role === "manager" || role === "lead" ? <Button small tone={d.rain ? "danger" : "secondary"} onClick={async () => { const r = await opsAct({ action: "rain", on: !d.rain }); setMsg(r.error ?? ""); reload(); }}>{d.rain ? "Turn rain mode off" : "Turn rain mode on"}</Button> : null}
        note={d.rain ? `On: every new order is promised ${d.rainExtraMin} extra minutes.` : `Off. Turn it on when it rains; new orders are then promised ${d.rainExtraMin} extra minutes (Settings). No weather feed is connected yet, so this is a manual switch.`}>
        <Err e={msg} />
      </Box>
      <Box title="Promised times per pharmacy" note="Learned from orders delivered in the last 4 weeks. Suggested = the time 80% of orders made it in, rounded up to 5 minutes (needs at least 10 orders). A city manager applies it; the customer app then promises that time.">
        <div className="mb-3"><FilterBar active={!!q || Object.values(f).some(Boolean)} clear={() => { setQ(""); setF({ low: false, differs: false, few: false }); }}>
          <Search value={q} set={setQ} placeholder="Pharmacy" width="w-48" />
          <Toggle on={f.low} set={(v) => setF({ ...f, low: v })}>Below 90% on time ({rows.filter(test.low).length})</Toggle>
          <Toggle on={f.differs} set={(v) => setF({ ...f, differs: v })}>Suggestion differs ({rows.filter(test.differs).length})</Toggle>
          <Toggle on={f.few} set={(v) => setF({ ...f, few: v })}>Too few orders ({rows.filter(test.few).length})</Toggle>
        </FilterBar></div>
        <DataTable rows={shown} cols={cols} rowKey={(r) => r.id} initialSort={["on", "asc"]} csvName="delivery-times" empty="No pharmacy matches." />
        {canApply && <div className="mt-3 flex flex-wrap items-center gap-2"><Button onClick={async () => { const times = Object.fromEntries(Object.entries(edit).filter(([, v]) => v).map(([k, v]) => [k, Number(v)])); const r = await opsAct({ action: "eta_apply", times }); setMsg(r.error ?? "Saved: new orders use these times"); reload(); }}>Apply promised times</Button><span className="t-caption text-muted">Empty = the catalogue time (shown faint).{d.applied.at ? ` Last applied by ${d.applied.by}, ${when(d.applied.at)}.` : ""}</span></div>}
      </Box>
      <Box title="By part of the day" note="Median minutes from order to delivery. Where a pharmacy is much slower at one time of day, staff it better then, or ask the pharmacy. Click a heading to find the slowest.">
        <DataTable rows={partRows.filter((r) => textMatch(q, r.name))} cols={pcols} rowKey={(r) => r.id} csvName="delivery-times-by-part-of-day" />
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ stock
export function Stock({ role }: { role: string }) {
  const [ph, setPh] = useUrlState("ph", "");
  const [q, setQ] = useUrlState("q", "");
  const [msg, setMsg] = useState("");
  const [pq, setPq] = useUrlState("pq", "");
  const [oq, setOq] = useUrlState("oq", "");
  const [how, setHow] = useUrlState("how", "");
  const [dash, setDash] = useUrlState("dash", "");
  const { d, err, reload } = useOps(`view=stock&ph=${ph}&q=${encodeURIComponent(q)}`);
  if (!d) return <Err e={err} />;
  const can = role !== "support";
  const mark = async (id: string, out: boolean) => { const r = await opsAct({ action: "stock_mark", ph, id, out }); setMsg(r.error ?? (out ? "Marked out of stock" : "Back in stock")); reload(); };
  const HOW: Record<string, string> = { short: "Short on an order", file: "Stock file", marked: "Marked" };
  const phs: Any[] = d.pharmacies.filter((p: Any) => textMatch(pq, p.name) && (!dash || (dash === "yes") === !!p.onDashboard));
  const outs: Any[] = d.out.filter((x: Any) => textMatch(oq, x.name, x.by) && (!how || (HOW[x.how] ? x.how : "marked") === how));
  const pcols: Col<Any>[] = [
    { key: "name", label: "Pharmacy", sort: (p) => p.name, render: (p) => <b>{p.name}</b> },
    { key: "out", label: "Out of stock", sort: (p) => p.out, render: (p) => p.out ? <Chip tone={p.out >= 10 ? "amber" : "plain"}>{p.out}</Chip> : 0 },
    { key: "dash", label: "On the pharmacy dashboard", sort: (p) => (p.onDashboard ? 1 : 0), csv: (p) => (p.onDashboard ? "yes" : "no"), render: (p) => (p.onDashboard ? "Yes" : <span className="text-muted">No</span>) },
    { key: "open", label: "", render: (p) => <Button small tone={ph === p.id ? "primary" : "ghost"} onClick={() => { setPh(ph === p.id ? "" : p.id); setQ(""); setOq(""); setHow(""); }}>{ph === p.id ? "Close" : "Open"}</Button> },
  ];
  const ocols: Col<Any>[] = [
    { key: "name", label: "Out of stock", sort: (x) => x.name, render: (x) => x.name },
    { key: "how", label: "How", sort: (x) => HOW[x.how] ?? "Marked", render: (x) => HOW[x.how] ?? "Marked" },
    { key: "by", label: "By", sort: (x) => x.by, render: (x) => x.by },
    { key: "at", label: "Since", sort: (x) => x.at, csv: (x) => date(x.at), render: (x) => <span>{date(x.at)}<span className="t-micro block text-muted">{Math.max(0, Math.round((Date.now() - x.at) / 864e5))} days</span></span> },
    { key: "act", label: "", render: (x) => (can ? <Button small tone="secondary" onClick={() => mark(x.id, false)}>Back in stock</Button> : null) },
  ];
  const total = d.pharmacies.reduce((t: number, p: Any) => t + p.out, 0);
  return (
    <div className="space-y-4">
      <Tiles items={[["Pharmacies", d.pharmacies.length], ["Items out of stock", total], ["Pharmacies with 10+ out", d.pharmacies.filter((p: Any) => p.out >= 10).length], ["Not on the dashboard", d.pharmacies.filter((p: Any) => !p.onDashboard).length]]} cols="lg:grid-cols-4" />
      <Box title="Out of stock by pharmacy" note="Customers aren't offered an item from a pharmacy that is out of it, so fewer orders hit 'an item is short'. Pharmacies mark items on their dashboard, report them short on an order, or upload a stock file; MedMate staff can do it for them here.">
        <div className="mb-3"><FilterBar active={!!(pq || dash)} clear={() => { setPq(""); setDash(""); }}>
          <Search value={pq} set={setPq} placeholder="Pharmacy" width="w-48" />
          <Sel label="Dashboard" all="On the dashboard or not" value={dash} set={setDash} options={[["yes", "On the dashboard"], ["no", "Not on the dashboard"]]} />
        </FilterBar></div>
        <DataTable rows={phs} cols={pcols} rowKey={(p) => p.id} initialSort={["out", "desc"]} csvName="stock-by-pharmacy" rowClass={(p) => (ph === p.id ? "bg-surface-2" : "")} />
      </Box>
      {ph && (
        <Box title={d.pharmacies.find((p: Any) => p.id === ph)?.name ?? ""} note={d.importedAt ? `Last stock file: ${when(d.importedAt)}` : "No stock file uploaded yet."}>
          <Err e={msg} />
          {can && <div className="mb-3 flex flex-wrap items-center gap-2">
            <input className={`${field} w-72`} placeholder="Find a medicine to mark out of stock" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search medicines" />
            <label className="t-caption flex items-center gap-2">Stock file (CSV: name or code, quantity) <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const r = await opsAct({ action: "stock_file", ph, text: await f.text() }); setMsg(r.error ?? `Read: ${r.data.out} out, ${r.data.back} back in${r.data.unknownCount ? `, ${r.data.unknownCount} not recognised` : ""}`); reload(); }} /></label>
          </div>}
          {d.found.length > 0 && <div className="mb-3"><Table head={["Medicine", ""]} rows={d.found.map((p: Any) => [p.name, <Button key="b" small tone={p.out ? "secondary" : "danger"} onClick={() => mark(p.id, !p.out)}>{p.out ? "Back in stock" : "Out of stock"}</Button>])} /></div>}
          <div className="mb-3"><FilterBar active={!!(oq || how)} clear={() => { setOq(""); setHow(""); }}>
            <Search value={oq} set={setOq} placeholder="Filter the out-of-stock list" width="w-56" />
            <Sel label="How" all="Any way" value={how} set={setHow} options={countBy(d.out as Any[], (x) => (HOW[x.how] ? x.how : "marked"), (k) => HOW[k])} />
          </FilterBar></div>
          <DataTable rows={outs} cols={ocols} rowKey={(x) => x.id} initialSort={["at", "desc"]} csvName="out-of-stock" empty={d.out.length ? "Nothing matches." : "Nothing marked out of stock."} />
        </Box>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ customer messages
const KIND: Record<string, string> = { update: "Order update", on_the_way: "On the way", delivered: "Delivered", case: "Complaint", refund: "Refund", test: "Test", chat: "Support chat", partner: "Partner", escalation: "Escalation to staff" };
function Outbox({ role }: { role: string }) {
  const r = useRange(2);
  const [status, setStatus] = useUrlState("status", "all");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useUrlState("q", "");
  const [kind, setKind] = useUrlState("kind", "");
  const [by, setBy] = useUrlState("by", "");
  const [order, setOrder] = useUrlState("withOrder", false);
  const { d, err, reload } = useOps(`view=outbox&${r.q}`);
  const CH = { whatsapp: "WhatsApp", sms: "SMS", test: "Test mode" } as Record<string, string>;
  const all: Any[] = d?.items ?? [];
  const base = all.filter((m) => (!kind || m.kind === kind) && (!by || (by === "-" ? !m.by : m.by === by)) && (!order || !!m.orderId) && textMatch(q, m.text, m.orderId, m.phone, m.by, m.error));
  const shown = base.filter((m) => status === "all" || m.status === status);
  const cols: Col<Any>[] = [
    { key: "at", label: "When", sort: (m) => m.at, csv: (m) => when(m.at), render: (m) => <span className="whitespace-nowrap">{when(m.at)}</span> },
    { key: "to", label: "To", sort: (m) => m.phone, render: (m) => m.phone },
    { key: "order", label: "Order", sort: (m) => m.orderId ?? null, csv: (m) => m.orderId ?? "", render: (m) => (m.orderId ? `#${m.orderId}` : "–") },
    { key: "kind", label: "About", sort: (m) => KIND[m.kind] ?? m.kind, render: (m) => KIND[m.kind] ?? m.kind },
    { key: "text", label: "Message", csv: (m) => m.text, render: (m) => <span className="block max-w-md">{m.text}</span> },
    { key: "by", label: "Sent by", sort: (m) => m.by ?? null, csv: (m) => m.by ?? "", render: (m) => m.by ?? <span className="text-muted">Automatic</span> },
    { key: "status", label: "Status", sort: (m) => m.status, csv: (m) => `${m.status}${m.error ? `: ${m.error}` : ""}`, render: (m) => <Chip tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "plain"}>{m.status === "test" ? "Test mode" : m.status === "sent" ? `Sent · ${CH[m.channel]}` : `Failed${m.error ? `: ${m.error}` : ""}`}</Chip> },
    { key: "act", label: "", render: (m) => m.status === "failed" && (role === "manager" || role === "lead") ? <Button small tone="secondary" onClick={async () => { const x = await opsAct({ action: "resend", id: m.id }); setMsg(x.error ?? ""); reload(); }}>Send again</Button> : null },
  ];
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Messages", all.length], ["Sent", all.filter((m) => m.status === "sent").length], ["Failed", all.filter((m) => m.status === "failed").length, all.some((m) => m.status === "failed")], ["Test mode (not sent)", all.filter((m) => m.status === "test").length], ["Customers messaged", new Set(all.map((m) => m.phone)).size], ["Sent by staff", all.filter((m) => m.by).length]]} />}
      <Box title="Messages to customers" right={r.el}
        note={d ? (d.channel === "test" ? "Test mode: no WhatsApp or SMS provider is set up, so nothing leaves MedMate. These are the messages customers would get. Set WHATSAPP_TOKEN and WHATSAPP_PHONE_ID (or the TWILIO_* settings) to send for real." : `Sending by ${CH[d.channel]}. Failed messages can be sent again.`) + " Up to the latest 2,000 in the dates chosen." : undefined}>
        <Err e={err || msg} />
        {d && <div className="mb-3 space-y-2">
          <Pills label="Status" value={status} set={setStatus} options={[["all", "All", base.length], ["sent", "Sent", base.filter((m) => m.status === "sent").length], ["failed", "Failed", base.filter((m) => m.status === "failed").length], ["test", "Test mode", base.filter((m) => m.status === "test").length]]} />
          <FilterBar active={status !== "all" || !!(q || kind || by || order)} clear={() => { setStatus("all"); setQ(""); setKind(""); setBy(""); setOrder(false); }}>
            <Search value={q} set={setQ} placeholder="Words, order, last 4 digits" />
            <Sel label="About" all="Any kind" value={kind} set={setKind} options={countBy(all, (m) => m.kind, (k) => KIND[k] ?? k)} />
            <Sel label="Sent by" all="Anyone" value={by} set={setBy} options={[["-", "Automatic", all.filter((m) => !m.by).length], ...countBy(all, (m) => m.by)]} />
            <Toggle on={order} set={setOrder}>About an order</Toggle>
          </FilterBar>
        </div>}
        {d && <DataTable rows={shown} cols={cols} rowKey={(m) => m.id} initialSort={["at", "desc"]} csvName="customer-messages" empty={all.length ? "No message matches these filters." : "No messages in this period."} />}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ refunds and cash
const METHOD: Record<string, string> = { wallet: "MedMate Money", upi: "UPI", bank: "Bank" };
function Payments({ role }: { role: string }) {
  const r = useRange(7);
  const { d, err, reload } = useOps(`view=payments&${r.q}`);
  const [status, setStatus] = useUrlState("status", "all");
  const [q, setQ] = useUrlState("q", "");
  const [method, setMethod] = useUrlState("method", "");
  const [by, setBy] = useUrlState("by", "");
  const [rule, setRule] = useUrlState("rule", false);
  const [gap, setGap] = useUrlState("gap", false);
  const refunds: Any[] = d?.refunds ?? [];
  const base = refunds.filter((x) => (!method || x.method === method) && (!by || x.approvedBy === by) && (!rule || x.rule) && textMatch(q, x.orderId, x.phone, x.utr, x.approvedBy, x.note));
  const shown = base.filter((x) => status === "all" || x.status === status);
  const sum = (xs: Any[]) => xs.reduce((t, x) => t + x.amount, 0);
  const toPay = refunds.filter((x) => x.status === "to_pay");
  const cols: Col<Any>[] = [
    { key: "at", label: "When", sort: (x) => x.at, csv: (x) => when(x.at), render: (x) => <span className="whitespace-nowrap">{when(x.at)}</span> },
    { key: "cust", label: "Customer", sort: (x) => x.phone, render: (x) => x.phone },
    { key: "order", label: "Order", sort: (x) => x.orderId ?? null, csv: (x) => x.orderId ?? "", render: (x) => (x.orderId ? `#${x.orderId}` : "–") },
    { key: "amount", label: "Amount", sort: (x) => x.amount, render: (x) => <b>{inr(x.amount)}</b> },
    { key: "method", label: "To", sort: (x) => METHOD[x.method], render: (x) => METHOD[x.method] ?? x.method },
    { key: "by", label: "Approved", sort: (x) => x.approvedBy, csv: (x) => `${x.approvedBy}${x.rule ? " (by rule)" : ""}`, render: (x) => <span>{x.approvedBy}{x.rule && <span className="t-micro block text-muted">by rule</span>}</span> },
    { key: "waited", label: "Waiting", sort: (x) => (x.status === "to_pay" ? Date.now() - x.at : null), csv: (x) => (x.status === "to_pay" ? Math.round((Date.now() - x.at) / 864e5) : ""), render: (x) => x.status === "to_pay" ? <span className={Date.now() - x.at > 5 * 864e5 ? "font-semibold text-red" : ""}>{Math.round((Date.now() - x.at) / 864e5)} days</span> : "–" },
    { key: "status", label: "Status", sort: (x) => ["to_pay", "failed", "paid"].indexOf(x.status), csv: (x) => `${x.status}${x.utr ? ` ${x.utr}` : ""}`, render: (x) => x.status === "to_pay" ? <RefundPay x={x} can={role === "manager" || role === "lead"} done={reload} /> : <Chip tone={x.status === "paid" ? "green" : "red"}>{x.status === "paid" ? `Paid${x.utr ? ` · ${x.utr}` : ""}` : "Failed"}</Chip> },
    { key: "paid", label: "Paid", sort: (x) => x.paidAt ?? null, csv: (x) => (x.paidAt ? when(x.paidAt) : ""), render: (x) => (x.paidAt ? <span className="whitespace-nowrap">{when(x.paidAt)}{x.paidBy && <span className="t-micro block text-muted">{x.paidBy}</span>}</span> : "–") },
  ];
  const riders: Any[] = (d?.money.riders ?? []).filter((x: Any) => !gap || x.gap > 0);
  const ccols: Col<Any>[] = [
    { key: "name", label: "Rider", sort: (x) => x.name, csv: (x) => `${x.name} (${x.phone})`, render: (x) => `${x.name} (${x.phone})` },
    { key: "col", label: "Collected", sort: (x) => x.collected, render: (x) => inr(x.collected) },
    { key: "dep", label: "Handed in", sort: (x) => x.deposited, render: (x) => inr(x.deposited) },
    { key: "gap", label: "Still with rider", sort: (x) => x.gap, render: (x) => (x.gap > 0 ? <Chip tone="amber">{inr(x.gap)}</Chip> : "–") },
    { key: "days", label: "By day", csv: (x) => x.days.map((y: Any) => `${y.date}: ${y.collected} in, ${y.deposited} handed`).join("; "), render: (x) => <span className="t-caption">{x.days.map((y: Any) => `${y.date.slice(5)}: ${inr(y.collected)} in, ${inr(y.deposited)} handed`).join(" · ")}</span> },
  ];
  const ucols: Col<Any>[] = [
    { key: "id", label: "Order", sort: (u) => u.id, render: (u) => `#${u.id}` },
    { key: "total", label: "Value", sort: (u) => u.total, render: (u) => inr(u.total) },
    { key: "at", label: "Placed", sort: (u) => u.at, csv: (u) => when(u.at), render: (u) => when(u.at) },
  ];
  return (
    <div className="space-y-4">
      {d && <Tiles items={[
        ["Refunds", `${refunds.length} · ${inr(sum(refunds))}`],
        ["Still to pay", `${toPay.length} · ${inr(sum(toPay))}`, toPay.length > 0],
        ["To pay for 5+ days", toPay.filter((x) => Date.now() - x.at > 5 * 864e5).length, toPay.some((x) => Date.now() - x.at > 5 * 864e5)],
        ["Paid", inr(sum(refunds.filter((x) => x.status === "paid")))],
        ["Failed", refunds.filter((x) => x.status === "failed").length, refunds.some((x) => x.status === "failed")],
        ["Approved by rule", refunds.length ? `${Math.round((refunds.filter((x) => x.rule).length / refunds.length) * 100)}%` : "–"],
        ["Cash orders", `${d.money.cod} · ${inr(d.money.codValue)}`],
        ["Prepaid orders", `${d.money.prepaid} · ${inr(d.money.prepaidValue)}`],
        ["Cash still with riders", inr(d.money.riders.reduce((t: number, x: Any) => t + Math.max(0, x.gap), 0)), d.money.riders.some((x: Any) => x.gap > 0)],
        ["Prepaid, no payment reference", d.money.unpaid.length, d.money.unpaid.length > 0],
      ]} cols="lg:grid-cols-5" />}
      <Box title="Refunds" right={r.el} note="Refunds from support cases and returns. MedMate Money refunds are paid at once; UPI and bank refunds stay 'to pay' until Finance records the bank reference (UTR). The customer is told at each step.">
        <Err e={err} />
        {d && <div className="mb-3 space-y-2">
          <Pills label="Status" value={status} set={setStatus} options={[["all", "All", base.length], ["to_pay", "To pay", base.filter((x) => x.status === "to_pay").length], ["paid", "Paid", base.filter((x) => x.status === "paid").length], ["failed", "Failed", base.filter((x) => x.status === "failed").length]]} />
          <FilterBar active={status !== "all" || !!(q || method || by || rule)} clear={() => { setStatus("all"); setQ(""); setMethod(""); setBy(""); setRule(false); }}>
            <Search value={q} set={setQ} placeholder="Order, last 4 digits, UTR, staff" />
            <Sel label="Refund to" all="Any method" value={method} set={setMethod} options={countBy(refunds, (x) => x.method, (k) => METHOD[k] ?? k)} />
            <Sel label="Approved by" all="Anyone" value={by} set={setBy} options={countBy(refunds, (x) => x.approvedBy)} />
            <Toggle on={rule} set={setRule}>Approved by rule</Toggle>
          </FilterBar>
        </div>}
        {d && <DataTable rows={shown} cols={cols} rowKey={(x) => x.id} initialSort={["waited", "desc"]} csvName="refunds" empty={refunds.length ? "No refund matches these filters." : "No refunds in this period."}
          footer={shown.length ? `Total shown ${inr(sum(shown))}` : undefined} />}
      </Box>
      {d && (
        <Box title="Cash and payments check" right={<Toggle on={gap} set={setGap}>Cash still with rider</Toggle>} note="Cash riders collected against cash they handed in, per day, for the dates above. A gap that stays open is cash still with the rider. Prepaid orders without a payment reference may not have been paid.">
          <DataTable rows={riders} cols={ccols} rowKey={(x) => x.phone} initialSort={["gap", "desc"]} csvName="rider-cash" empty="No cash collected in this period." />
          {d.money.unpaid.length > 0 && <div className="mt-3"><h4 className="t-caption mb-1 font-bold text-gold-ink">Prepaid, no payment reference: check with the payment provider</h4><DataTable rows={d.money.unpaid} cols={ucols} rowKey={(u) => u.id} csvName="prepaid-no-reference" /></div>}
        </Box>
      )}
    </div>
  );
}
function RefundPay({ x, can, done }: { x: Any; can: boolean; done: () => void }) {
  const [utr, setUtr] = useState("");
  const [e, setE] = useState("");
  if (!can) return <Chip tone="amber">To pay</Chip>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input className={`${field} h-8 w-36`} placeholder="Bank ref (UTR)" value={utr} onChange={(ev) => setUtr(ev.target.value.toUpperCase().slice(0, 30))} aria-label="Bank reference" />
      <Button small disabled={utr.length < 8} onClick={async () => { const r = await opsAct({ action: "refund_mark", id: x.id, status: "paid", utr }); setE(r.error ?? ""); if (!r.error) done(); }}>Paid</Button>
      <Button small tone="ghost" onClick={async () => { const r = await opsAct({ action: "refund_mark", id: x.id, status: "failed" }); setE(r.error ?? ""); if (!r.error) done(); }}>Failed</Button>
      <Err e={e} />
    </span>
  );
}

// ------------------------------------------------------------------ pharmacy partners
function Partners({ role }: { role: string }) {
  const [month, setMonth] = useUrlState("month", new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7));
  const { d, err, reload } = useOps(`view=partners&month=${month}`);
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useUrlState("q", "");
  const [plan, setPlan] = useUrlState("plan", "");
  const NO = { papers: false, unpaid: false, low: false, missed: false, noOrders: false };
  const [f, setF] = useUrlState("f", NO);
  const cards: Any[] = d?.cards ?? [];
  const test: Record<keyof typeof NO, (c: Any) => boolean> = {
    papers: (c) => c.alerts.length > 0, unpaid: (c) => !c.paid && c.payable > 0, low: (c) => c.acceptedPct !== null && c.acceptedPct < 90, missed: (c) => c.missed + c.shorts > 0, noOrders: (c) => !c.delivered,
  };
  const shown = cards.filter((c) => textMatch(q, c.name) && (!plan || c.plan === plan) && (Object.keys(NO) as (keyof typeof NO)[]).every((k) => !f[k] || test[k](c)));
  const sum = (xs: Any[], k: string) => xs.reduce((t, c) => t + (Number(c[k]) || 0), 0);
  const cols: Col<Any>[] = [
    { key: "name", label: "Pharmacy", sort: (c) => c.name, render: (c) => <b>{c.name}</b> },
    { key: "plan", label: "Plan", sort: (c) => c.plan, csv: (c) => `${c.plan}${c.subStatus === "trial" ? " (trial)" : ""}`, render: (c) => <span>{c.plan}{c.subStatus === "trial" && <span className="t-micro block text-muted">trial to {c.trialEnds}</span>}</span> },
    { key: "offers", label: "Offers", sort: (c) => c.offers, render: (c) => c.offers },
    { key: "acc", label: "Accepted", sort: (c) => c.acceptedPct, render: (c) => (c.acceptedPct === null ? "–" : <Chip tone={c.acceptedPct >= 90 ? "green" : c.acceptedPct >= 75 ? "amber" : "red"}>{c.acceptedPct}%</Chip>) },
    { key: "ans", label: "Answer time", sort: (c) => c.answerSec, render: (c) => (c.answerSec === null ? "–" : `${c.answerSec}s`) },
    { key: "missed", label: "Missed", sort: (c) => c.missed, render: (c) => (c.missed ? <span className="text-red">{c.missed}</span> : 0) },
    { key: "short", label: "Short", sort: (c) => c.shorts, render: (c) => (c.shorts ? <span className="text-red">{c.shorts}</span> : 0) },
    { key: "del", label: "Delivered", sort: (c) => c.delivered, render: (c) => c.delivered },
    { key: "rating", label: "Rating", sort: (c) => c.rating, render: (c) => c.rating ?? "–" },
    { key: "value", label: "Items value", sort: (c) => c.value, render: (c) => inr(c.value) },
    { key: "comm", label: "Commission", sort: (c) => c.commission, csv: (c) => c.commission, render: (c) => `${inr(c.commission)} (${c.pct}%)` },
    { key: "fee", label: "Plan fee", sort: (c) => c.planFee, render: (c) => (c.planFee ? inr(c.planFee) : "–") },
    { key: "promo", label: "Promotion charge", sort: (c) => c.promoCharge, render: (c) => (c.promoCharge ? <span>{inr(c.promoCharge)}<span className="t-micro block text-muted">of {inr(c.promoSpend)} spent</span></span> : "–") },
    { key: "pay", label: "Payable", sort: (c) => c.payable, render: (c) => <b>{inr(c.payable)}</b> },
    { key: "papers", label: "Papers", sort: (c) => c.alerts.length, csv: (c) => c.alerts.map((a: Any) => a.text).join("; ") || "OK", render: (c) => <Alerts list={c.alerts} /> },
    { key: "act", label: "", sort: (c) => (c.paid ? 1 : 0), csv: (c) => (c.paid ? `paid ${c.paid.ref}` : ""), render: (c) => <span className="flex flex-wrap items-center gap-1.5">{c.paid ? <Chip tone="green">Paid · {c.paid.ref}</Chip> : role === "manager" && c.payable > 0 ? <Payout month={month} ph={c.id} amount={c.payable} done={reload} /> : null}<Button small tone="ghost" onClick={() => setOpen(open === c.id ? null : c.id)}>Record</Button></span> },
  ];
  const accepted = cards.filter((c) => c.acceptedPct !== null);
  return (
    <div className="space-y-4">
      {d && <Tiles items={[
        ["Pharmacies", cards.length], ["Delivered", sum(cards, "delivered")], ["Items value", inr(sum(cards, "value"))], ["Commission", inr(sum(cards, "commission"))],
        ["Payable", inr(sum(cards, "payable"))], ["Paid", `${cards.filter((c) => c.paid).length} of ${cards.filter((c) => c.payable > 0 || c.paid).length}`],
        ["Still to pay", inr(sum(cards.filter(test.unpaid), "payable")), cards.some(test.unpaid)],
        ["Accepted (average)", accepted.length ? `${Math.round(sum(accepted, "acceptedPct") / accepted.length)}%` : "–"],
        ["Missed or short", sum(cards, "missed") + sum(cards, "shorts"), cards.some(test.missed)], ["Papers to check", cards.filter(test.papers).length, cards.some(test.papers)],
      ]} cols="lg:grid-cols-5" />}
      <Box title="Scorecard and payout" right={<input type="month" className={`${field} h-8`} value={month} max={new Date().toISOString().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />}
        note="Offers answered, speed, misses and shorts for the month, and what MedMate owes each pharmacy: delivered items less commission, plan fee and promotion charges. A pharmacy whose drug licence has expired is closed for orders until its record is updated.">
        <Err e={err} />
        {d && <div className="mb-3 space-y-2">
          <FilterBar active={!!(q || plan) || Object.values(f).some(Boolean)} clear={() => { setQ(""); setPlan(""); setF(NO); }}>
            <Search value={q} set={setQ} placeholder="Pharmacy" width="w-48" />
            <Sel label="Plan" all="Any plan" value={plan} set={setPlan} options={countBy(cards, (c) => c.plan)} />
          </FilterBar>
          <div className="flex flex-wrap gap-1.5">{([["unpaid", "Not paid yet"], ["papers", "Papers to check"], ["low", "Accepted below 90%"], ["missed", "Missed or short"], ["noOrders", "No deliveries"]] as [keyof typeof NO, string][]).map(([k, t]) => <Toggle key={k} on={f[k]} set={(v) => setF({ ...f, [k]: v })}>{t} ({cards.filter(test[k]).length})</Toggle>)}</div>
        </div>}
        {d && <DataTable rows={shown} cols={cols} rowKey={(c) => c.id} initialSort={["pay", "desc"]} csvName={`partners-${month}`} empty="No pharmacy matches." footer={shown.length ? `Payable shown ${inr(sum(shown, "payable"))}` : undefined} />}
      </Box>
      {d && open && <PartnerForm key={open} ph={open} name={d.cards.find((c: Any) => c.id === open)?.name} doc={d.docs[open]} defaultPct={d.defaultPct} canEdit={role === "manager"} done={() => { setOpen(null); reload(); }} />}
    </div>
  );
}
function Payout({ month, ph, amount, done }: { month: string; ph: string; amount: number; done: () => void }) {
  const [ref, setRef] = useState("");
  const [e, setE] = useState("");
  return (
    <span className="flex items-center gap-1.5">
      <input className={`${field} h-8 w-32`} placeholder="UTR" value={ref} onChange={(ev) => setRef(ev.target.value.toUpperCase().slice(0, 30))} aria-label="Payout bank reference" />
      <Button small disabled={ref.length < 8} onClick={async () => { const r = await opsAct({ action: "payout_mark", month, ph, ref, amount }); setE(r.error ?? ""); if (!r.error) done(); }}>Paid</Button><Err e={e} />
    </span>
  );
}
function PartnerForm({ ph, name, doc, defaultPct, canEdit, done }: { ph: string; name: string; doc: Any; defaultPct: number; canEdit: boolean; done: () => void }) {
  const [f, setF] = useState<Any>({ ...doc, commissionPct: doc.commissionPct ?? "" });
  const [e, setE] = useState("");
  const F = ({ k, label, type = "text" }: { k: string; label: string; type?: string }) => <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">{label}</span><input disabled={!canEdit} type={type} className={field} value={f[k] ?? ""} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} /></label>;
  return (
    <Box title={`${name}: partner record`} note={doc.updatedBy ? `Last updated by ${doc.updatedBy}, ${when(doc.updatedAt)}` : "Not reviewed yet. Check the papers and fill in the dates."}>
      <div className="grid gap-3 sm:grid-cols-3">
        {F({ k: "licenceNo", label: "Drug licence no. (Form 20/21)" })}{F({ k: "licenceExpires", label: "Licence valid until", type: "date" })}{F({ k: "gst", label: "GSTIN" })}
        {F({ k: "pharmacist", label: "Registered pharmacist" })}{F({ k: "pharmacistReg", label: "Pharmacist registration no." })}{F({ k: "pharmacistRegExpires", label: "Registration valid until", type: "date" })}
        {F({ k: "contactName", label: "Contact person (who the tower calls)" })}{F({ k: "contactPhone", label: "Contact phone", type: "tel" })}
        {F({ k: "agreementDate", label: "Agreement signed", type: "date" })}{F({ k: "commissionPct", label: `Commission % (empty = ${defaultPct}%)` })}{F({ k: "bankLast4", label: "Payout account, last 4 digits" })}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!canEdit} checked={!!f.bankVerified} onChange={(ev) => setF({ ...f, bankVerified: ev.target.checked })} /> Payout account verified (penny drop or cancelled cheque)</label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="text-ink-2">Notes</span><input disabled={!canEdit} className={field} value={f.notes ?? ""} onChange={(ev) => setF({ ...f, notes: ev.target.value })} /></label>
      </div>
      <Err e={e} />
      {canEdit && <div className="mt-3"><Button onClick={async () => { const r = await opsAct({ action: "partner_save", ph, doc: f }); setE(r.error ?? ""); if (!r.error) done(); }}>Save record</Button></div>}
    </Box>
  );
}

// ------------------------------------------------------------------ rider records
function RiderRecords({ role }: { role: string }) {
  const r = useRange(7);
  const { d, err, reload } = useOps(`view=riders&${r.q}`);
  const [open, setOpen] = useState<Any | null>(null);
  const [status, setStatus] = useUrlState("status", "all");
  const [q, setQ] = useUrlState("q", "");
  const [papers, setPapers] = useUrlState("papers", "");
  const [eq, setEq] = useUrlState("eq", "");
  const canEdit = role === "manager" || role === "lead";
  const all: Any[] = d?.riders ?? [];
  const st = (x: Any) => (x.status === "suspended" ? "suspended" : x.onDuty ? "on" : "off");
  const base = all.filter((x) => textMatch(q, x.name, x.phoneMasked, x.dlNo, x.vehicleNo, x.emergencyName) && (!papers || (papers === "ok" ? !x.alerts.length : papers === "red" ? x.alerts.some((a: Any) => a.level === "red") : x.alerts.length > 0)));
  const shown = base.filter((x) => status === "all" || st(x) === status);
  const cols: Col<Any>[] = [
    { key: "name", label: "Rider", sort: (x) => x.name || null, csv: (x) => x.name, render: (x) => <b>{x.name || "(no name)"}</b> },
    { key: "phone", label: "Phone", sort: (x) => x.key, csv: (x) => x.phoneMasked, render: (x) => x.phoneMasked },
    { key: "joined", label: "Joined", sort: (x) => x.joined || null, render: (x) => x.joined || "–" },
    { key: "dl", label: "Licence", sort: (x) => x.dlExpires || null, csv: (x) => `${x.dlNo} ${x.dlExpires}`, render: (x) => <span>{x.dlNo || "–"}{x.dlExpires && <span className="t-micro block text-muted">to {x.dlExpires}</span>}</span> },
    { key: "veh", label: "Vehicle", sort: (x) => x.vehicleNo || null, csv: (x) => `${x.vehicleNo} RC ${x.rcExpires} ins ${x.insuranceExpires}`, render: (x) => <span>{x.vehicleNo || "–"}{(x.rcExpires || x.insuranceExpires) && <span className="t-micro block text-muted">{x.rcExpires ? `RC to ${x.rcExpires}` : ""}{x.rcExpires && x.insuranceExpires ? " · " : ""}{x.insuranceExpires ? `insured to ${x.insuranceExpires}` : ""}</span>}</span> },
    { key: "police", label: "Police check", sort: (x) => x.policeVerified || null, render: (x) => x.policeVerified || "–" },
    { key: "papers", label: "Papers", sort: (x) => x.alerts.length, csv: (x) => x.alerts.map((a: Any) => a.text).join("; ") || "OK", render: (x) => <Alerts list={x.alerts} /> },
    { key: "status", label: "Status", sort: (x) => ["on", "off", "suspended"].indexOf(st(x)), csv: (x) => (st(x) === "suspended" ? `Suspended: ${x.suspendReason}` : st(x) === "on" ? "On duty" : "Off duty"), render: (x) => st(x) === "suspended" ? <Chip tone="red">Suspended: {x.suspendReason}</Chip> : st(x) === "on" ? <Chip tone="green">On duty</Chip> : <Chip>Off duty</Chip> },
    { key: "seen", label: "Last seen", sort: (x) => x.seen, csv: (x) => (x.seen ? when(x.seen) : ""), render: (x) => (x.seen ? when(x.seen) : "–") },
    { key: "act", label: "", render: (x) => (canEdit ? <Button small tone="ghost" onClick={() => setOpen(x)}>Open</Button> : null) },
  ];
  const earn: Any[] = (d?.earnings ?? []).filter((x: Any) => textMatch(eq, x.name, x.phone));
  const sum = (k: string) => earn.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const ecols: Col<Any>[] = [
    { key: "name", label: "Rider", sort: (x) => x.name, render: (x) => x.name },
    { key: "phone", label: "Phone", sort: (x) => x.phone, render: (x) => x.phone },
    { key: "trips", label: "Trips", sort: (x) => x.trips, render: (x) => x.trips },
    { key: "ret", label: "Return trips", sort: (x) => x.returns, render: (x) => x.returns },
    { key: "hours", label: "Hours on duty", sort: (x) => x.hours, render: (x) => x.hours },
    { key: "tph", label: "Trips per hour", sort: (x) => (x.hours ? x.trips / x.hours : null), csv: (x) => (x.hours ? Math.round((x.trips / x.hours) * 10) / 10 : ""), render: (x) => (x.hours ? Math.round((x.trips / x.hours) * 10) / 10 : "–") },
    { key: "pay", label: "Pay", sort: (x) => x.pay, render: (x) => inr(x.pay) },
    { key: "ph", label: "Per hour", sort: (x) => x.perHour, render: (x) => (x.perHour === null ? "–" : inr(x.perHour)) },
    { key: "fee", label: "Welfare fee", sort: (x) => x.welfareFee, render: (x) => inr(x.welfareFee) },
  ];
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Riders", all.length], ["On duty", all.filter((x) => st(x) === "on").length], ["Suspended", all.filter((x) => st(x) === "suspended").length], ["Papers to check", all.filter((x) => x.alerts.length).length, all.some((x) => x.alerts.length)], ["Papers expired or missing (red)", all.filter((x) => x.alerts.some((a: Any) => a.level === "red")).length, all.some((x) => x.alerts.some((a: Any) => a.level === "red"))], ["No police check", all.filter((x) => !x.policeVerified).length]]} />}
      <Box title={`Riders · ${shown.length} of ${all.length}`} right={canEdit ? <Button small tone="secondary" onClick={() => setOpen({ status: "active" })}>Add a rider</Button> : null} note="Driving licence, vehicle papers, insurance and police verification. Only a city manager suspends a rider, with a reason the rider is told; a suspended rider can't take trips.">
        <Err e={err} />
        {d && <div className="mb-3 space-y-2">
          <Pills label="Status" value={status} set={setStatus} options={[["all", "All", base.length], ["on", "On duty", base.filter((x) => st(x) === "on").length], ["off", "Off duty", base.filter((x) => st(x) === "off").length], ["suspended", "Suspended", base.filter((x) => st(x) === "suspended").length]]} />
          <FilterBar active={status !== "all" || !!(q || papers)} clear={() => { setStatus("all"); setQ(""); setPapers(""); }}>
            <Search value={q} set={setQ} placeholder="Name, last 4 digits, licence, vehicle" />
            <Sel label="Papers" all="Any papers" value={papers} set={setPapers} options={[["ok", "Papers in order", all.filter((x) => !x.alerts.length).length], ["any", "Something to check", all.filter((x) => x.alerts.length).length], ["red", "Expired or missing", all.filter((x) => x.alerts.some((a: Any) => a.level === "red")).length]]} />
          </FilterBar>
        </div>}
        {d && <DataTable rows={shown} cols={cols} rowKey={(x) => `${x.key}-${x.name}`} initialSort={["papers", "desc"]} csvName="rider-records" empty="No rider matches." />}
      </Box>
      {open && <RiderForm key={open.key ?? "new"} x={open} role={role} done={() => { setOpen(null); reload(); }} />}
      <Box title="Earnings and hours" right={<>{r.el}<Search value={eq} set={setEq} placeholder="Rider" width="w-40" /></>} note={d ? `Pay at ₹${d.perTrip} per trip (Settings) until real payouts exist; the welfare fee is the Karnataka gig workers fee on that pay. Hours count time on duty.` : undefined}>
        {d && <DataTable rows={earn} cols={ecols} rowKey={(x) => `${x.phone}-${x.name}`} initialSort={["pay", "desc"]} csvName="rider-earnings" empty="No trips or duty time in this period."
          footer={earn.length ? `${sum("trips")} trips · ${Math.round(sum("hours") * 10) / 10} hours · pay ${inr(sum("pay"))} · welfare fee ${inr(sum("welfareFee"))}` : undefined} />}
      </Box>
    </div>
  );
}
function RiderForm({ x, role, done }: { x: Any; role: string; done: () => void }) {
  const [f, setF] = useState<Any>({ ...x, phone: x.phoneFull ?? "" });
  const [why, setWhy] = useState("");
  const [e, setE] = useState("");
  const F = ({ k, label, type = "text" }: { k: string; label: string; type?: string }) => <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">{label}</span><input type={type} className={field} value={f[k] ?? ""} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} disabled={k === "phone" && !!x.phoneFull} /></label>;
  return (
    <Box title={x.name ? `${x.name}: rider record` : "New rider"} note={x.updatedBy ? `Last updated by ${x.updatedBy}, ${when(x.updatedAt)}` : "Check the original documents before saving."}>
      <div className="grid gap-3 sm:grid-cols-3">
        {F({ k: "name", label: "Name as on licence" })}{F({ k: "phone", label: "Mobile number" })}{F({ k: "joined", label: "Joined", type: "date" })}
        {F({ k: "dlNo", label: "Driving licence no." })}{F({ k: "dlExpires", label: "Licence valid until", type: "date" })}{F({ k: "policeVerified", label: "Police verification date", type: "date" })}
        {F({ k: "vehicleNo", label: "Vehicle number" })}{F({ k: "rcExpires", label: "Registration (RC) valid until", type: "date" })}{F({ k: "insuranceExpires", label: "Insurance valid until", type: "date" })}
        {F({ k: "emergencyName", label: "Emergency contact name" })}{F({ k: "emergencyPhone", label: "Emergency contact number" })}
      </div>
      <Err e={e} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={async () => { const r = await opsAct({ action: "rider_save", doc: f }); setE(r.error ?? ""); if (!r.error) done(); }}>Save record</Button>
        <Button tone="ghost" onClick={done}>Close</Button>
        {role === "manager" && x.phoneFull && (
          <span className="flex flex-1 flex-wrap items-center gap-2">
            <input className={`${field} min-w-64 flex-1`} placeholder={x.status === "suspended" ? "Why the rider is reinstated" : "Reason the rider will be told"} value={why} onChange={(ev) => setWhy(ev.target.value)} aria-label="Reason" />
            <Button tone={x.status === "suspended" ? "secondary" : "danger"} disabled={why.trim().length < 10} onClick={async () => { const r = await opsAct({ action: "rider_status", phone: x.phoneFull, suspend: x.status !== "suspended", reason: why }); setE(r.error ?? ""); if (!r.error) done(); }}>{x.status === "suspended" ? "Reinstate" : "Suspend"}</Button>
          </span>
        )}
      </div>
    </Box>
  );
}

// ------------------------------------------------------------------ fraud
function Fraud({ role }: { role: string }) {
  const { d, err, reload } = useOps("view=fraud");
  const [show, setShow] = useUrlState("show", "open");
  const [q, setQ] = useUrlState("q", "");
  const [kind, setKind] = useUrlState("kind", "");
  const [level, setLevel] = useUrlState("level", "");
  const [sort, setSort] = useUrlState("sort", "level");
  const flags: Any[] = d?.flags ?? [];
  const names: Record<string, string> = d?.names ?? {};
  const base = flags.filter((f) => (!kind || f.kind === kind) && (!level || f.level === level) && textMatch(q, f.who, f.detail, f.review?.outcome, f.review?.by, ...f.orders));
  const shown = base.filter((f) => show === "all" || (show === "open" ? !f.review : !!f.review)).sort((a, b) =>
    sort === "kind" ? (names[a.kind] ?? "").localeCompare(names[b.kind] ?? "") : sort === "orders" ? b.orders.length - a.orders.length : sort === "reviewed" ? (b.review?.at ?? 0) - (a.review?.at ?? 0) : (a.level === b.level ? 0 : a.level === "red" ? -1 : 1) || (a.review ? 1 : 0) - (b.review ? 1 : 0));
  const download = () => {
    const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const text = [["Check", "Level", "Who", "Detail", "Orders", "Reviewed by", "Outcome"].join(","), ...shown.map((f) => [names[f.kind], f.level, f.who, f.detail, f.orders.join(" "), f.review?.by ?? "", f.review?.outcome ?? ""].map(cell).join(","))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" })); a.download = `fraud-checks-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Flagged (30 days)", flags.length], ["Not reviewed", flags.filter((f) => !f.review).length, flags.some((f) => !f.review)], ["Serious, not reviewed", flags.filter((f) => !f.review && f.level === "red").length, flags.some((f) => !f.review && f.level === "red")], ["Reviewed", flags.filter((f) => f.review).length], ["Orders involved", new Set(flags.flatMap((f) => f.orders)).size], ["Kinds of pattern", new Set(flags.map((f) => f.kind)).size]]} />}
      <Box title="Fraud checks · last 30 days" note="Patterns worth a look. Nothing is blocked automatically: check the orders, decide, and record what you found.">
        <Err e={err} />
        {d && <div className="mb-3 space-y-2">
          <Pills label="Show" value={show} set={setShow} options={[["open", "Not reviewed", base.filter((f) => !f.review).length], ["done", "Reviewed", base.filter((f) => f.review).length], ["all", "All", base.length]]} />
          <FilterBar active={show !== "open" || !!(q || kind || level)} clear={() => { setShow("open"); setQ(""); setKind(""); setLevel(""); }}>
            <Search value={q} set={setQ} placeholder="Who, detail, order, outcome" />
            <Sel label="Check" all="Any check" value={kind} set={setKind} options={countBy(flags, (f) => f.kind, (k) => d.names[k])} />
            <Sel label="Level" all="Any level" value={level} set={setLevel} options={countBy(flags, (f) => f.level, (k) => (k === "red" ? "Serious" : "Worth a look"))} />
            <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="level">Serious first</option><option value="kind">By check</option><option value="orders">Most orders first</option><option value="reviewed">Latest reviewed first</option></select>
            {shown.length > 0 && <button type="button" className="t-caption font-semibold text-green-700 underline" onClick={download}>Download CSV</button>}
          </FilterBar>
        </div>}
        {d && (shown.length === 0 ? <p className="t-caption text-muted">{flags.length ? "Nothing matches these filters." : "Nothing flagged."}</p> : (
          <div className="space-y-2">{shown.map((f: Any) => <FlagRow key={f.id} f={f} name={d.names[f.kind]} can={role === "manager" || role === "lead"} done={reload} />)}</div>
        ))}
      </Box>
    </div>
  );
}
function FlagRow({ f, name, can, done }: { f: Any; name: string; can: boolean; done: () => void }) {
  const [t, setT] = useState("");
  const [e, setE] = useState("");
  return (
    <div className={`rounded-xl border p-3 ${f.review ? "border-line opacity-70" : f.level === "red" ? "border-red" : "border-gold"}`}>
      <p className="flex flex-wrap items-center gap-2 text-sm"><Chip tone={f.review ? "plain" : f.level}>{name}</Chip><b>{f.who}</b><span className="text-ink-2">{f.detail}</span></p>
      {f.orders.length > 0 && <p className="t-caption mt-1 text-muted">Orders: {f.orders.slice(0, 12).map((o: string) => `#${o}`).join(", ")}</p>}
      {f.review ? <p className="t-caption mt-1">Reviewed by {f.review.by}, {when(f.review.at)}: {f.review.outcome}</p> : can && (
        <div className="mt-2 flex flex-wrap gap-2"><input className={`${field} min-w-64 flex-1`} placeholder="What you checked and decided" value={t} onChange={(ev) => setT(ev.target.value)} aria-label="Review outcome" />
          <Button small disabled={t.trim().length < 5} onClick={async () => { const r = await opsAct({ action: "fraud_review", id: f.id, outcome: t }); setE(r.error ?? ""); if (!r.error) done(); }}>Record review</Button><Err e={e} /></div>
      )}
    </div>
  );
}
