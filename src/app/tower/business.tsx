"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Chip, field, inr } from "./kit";
import { Box, date, Err, iso, Stock, when } from "./ops";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Tiles, Toggle, textMatch, useUrlState, type Col } from "./grid";

/**
 * Pharmacy business (tower): each pharmacy's month at a glance, stock, offers, paid promotions, plans and bills, and
 * the sales and onboarding pipeline that ends with "Go live".
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Sub = "overview" | "stock" | "offers" | "promos" | "plans" | "leads";
const SUBS: [Sub, string][] = [["overview", "Overview"], ["leads", "Sales and onboarding"], ["offers", "Offers"], ["promos", "Promotions"], ["plans", "Plans and bills"], ["stock", "Stock"]];

export function useBiz(q: string | null) {
  const [d, setD] = useState<Any | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    if (!q) return;
    fetch(`/api/tower/biz?${q}`, { cache: "no-store" }).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error); setD(j); setErr(""); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q]);
  useEffect(() => { load(); }, [load]);
  return { d, err, reload: load };
}
export async function bizAct(body: Any) {
  const r = await fetch("/api/tower/biz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = (await r?.json().catch(() => ({}))) ?? {};
  return { error: r?.ok ? null : String(d.error ?? "Could not save"), data: d as Any };
}
const L = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => <label className={`flex flex-col gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}><span className="text-ink-2">{label}</span>{children}</label>;
const PhSelect = ({ list, value, set }: { list: Any[]; value: string; set: (v: string) => void }) => <select className={field} value={value} onChange={(e) => set(e.target.value)}><option value="">Choose a pharmacy…</option>{list.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.area}</option>)}</select>;

export function Business({ role }: { role: string }) {
  const [sub, setSub] = useUrlState<Sub>("sub", "overview");
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-1.5">{SUBS.map(([k, t]) => <button key={k} type="button" onClick={() => setSub(k)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${sub === k ? "bg-forest text-white" : "bg-surface text-ink-2 ring-1 ring-line"}`}>{t}</button>)}</nav>
      {sub === "overview" && <Overview />}
      {sub === "stock" && <Stock role={role} />}
      {sub === "offers" && <Offers role={role} />}
      {sub === "promos" && <Promos role={role} />}
      {sub === "plans" && <Plans role={role} />}
      {sub === "leads" && <Leads role={role} />}
    </div>
  );
}

// ------------------------------------------------------------------ overview
const pctTone = (n: number | null) => (n === null ? "plain" : n >= 90 ? "green" : n >= 75 ? "amber" : "red");
function Delta({ now, was, money }: { now: number; was?: number | null; money?: boolean }) {
  if (was === undefined || was === null || (!now && !was)) return null;
  const dlt = now - was;
  if (!dlt) return <span className="t-micro block text-muted">same as last month</span>;
  return <span className={`t-micro block ${dlt > 0 ? "text-green-700" : "text-red"}`}>{dlt > 0 ? "▲" : "▼"} {money ? inr(Math.abs(dlt)) : Math.abs(dlt)} vs last month</span>;
}
function Overview() {
  const [month, setMonth] = useUrlState("month", iso(Date.now()).slice(0, 7));
  const [compare, setCompare] = useUrlState("compare", true);
  const { d, err } = useBiz(`view=overview&month=${month}${compare ? "&compare=1" : ""}`);
  const [show, setShow] = useUrlState("show", "all");
  const [q, setQ] = useUrlState("q", "");
  const [plan, setPlan] = useUrlState("plan", "");
  const [area, setArea] = useUrlState("area", "");
  if (!d) return <Err e={err} />;
  const cards: Any[] = d.cards;
  const prev: Record<string, Any> | null = d.prev;
  const test = (c: Any, k: string) => (k === "papers" ? c.alerts.length > 0 : k === "low" ? c.acceptedPct !== null && c.acceptedPct < 75 : k === "promoted" ? d.promoted.includes(c.id) : k === "trial" ? c.subStatus === "trial" : k === "unpaid" ? !c.paid && c.payable > 0 : k === "none" ? !c.offers : true);
  const base = cards.filter((c) => (!plan || c.plan === plan) && (!area || c.area === area) && textMatch(q, c.name, c.area, c.plan));
  const rows = base.filter((c) => test(c, show));
  const sum = (k: string, list = rows) => list.reduce((s: number, c: Any) => s + (Number(c[k]) || 0), 0);
  const psum = (k: string) => (prev ? Object.values(prev).reduce((s: number, c: Any) => s + (Number(c[k]) || 0), 0) : null);
  const offers = sum("offers"), accepted = rows.reduce((s: number, c: Any) => s + (c.acceptedPct === null ? 0 : Math.round((c.acceptedPct * c.offers) / 100)), 0);
  const rated = rows.filter((c) => c.rating !== null);
  const cols: Col<Any>[] = [
    { key: "name", label: "Pharmacy", sort: (c) => c.name, render: (c) => <><b>{c.name}</b>{d.promoted.includes(c.id) && <span className="ml-1"><Chip tone="forest">Promoted</Chip></span>}<span className="t-micro block text-muted">{c.area}</span></> },
    { key: "plan", label: "Plan", sort: (c) => c.plan, render: (c) => <span>{c.plan}{c.subStatus === "trial" ? <span className="t-caption block text-muted">trial to {c.trialEnds}</span> : c.subStatus === "cancelled" ? <span className="t-caption block text-red">cancelled</span> : null}</span> },
    { key: "offers", label: "Offered", sort: (c) => c.offers, render: (c) => <>{c.offers}<Delta now={c.offers} was={prev?.[c.id]?.offers} /></> },
    { key: "acc", label: "Accepted", sort: (c) => c.acceptedPct, render: (c) => (c.acceptedPct === null ? "–" : <Chip tone={pctTone(c.acceptedPct)}>{c.acceptedPct}%</Chip>) },
    { key: "missed", label: "Missed", sort: (c) => c.missed, render: (c) => (c.missed ? <span className="font-semibold text-red">{c.missed}</span> : "0") },
    { key: "declined", label: "Declined", sort: (c) => c.declined, render: (c) => c.declined },
    { key: "answer", label: "Answers in", sort: (c) => c.answerSec, csv: (c) => c.answerSec, render: (c) => (c.answerSec === null ? "–" : c.answerSec < 60 ? `${c.answerSec} s` : `${Math.round(c.answerSec / 60)} min`) },
    { key: "delivered", label: "Delivered", sort: (c) => c.delivered, render: (c) => <>{c.delivered}<Delta now={c.delivered} was={prev?.[c.id]?.delivered} /></> },
    { key: "cancelled", label: "Cancelled", sort: (c) => c.cancelled, render: (c) => c.cancelled },
    { key: "shorts", label: "Short", sort: (c) => c.shorts, render: (c) => (c.shorts ? <span className="font-semibold text-gold-ink">{c.shorts}</span> : "0") },
    { key: "rating", label: "Rating", sort: (c) => c.rating, render: (c) => c.rating ?? "–" },
    { key: "value", label: "Items sold", sort: (c) => c.value, render: (c) => <>{inr(c.value)}<Delta now={c.value} was={prev?.[c.id]?.value} money /></> },
    { key: "commission", label: "Commission", sort: (c) => c.commission, render: (c) => `${inr(c.commission)} (${c.pct}%)` },
    { key: "promo", label: "Promotions", sort: (c) => c.promoSpend, render: (c) => (c.promoSpend ? `${inr(c.promoSpend)}${c.promoCredit ? ` (${inr(c.promoCredit)} free)` : ""}` : "–") },
    { key: "fee", label: "Plan fee", sort: (c) => c.planFee, render: (c) => (c.planFee ? inr(c.planFee) : "–") },
    { key: "payable", label: "Payout", sort: (c) => c.payable, render: (c) => <><b>{inr(c.payable)}</b><span className={`t-micro block ${c.paid ? "text-green-700" : "text-muted"}`}>{c.paid ? `Paid ${c.paid.ref ? `· ${c.paid.ref}` : ""}` : c.payable ? "Not paid yet" : ""}</span></> },
    { key: "papers", label: "Papers", sort: (c) => c.alerts.length, csv: (c) => c.alerts.map((a: Any) => a.text).join("; "), render: (c) => (c.alerts.length ? <Chip tone={c.alerts.some((a: Any) => a.level === "red") ? "red" : "amber"}>{c.alerts.length} to check</Chip> : <Chip tone="green">OK</Chip>) },
  ];
  const opts: [string, string][] = [["all", "All"], ["papers", "Papers to check"], ["low", "Accepting under 75%"], ["unpaid", "Payout not paid"], ["promoted", "Promoted now"], ["trial", "On trial"], ["none", "No orders offered"]];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="t-title mr-auto">Every pharmacy, {new Date(`${month}-01T12:00:00+05:30`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h3>
        <input type="month" className={`${field} h-8`} value={month} max={iso(Date.now()).slice(0, 7)} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
        <Toggle on={compare} set={setCompare}>Compare with the month before</Toggle>
      </div>
      <Tiles cols="lg:grid-cols-6" items={[
        ["Pharmacies", rows.length], ["Orders offered", offers], ["Accepted", offers ? `${Math.round((accepted / offers) * 100)}%` : "–", offers > 0 && accepted / offers < 0.75],
        ["Missed offers", sum("missed"), sum("missed") > 0], ["Delivered", <>{sum("delivered")}{compare && <Delta now={sum("delivered")} was={psum("delivered")} />}</>], ["Average rating", rated.length ? (rated.reduce((s: number, c: Any) => s + c.rating, 0) / rated.length).toFixed(1) : "–"],
        ["Items sold", <>{inr(sum("value"))}{compare && <Delta now={sum("value")} was={psum("value")} money />}</>], ["Commission", <>{inr(sum("commission"))}{compare && <Delta now={sum("commission")} was={psum("commission")} money />}</>], ["Promotion spend", inr(sum("promoSpend"))],
        ["Plan fees", inr(sum("planFee"))], ["To pay pharmacies", inr(sum("payable"))], ["Not paid yet", inr(rows.filter((c) => !c.paid).reduce((s: number, c: Any) => s + c.payable, 0)), rows.some((c) => !c.paid && c.payable > 0)],
      ]} />
      <Pills label="Show" value={show} set={setShow} options={opts.map(([k, t]) => [k, t, base.filter((c) => test(c, k)).length] as [string, string, number])} />
      <FilterBar active={show !== "all" || !!(q || plan || area)} clear={() => { setShow("all"); setQ(""); setPlan(""); setArea(""); }}>
        <Search value={q} set={setQ} placeholder="Pharmacy or area" />
        <Sel label="Plan" all="Any plan" value={plan} set={setPlan} options={countBy(cards, (c) => c.plan)} />
        <Sel label="Area" all="Any area" value={area} set={setArea} options={countBy(cards, (c) => c.area)} />
      </FilterBar>
      <DataTable rows={rows} cols={cols} rowKey={(c) => c.id} initialSort={["value", "desc"]} csvName={`pharmacies-${month}`} empty="No pharmacy matches these filters." />
      <p className="t-caption text-muted">{compare && month === iso(Date.now()).slice(0, 7) ? "This month is still running, so it is compared with the whole of last month. " : ""}Promotion spend beyond the plan&apos;s free credit and an unpaid plan fee are taken from the payout. Pay pharmacies and fix their papers in Operations → Pharmacy partners.</p>
    </div>
  );
}

// ------------------------------------------------------------------ offers
function Offers({ role }: { role: string }) {
  const [q, setQ] = useState("");
  const { d, err, reload } = useBiz(`view=offers&q=${encodeURIComponent(q)}`);
  const [f, setF] = useState<Any>({ ph: "", kind: "pct", pct: "5", productId: "", productName: "", off: "", from: iso(Date.now()), to: iso(Date.now() + 30 * 864e5), fundedBy: "pharmacy", note: "" });
  const [msg, setMsg] = useState("");
  const [status, setStatus] = useUrlState("status", "current");
  const [s, setS] = useUrlState("s", "");
  const [ph, setPh] = useUrlState("ph", "");
  const [kind, setKind] = useUrlState("kind", "");
  const [payer, setPayer] = useUrlState("payer", "");
  const can = role !== "support";
  if (!d) return <Err e={err} />;
  const stOf = (o: Any) => (o.live ? "running" : o.ended || o.to < d.today ? "ended" : "upcoming");
  const all: Any[] = d.items.map((o: Any) => ({ ...o, st: stOf(o), what: o.kind === "pct" ? `${o.pct}% off health products` : `₹${o.off} off ${o.product}`, endsIn: Math.round((Date.parse(`${o.to}T23:59:59+05:30`) - Date.now()) / 864e5) }));
  const base = all.filter((o) => (!ph || o.ph === ph) && (!kind || o.kind === kind) && (!payer || o.fundedBy === payer) && textMatch(s, o.pharmacy, o.what, o.by, o.note));
  const rows = base.filter((o) => status === "all" || (status === "current" ? o.st !== "ended" : o.st === status));
  const running = all.filter((o) => o.st === "running");
  const cols: Col<Any>[] = [
    { key: "ph", label: "Pharmacy", sort: (o) => o.pharmacy, render: (o) => <b>{o.pharmacy}</b> },
    { key: "what", label: "Offer", sort: (o) => o.what, render: (o) => <>{o.what}{o.note && <span className="t-micro block text-muted">{o.note}</span>}</> },
    { key: "from", label: "From", sort: (o) => o.from, render: (o) => o.from },
    { key: "to", label: "Until", sort: (o) => o.to, render: (o) => <>{o.to}{o.st === "running" && <span className={`t-micro block ${o.endsIn <= 3 ? "text-gold-ink" : "text-muted"}`}>{o.endsIn <= 0 ? "ends today" : `${o.endsIn} day${o.endsIn === 1 ? "" : "s"} left`}</span>}</> },
    { key: "payer", label: "Paid by", sort: (o) => o.fundedBy, render: (o) => (o.fundedBy === "medmate" ? <Chip tone="amber">MedMate</Chip> : "Pharmacy") },
    { key: "by", label: "Set by", sort: (o) => o.by, render: (o) => <>{o.by}<span className="t-micro block text-muted">{date(o.at)}</span></> },
    { key: "st", label: "Status", sort: (o) => o.st, render: (o) => (o.st === "running" ? <Chip tone="green">Running</Chip> : o.st === "ended" ? <Chip>Ended</Chip> : <Chip tone="amber">Starts {o.from}</Chip>) },
    { key: "act", label: "", render: (o) => (can && o.st !== "ended" ? <Button small tone="ghost" onClick={async () => { const r = await bizAct({ action: "offer_end", key: o.key }); setMsg(r.error ?? ""); reload(); }}>End now</Button> : null) },
  ];
  return (
    <div className="space-y-4">
      {can && <Box title="New offer" note="Offers are recorded here for each pharmacy, with who pays and when they run. They are not shown in the customer app yet. Prescription medicines never carry offers. An offer MedMate pays for needs a city manager.">
        <div className="grid gap-3 sm:grid-cols-4">
          <L label="Pharmacy"><PhSelect list={d.pharmacies} value={f.ph} set={(v) => setF({ ...f, ph: v })} /></L>
          <L label="Kind"><select className={field} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="pct">% off all health products</option><option value="item">₹ off one product</option></select></L>
          {f.kind === "pct" ? <L label="Percent off"><input className={field} inputMode="numeric" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value.replace(/\D/g, "").slice(0, 2) })} /></L> : <>
            <L label={f.productId ? `Product: ${f.productName}` : "Find the product"}><input className={field} placeholder="Type 2+ letters" value={q} onChange={(e) => setQ(e.target.value)} /></L>
            <L label="Rupees off one unit"><input className={field} inputMode="numeric" value={f.off} onChange={(e) => setF({ ...f, off: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></L>
          </>}
          <L label="From"><input type="date" className={field} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></L>
          <L label="Until"><input type="date" className={field} value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} /></L>
          <L label="Who pays for it"><select className={field} value={f.fundedBy} onChange={(e) => setF({ ...f, fundedBy: e.target.value })}><option value="pharmacy">The pharmacy</option><option value="medmate">MedMate</option></select></L>
          <L label="Note (optional)"><input className={field} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></L>
        </div>
        {f.kind === "item" && d.found.length > 0 && !f.productId && <div className="mt-2 flex flex-wrap gap-1.5">{d.found.map((p: Any) => <button key={p.id} type="button" className="rounded-lg bg-surface-2 px-2 py-1 text-sm hover:bg-gold-50" onClick={() => { setF({ ...f, productId: p.id, productName: p.name }); setQ(""); }}>{p.name} · {inr(p.price)}</button>)}</div>}
        <div className="mt-3 flex items-center gap-2"><Button disabled={!f.ph || (f.kind === "item" && (!f.productId || !f.off))} onClick={async () => { const r = await bizAct({ action: "offer_save", ...f, pct: Number(f.pct), off: Number(f.off) }); setMsg(r.error ?? "Offer saved"); if (!r.error) { setF({ ...f, productId: "", productName: "", off: "" }); reload(); } }}>Save offer</Button><Err e={msg.startsWith("Offer saved") ? "" : msg} />{msg.startsWith("Offer saved") && <span className="t-caption text-green-700">{msg}</span>}</div>
      </Box>}
      <Tiles cols="lg:grid-cols-6" items={[
        ["Running", running.length], ["Starting later", all.filter((o) => o.st === "upcoming").length], ["Ending in 3 days", running.filter((o) => o.endsIn <= 3).length, running.some((o) => o.endsIn <= 3)],
        ["Paid by MedMate (running)", running.filter((o) => o.fundedBy === "medmate").length], ["Pharmacies with an offer", new Set(running.map((o) => o.ph)).size], ["Pharmacies without one", d.pharmacies.length - new Set(running.map((o) => o.ph)).size],
      ]} />
      <div className="space-y-2">
        <Pills label="Status" value={status} set={setStatus} options={[["current", "Running and upcoming", base.filter((o) => o.st !== "ended").length], ["running", "Running", base.filter((o) => o.st === "running").length], ["upcoming", "Starting later", base.filter((o) => o.st === "upcoming").length], ["ended", "Ended", base.filter((o) => o.st === "ended").length], ["all", "All", base.length]]} />
        <FilterBar active={status !== "current" || !!(s || ph || kind || payer)} clear={() => { setStatus("current"); setS(""); setPh(""); setKind(""); setPayer(""); }}>
          <Search value={s} set={setS} placeholder="Pharmacy, product, who set it" />
          <Sel label="Pharmacy" all="Any pharmacy" value={ph} set={setPh} options={countBy(all, (o) => o.ph, (id) => all.find((o) => o.ph === id)?.pharmacy ?? id)} />
          <Sel label="Kind" all="Any kind" value={kind} set={setKind} options={countBy(all, (o) => o.kind, (k) => (k === "pct" ? "% off health products" : "₹ off one product"))} />
          <Sel label="Paid by" all="Anyone pays" value={payer} set={setPayer} options={countBy(all, (o) => o.fundedBy, (k) => (k === "medmate" ? "MedMate" : "Pharmacy"))} />
        </FilterBar>
      </div>
      <DataTable rows={rows} cols={cols} rowKey={(o) => o.key} initialSort={["to", "asc"]} csvName="offers" empty={all.length ? "No offer matches these filters." : "No offers yet."} />
    </div>
  );
}

// ------------------------------------------------------------------ promotions
function Promos({ role }: { role: string }) {
  const { d, err, reload } = useBiz("view=promos");
  const [f, setF] = useState<Any>({ ph: "", name: "Top of the list", cpo: "", dailyBudget: "", from: iso(Date.now()), to: iso(Date.now() + 30 * 864e5) });
  const [msg, setMsg] = useState("");
  const [status, setStatus] = useUrlState("status", "current");
  const [q, setQ] = useUrlState("q", "");
  const [ph, setPh] = useUrlState("ph", "");
  const can = role === "manager" || role === "lead";
  if (!d) return <Err e={err} />;
  const today = iso(Date.now());
  const stOf = (p: Any) => (p.status === "ended" || p.to < today ? "ended" : p.status === "paused" ? "paused" : p.showing ? "showing" : "resting");
  const all: Any[] = d.items.map((p: Any) => {
    const todayRow = (p.days ?? []).find((x: Any) => x.date === today);
    return { ...p, st: stOf(p), todaySpend: todayRow?.spend ?? 0, activeDays: (p.days ?? []).length, perOrder: p.orders ? Math.round(p.spend / p.orders) : null };
  });
  const base = all.filter((p) => (!ph || p.ph === ph) && textMatch(q, p.pharmacy, p.name, p.by));
  const rows = base.filter((p) => status === "all" || (status === "current" ? p.st !== "ended" : p.st === status));
  const cols: Col<Any>[] = [
    { key: "ph", label: "Pharmacy", sort: (p) => p.pharmacy, render: (p) => <b>{p.pharmacy}</b> },
    { key: "name", label: "Promotion", sort: (p) => p.name, render: (p) => <>{p.name}<span className="t-micro block text-muted">by {p.by}</span></> },
    { key: "from", label: "From", sort: (p) => p.from, render: (p) => p.from },
    { key: "to", label: "Until", sort: (p) => p.to, render: (p) => p.to },
    { key: "cpo", label: "Per order", sort: (p) => p.cpo, render: (p) => inr(p.cpo) },
    { key: "budget", label: "Daily budget", sort: (p) => p.dailyBudget, render: (p) => inr(p.dailyBudget) },
    { key: "today", label: "Used today", sort: (p) => p.todaySpend, render: (p) => <span className={p.todaySpend >= p.dailyBudget ? "font-semibold text-gold-ink" : ""}>{inr(p.todaySpend)}</span> },
    { key: "orders", label: "Orders", sort: (p) => p.orders, render: (p) => p.orders },
    { key: "days", label: "Days with orders", sort: (p) => p.activeDays, render: (p) => p.activeDays },
    { key: "spend", label: "Spent", sort: (p) => p.spend, render: (p) => <b>{inr(p.spend)}</b> },
    { key: "per", label: "Cost per order", sort: (p) => p.perOrder, render: (p) => (p.perOrder === null ? "–" : inr(p.perOrder)) },
    { key: "st", label: "Now", sort: (p) => p.st, render: (p) => (p.st === "ended" ? <Chip>Ended</Chip> : p.st === "paused" ? <Chip tone="amber">Paused</Chip> : p.st === "showing" ? <Chip tone="green">Showing</Chip> : <Chip tone="amber">Resting (budget used or not started)</Chip>) },
    { key: "act", label: "", render: (p) => (can && p.status !== "ended" ? <span className="flex gap-1">{p.status === "active" ? <Button small tone="ghost" onClick={async () => { await bizAct({ action: "promo_status", id: p.id, status: "paused" }); reload(); }}>Pause</Button> : <Button small tone="ghost" onClick={async () => { await bizAct({ action: "promo_status", id: p.id, status: "active" }); reload(); }}>Resume</Button>}<Button small tone="ghost" onClick={async () => { await bizAct({ action: "promo_status", id: p.id, status: "ended" }); reload(); }}>End</Button></span> : null) },
  ];
  const spent = all.reduce((s, p) => s + p.spend, 0), ords = all.reduce((s, p) => s + p.orders, 0);
  return (
    <div className="space-y-4">
      <Box title="How a pharmacy gets more orders" note="">
        <ul className="t-caption list-disc space-y-1 pl-5 text-ink-2">
          <li>A promotion is the pharmacy&apos;s paid booking with MedMate: a charge per delivered order and a daily budget, recorded here.</li>
          <li>The pharmacy pays per delivered order it handled while promoted, up to its daily budget. When the day&apos;s budget is used, the promotion rests until tomorrow. Spend is taken from its monthly payout; the Pro plan includes free promotion credit.</li>
          <li>Promotions are not shown in the customer app yet, so they do not yet change which pharmacy customers see first. The boost limit of {inr(d.maxBoost)} (Settings) is kept ready for when they are.</li>
          <li>Medicines are never advertised: the pharmacy is promoted, not a prescription product.</li>
          <li>Other ways to more orders: better offers (Offers), fewer missed and short orders (Overview), a faster hand-over (Operations → Delivery times).</li>
        </ul>
      </Box>
      {can && <Box title="New promotion">
        <div className="grid gap-3 sm:grid-cols-3">
          <L label="Pharmacy"><PhSelect list={d.pharmacies} value={f.ph} set={(v) => setF({ ...f, ph: v })} /></L>
          <L label="Name"><input className={field} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></L>
          <L label={`Cost per delivered order (from ₹${d.minCpo})`}><input className={field} inputMode="numeric" value={f.cpo} onChange={(e) => setF({ ...f, cpo: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></L>
          <L label="Daily budget (₹)"><input className={field} inputMode="numeric" value={f.dailyBudget} onChange={(e) => setF({ ...f, dailyBudget: e.target.value.replace(/\D/g, "").slice(0, 5) })} /></L>
          <L label="From"><input type="date" className={field} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></L>
          <L label="Until"><input type="date" className={field} value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} /></L>
        </div>
        <div className="mt-3 flex items-center gap-2"><Button disabled={!f.ph || !f.cpo || !f.dailyBudget} onClick={async () => { const r = await bizAct({ action: "promo_save", ...f, cpo: Number(f.cpo), dailyBudget: Number(f.dailyBudget) }); setMsg(r.error ?? ""); if (!r.error) reload(); }}>Start promotion</Button><Err e={msg} /></div>
      </Box>}
      <Tiles cols="lg:grid-cols-6" items={[
        ["Showing now", all.filter((p) => p.st === "showing").length], ["Resting", all.filter((p) => p.st === "resting").length], ["Paused", all.filter((p) => p.st === "paused").length],
        ["Spent (all promotions)", inr(spent)], ["Orders while promoted", ords], ["Average cost per order", ords ? inr(Math.round(spent / ords)) : "–"],
      ]} />
      <div className="space-y-2">
        <Pills label="Status" value={status} set={setStatus} options={[["current", "Not ended", base.filter((p) => p.st !== "ended").length], ["showing", "Showing", base.filter((p) => p.st === "showing").length], ["resting", "Resting", base.filter((p) => p.st === "resting").length], ["paused", "Paused", base.filter((p) => p.st === "paused").length], ["ended", "Ended", base.filter((p) => p.st === "ended").length], ["all", "All", base.length]]} />
        <FilterBar active={status !== "current" || !!(q || ph)} clear={() => { setStatus("current"); setQ(""); setPh(""); }}>
          <Search value={q} set={setQ} placeholder="Pharmacy, promotion, who set it" />
          <Sel label="Pharmacy" all="Any pharmacy" value={ph} set={setPh} options={countBy(all, (p) => p.ph, (id) => all.find((p) => p.ph === id)?.pharmacy ?? id)} />
        </FilterBar>
      </div>
      <DataTable rows={rows} cols={cols} rowKey={(p) => p.id} initialSort={["spend", "desc"]} csvName="promotions" empty={all.length ? "No promotion matches these filters." : "No promotions yet."} />
    </div>
  );
}

// ------------------------------------------------------------------ plans and bills
function Plans({ role }: { role: string }) {
  const { d, err, reload } = useBiz("view=plans");
  const [msg, setMsg] = useState("");
  const [ref, setRef] = useState<Record<string, string>>({});
  const [q, setQ] = useUrlState("q", "");
  const [plan, setPlan] = useUrlState("plan", "");
  const [sst, setSst] = useUrlState("sst", "all");
  const [bst, setBst] = useUrlState("bst", "open");
  const [bm, setBm] = useUrlState("bm", "");
  const [bq, setBq] = useUrlState("bq", "");
  const mgr = role === "manager";
  if (!d) return <Err e={err} />;
  const today = iso(Date.now());
  const soon = iso(Date.now() + 7 * 864e5);
  const planName = (id: string) => d.plans.find((p: Any) => p.id === id)?.name ?? id;
  const subs: Any[] = d.subs.map((s: Any) => ({ ...s, planName: planName(s.plan), ending: s.status === "trial" && s.trialEnds && s.trialEnds <= soon, last: s.history.length ? s.history[s.history.length - 1] : null }));
  const sBase = subs.filter((s) => (!plan || s.plan === plan) && textMatch(q, s.name, s.area, s.planName));
  const sRows = sBase.filter((s) => sst === "all" || (sst === "ending" ? s.ending : s.status === sst));
  const overdueOf = (b: Any) => b.status === "due" && (b.month < d.month || Number(today.slice(8, 10)) > 10);
  const bills: Any[] = d.bills.map((b: Any) => ({ ...b, overdue: overdueOf(b) }));
  const bBase = bills.filter((b) => (!bm || b.month === bm) && textMatch(bq, b.pharmacy, b.plan, b.ref));
  const bRows = bBase.filter((b) => bst === "all" || (bst === "open" ? b.status === "due" : bst === "overdue" ? b.overdue : b.status === bst));
  const due = bills.filter((b) => b.status === "due");
  const scols: Col<Any>[] = [
    { key: "name", label: "Pharmacy", sort: (s) => s.name, render: (s) => <><b>{s.name}</b><span className="t-micro block text-muted">{s.area}</span></> },
    { key: "plan", label: "Plan", sort: (s) => s.planName, render: (s) => s.planName },
    { key: "st", label: "Status", sort: (s) => s.status, render: (s) => (s.status === "trial" ? <Chip tone={s.ending ? "red" : "amber"}>Trial to {s.trialEnds}</Chip> : s.status === "cancelled" ? <Chip tone="red">Cancelled</Chip> : <Chip tone="green">Active</Chip>) },
    { key: "since", label: "Since", sort: (s) => s.since || null, render: (s) => (s.since ? date(s.since) : "–") },
    { key: "last", label: "Last change", sort: (s) => s.last?.at ?? null, csv: (s) => (s.last ? `${s.last.text} (${s.last.by})` : ""), render: (s) => (s.last ? <span className="t-caption">{s.last.text} · {s.last.by}<span className="block text-muted">{date(s.last.at)}</span></span> : "–") },
    { key: "act", label: mgr ? "Change" : "", render: (s) => (mgr ? <span className="flex gap-1"><select className={`${field} h-8`} value="" onChange={async (e) => { const r = await bizAct({ action: "plan_set", ph: s.ph, plan: e.target.value }); setMsg(r.error ?? ""); reload(); }} aria-label="Change plan"><option value="">Move to…</option>{d.plans.filter((p: Any) => p.id !== s.plan || s.status === "cancelled").map((p: Any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{s.status !== "cancelled" && <Button small tone="ghost" onClick={async () => { const r = await bizAct({ action: "plan_cancel", ph: s.ph }); setMsg(r.error ?? ""); reload(); }}>Cancel</Button>}</span> : null) },
  ];
  const bcols: Col<Any>[] = [
    { key: "month", label: "Month", sort: (b) => b.month, render: (b) => b.month },
    { key: "ph", label: "Pharmacy", sort: (b) => b.pharmacy, render: (b) => <b>{b.pharmacy}</b> },
    { key: "plan", label: "Plan", sort: (b) => b.plan, render: (b) => b.plan },
    { key: "amount", label: "Amount", sort: (b) => b.amount, render: (b) => inr(b.amount) },
    { key: "st", label: "Status", sort: (b) => (b.overdue ? "0" : b.status), csv: (b) => (b.overdue ? "overdue" : b.status), render: (b) => (b.status === "due" ? <Chip tone={b.overdue ? "red" : "amber"}>{b.overdue ? "Overdue" : "Due"}</Chip> : <Chip tone="green">{b.status === "paid" ? `Paid · ${b.ref}` : b.status === "deducted" ? "From payout" : `Waived: ${b.ref}`}</Chip>) },
    { key: "by", label: "Marked by", sort: (b) => b.by ?? "", render: (b) => <span className="t-caption">{b.by ?? ""}</span> },
    { key: "act", label: "", render: (b) => (mgr && b.status === "due" ? <span className="flex flex-wrap gap-1"><input className={`${field} h-8 w-32`} placeholder="UTR or reason" value={ref[b.key] ?? ""} onChange={(e) => setRef({ ...ref, [b.key]: e.target.value.slice(0, 60) })} aria-label="Reference" /><Button small onClick={async () => { const r = await bizAct({ action: "bill_mark", key: b.key, status: "paid", ref: ref[b.key] }); setMsg(r.error ?? ""); reload(); }}>Paid</Button><Button small tone="secondary" onClick={async () => { const r = await bizAct({ action: "bill_mark", key: b.key, status: "deducted" }); setMsg(r.error ?? ""); reload(); }}>From payout</Button><Button small tone="ghost" onClick={async () => { const r = await bizAct({ action: "bill_mark", key: b.key, status: "waived", ref: ref[b.key] }); setMsg(r.error ?? ""); reload(); }}>Waive</Button></span> : null) },
  ];
  return (
    <div className="space-y-4">
      <Box title="Plans" note="Prices are placeholders until MedMate sets real ones: a city manager changes them in Settings → Pharmacy business. New pharmacies start with a free trial; bills are made on the first of each month and the pharmacy gets a message.">
        <div className="grid gap-3 sm:grid-cols-3">{d.plans.map((p: Any) => <button type="button" key={p.id} onClick={() => setPlan(plan === p.id ? "" : p.id)} className={`rounded-xl border p-3 text-left ${plan === p.id ? "border-forest ring-1 ring-forest" : "border-line"}`}><p className="t-title">{p.name}</p><p className="text-lg font-bold">{p.fee ? `${inr(p.fee)} / month` : "Free"}</p><p className="t-caption text-ink-2">{p.commissionPct}% commission{p.promoCredit ? ` · ${inr(p.promoCredit)} promotion credit` : ""}</p><p className="t-caption mt-1 text-muted">{p.perks}</p><p className="t-caption mt-1 font-semibold">{subs.filter((s) => s.plan === p.id && s.status !== "cancelled").length} pharmacies · click to filter</p></button>)}</div>
      </Box>
      <Tiles cols="lg:grid-cols-6" items={[
        ["Pharmacies on a plan", subs.filter((s) => s.status !== "cancelled").length], ["On trial", subs.filter((s) => s.status === "trial").length], ["Trial ending in 7 days", subs.filter((s) => s.ending).length, subs.some((s) => s.ending)],
        ["Cancelled", subs.filter((s) => s.status === "cancelled").length], ["Bills due", `${due.length} · ${inr(due.reduce((t, b) => t + b.amount, 0))}`], ["Overdue", inr(bills.filter((b) => b.overdue).reduce((t, b) => t + b.amount, 0)), bills.some((b) => b.overdue)],
      ]} />
      <Err e={msg} />
      <Box title="Each pharmacy's plan">
        <div className="mb-2 space-y-2">
          <Pills label="Status" value={sst} set={setSst} options={[["all", "All", sBase.length], ["active", "Active", sBase.filter((s) => s.status === "active").length], ["trial", "Trial", sBase.filter((s) => s.status === "trial").length], ["ending", "Trial ending soon", sBase.filter((s) => s.ending).length], ["cancelled", "Cancelled", sBase.filter((s) => s.status === "cancelled").length]]} />
          <FilterBar active={sst !== "all" || !!(q || plan)} clear={() => { setSst("all"); setQ(""); setPlan(""); }}>
            <Search value={q} set={setQ} placeholder="Pharmacy or area" />
            <Sel label="Plan" all="Any plan" value={plan} set={setPlan} options={countBy(subs, (s) => s.plan, planName)} />
          </FilterBar>
        </div>
        <DataTable rows={sRows} cols={scols} rowKey={(s) => s.ph} initialSort={["name", "asc"]} csvName="pharmacy-plans" empty="No pharmacy matches these filters." />
      </Box>
      <Box title="Plan bills" note="Due bills are taken from that month's payout unless the pharmacy pays first. Overdue after the 10th.">
        <div className="mb-2 space-y-2">
          <Pills label="Status" value={bst} set={setBst} options={[["open", "Due", bBase.filter((b) => b.status === "due").length], ["overdue", "Overdue", bBase.filter((b) => b.overdue).length], ["paid", "Paid", bBase.filter((b) => b.status === "paid").length], ["deducted", "From payout", bBase.filter((b) => b.status === "deducted").length], ["waived", "Waived", bBase.filter((b) => b.status === "waived").length], ["all", "All", bBase.length]]} />
          <FilterBar active={bst !== "open" || !!(bm || bq)} clear={() => { setBst("open"); setBm(""); setBq(""); }}>
            <Search value={bq} set={setBq} placeholder="Pharmacy, plan or reference" />
            <Sel label="Month" all="Any month" value={bm} set={setBm} options={countBy(bills, (b) => b.month).sort((a, b) => b[0].localeCompare(a[0]))} />
          </FilterBar>
        </div>
        <DataTable rows={bRows} cols={bcols} rowKey={(b) => b.key} initialSort={["month", "desc"]} csvName="plan-bills" empty={bills.length ? "No bill matches these filters." : "No bills yet (every pharmacy is on a free plan or trial)."} />
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ sales and onboarding
function Leads({ role }: { role: string }) {
  const { d, err, reload } = useBiz("view=leads");
  const [stage, setStage] = useUrlState("stage", "open");
  const [open, setOpen] = useState<string | null>(null);
  const [add, setAdd] = useState<Any | null>(null);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useUrlState("q", "");
  const [owner, setOwner] = useUrlState("owner", "");
  const [source, setSource] = useUrlState("source", "");
  const [area, setArea] = useUrlState("area", "");
  const [noOwner, setNoOwner] = useUrlState("noOwner", false);
  const [docsMissing, setDocsMissing] = useUrlState("docsMissing", false);
  const [quiet, setQuiet] = useUrlState("quiet", false);
  const can = role !== "support";
  if (!d) return <Err e={err} />;
  const today = iso(Date.now());
  const isOpen = (l: Any) => l.stage !== "live" && l.stage !== "lost";
  const all: Any[] = d.items.map((l: Any) => {
    const lastTouch = Math.max(l.at, ...(l.notes ?? []).map((n: Any) => n.at), ...(l.history ?? []).map((h: Any) => h.at));
    return { ...l, lastTouch, idleDays: Math.floor((Date.now() - lastTouch) / 864e5), ageDays: Math.floor((Date.now() - l.at) / 864e5), stageIdx: d.stages.findIndex((s: Any) => s.k === l.stage) };
  });
  const base = all.filter((l) => (!owner || (l.owner ?? "Not taken") === owner) && (!source || l.source === source) && (!area || l.area === area) && (!noOwner || !l.owner) && (!docsMissing || (isOpen(l) && l.missing.length > 0)) && (!quiet || (isOpen(l) && l.idleDays >= 7))
    && textMatch(q, l.shop, l.area, l.owner, l.ownerName, l.address, l.phoneMasked, ...(l.notes ?? []).map((n: Any) => n.text)));
  const inStage = (l: Any, k: string) => (k === "open" ? isOpen(l) : k === "due" ? isOpen(l) && l.nextAt && l.nextAt <= today : k === "all" ? true : l.stage === k);
  const items = base.filter((l) => inStage(l, stage));
  const cur = d.items.find((l: Any) => l.id === open);
  const SRC: Record<string, string> = { website: "Website", sales: "Sales", referral: "Referral" };
  const monthStart = today.slice(0, 7);
  const cols: Col<Any>[] = [
    { key: "shop", label: "Pharmacy", sort: (l) => l.shop, render: (l) => <><b>{l.shop}</b><span className="t-micro block text-muted">{l.ownerName || l.phoneMasked}</span></> },
    { key: "area", label: "Area", sort: (l) => l.area, render: (l) => l.area || "–" },
    { key: "source", label: "Came from", sort: (l) => l.source, csv: (l) => SRC[l.source], render: (l) => <>{SRC[l.source]}<span className="t-micro block text-muted">{date(l.at)}{l.ageDays ? ` · ${l.ageDays} d ago` : ""}</span></> },
    { key: "stage", label: "Stage", sort: (l) => l.stageIdx, csv: (l) => d.stages[l.stageIdx]?.name, render: (l) => <><Chip tone={l.stage === "live" ? "green" : l.stage === "lost" ? "red" : "plain"}>{d.stages[l.stageIdx]?.name}</Chip>{l.stage === "lost" && l.lostReason && <span className="t-micro block text-muted">{l.lostReason}</span>}</> },
    { key: "owner", label: "Owner", sort: (l) => l.owner ?? "", render: (l) => l.owner ?? <span className="text-red">Not taken</span> },
    { key: "next", label: "Next follow-up", sort: (l) => l.nextAt ?? null, render: (l) => (l.nextAt ? <span className={l.nextAt <= today && isOpen(l) ? "font-semibold text-red" : ""}>{l.nextAt}</span> : "–") },
    { key: "touch", label: "Last activity", sort: (l) => l.lastTouch, render: (l) => <span className={`t-caption ${isOpen(l) && l.idleDays >= 7 ? "font-semibold text-gold-ink" : ""}`}>{date(l.lastTouch)}{l.idleDays ? ` · ${l.idleDays} d ago` : ""}</span> },
    { key: "checks", label: "Checks", sort: (l) => (l.stage === "live" ? 99 : 7 - l.missing.length), csv: (l) => (l.stage === "live" ? "done" : `${7 - l.missing.length}/7`), render: (l) => (l.stage === "live" ? "–" : <span className={l.missing.length ? "text-gold-ink" : "text-green-700"}>{7 - l.missing.length} of 7</span>) },
    { key: "plan", label: "Plan", sort: (l) => l.plan ?? "", render: (l) => d.plans.find((p: Any) => p.id === l.plan)?.name ?? "–" },
    { key: "o", label: "", render: (l) => <Button small tone="ghost" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? "Close" : "Open"}</Button> },
  ];
  return (
    <div className="space-y-4">
      <Box title="Pipeline" right={can ? <Button small onClick={() => setAdd(add ? null : { shop: "", phone: "", area: "", source: "sales" })}>{add ? "Close" : "Add a lead"}</Button> : null}
        note="Every pharmacy from first call to live. Sign-ups from the 'Partner with us' page arrive here by themselves and get a message that we'll call. A lead can't pass 'Documents checked' until the licence, GSTIN, pharmacist and bank account check out; a city manager makes it live, which records it as a partner pharmacy in the tower and starts its free-trial plan. Its dashboard login and its place in the customer app are set up separately.">
        <Tiles cols="lg:grid-cols-6" items={[
          ["Open leads", all.filter(isOpen).length], ["Follow-up due", d.summary.due, d.summary.due > 0], ["New, waiting over a day", d.summary.untouched, d.summary.untouched > 0],
          ["Quiet 7+ days", all.filter((l) => isOpen(l) && l.idleDays >= 7).length, all.some((l) => isOpen(l) && l.idleDays >= 7)], ["Live this month", all.filter((l) => l.stage === "live" && (l.history ?? []).some((h: Any) => h.text.startsWith("Live") && iso(h.at).startsWith(monthStart))).length], ["Won of closed", d.summary.conversion === null ? "–" : `${d.summary.conversion}%`],
        ]} />
        <p className="t-caption my-2 text-ink-2">{d.summary.people.map((p: Any) => `${p.owner}: ${p.open} open, ${p.live} live`).join(" · ")}</p>
        <div className="space-y-2">
          <Pills label="Stage" value={stage} set={setStage} options={[["open", "All open", base.filter(isOpen).length], ["due", "Follow-up due", base.filter((l) => inStage(l, "due")).length], ...d.stages.map((s: Any) => [s.k, s.name, base.filter((l) => l.stage === s.k).length] as [string, string, number]), ["all", "Everything", base.length]]} />
          <FilterBar active={stage !== "open" || !!(q || owner || source || area) || noOwner || docsMissing || quiet} clear={() => { setStage("open"); setQ(""); setOwner(""); setSource(""); setArea(""); setNoOwner(false); setDocsMissing(false); setQuiet(false); }}>
            <Search value={q} set={setQ} placeholder="Pharmacy, owner, area, notes" />
            <Sel label="Owner" all="Anyone" value={owner} set={setOwner} options={countBy(all, (l) => l.owner ?? "Not taken")} />
            <Sel label="Came from" all="Any source" value={source} set={setSource} options={countBy(all, (l) => l.source, (k) => SRC[k] ?? k)} />
            <Sel label="Area" all="Any area" value={area} set={setArea} options={countBy(all.filter((l) => l.area), (l) => l.area)} />
            <Toggle on={noOwner} set={setNoOwner}>Not taken</Toggle>
            <Toggle on={docsMissing} set={setDocsMissing}>Documents missing</Toggle>
            <Toggle on={quiet} set={setQuiet}>Quiet 7+ days</Toggle>
          </FilterBar>
        </div>
        {add && <div className="my-3 grid gap-3 rounded-xl bg-surface-2 p-3 sm:grid-cols-4">
          <L label="Pharmacy name"><input className={field} value={add.shop} onChange={(e) => setAdd({ ...add, shop: e.target.value })} /></L>
          <L label="Mobile"><input className={field} inputMode="numeric" value={add.phone} onChange={(e) => setAdd({ ...add, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></L>
          <L label="Area"><input className={field} value={add.area} onChange={(e) => setAdd({ ...add, area: e.target.value })} /></L>
          <L label="Source"><select className={field} value={add.source} onChange={(e) => setAdd({ ...add, source: e.target.value })}><option value="sales">Our sales visit or call</option><option value="referral">Referral</option></select></L>
          <div className="sm:col-span-4"><Button onClick={async () => { const r = await bizAct({ action: "lead_add", ...add }); setMsg(r.error ?? ""); if (!r.error) { setAdd(null); setOpen(r.data.id); reload(); } }}>Add lead</Button></div>
        </div>}
        <Err e={msg} />
        <div className="mt-2"><DataTable rows={items} cols={cols} rowKey={(l) => l.id} initialSort={["next", "asc"]} csvName="pharmacy-leads" rowClass={(l) => (open === l.id ? "bg-gold-50" : "")} empty={all.length ? "No lead matches these filters." : "No leads yet."} /></div>
      </Box>
      {cur && <LeadCard key={cur.id + cur.history.length} l={cur} d={d} role={role} done={reload} />}
    </div>
  );
}
function LeadCard({ l, d, role, done }: { l: Any; d: Any; role: string; done: () => void }) {
  const [f, setF] = useState<Any>({ ownerName: l.ownerName ?? "", address: l.address ?? "", hours: l.hours ?? "", lat: l.lat ?? "", lng: l.lng ?? "", plan: l.plan ?? "starter", disc: l.disc ?? 10, fee: l.fee ?? 25, nextAt: l.nextAt ?? "", docs: { ...l.docs } });
  const [note, setNote] = useState("");
  const [lost, setLost] = useState("");
  const [e, setE] = useState("");
  const [live, setLive] = useState("");
  const can = role !== "support" && l.stage !== "live";
  const save = async (extra: Any = {}) => { const r = await bizAct({ action: "lead_update", id: l.id, ...f, lat: f.lat === "" ? undefined : Number(f.lat), lng: f.lng === "" ? undefined : Number(f.lng), disc: Number(f.disc), fee: Number(f.fee), ...extra }); setE(r.error ?? ""); if (!r.error) done(); return !r.error; };
  const D = (k: string, label: string, type = "text") => <L label={label}><input disabled={!can} type={type} className={field} value={f.docs[k] ?? ""} onChange={(ev) => setF({ ...f, docs: { ...f.docs, [k]: ev.target.value } })} /></L>;
  const T = (k: string, label: string, type = "text") => <L label={label}><input disabled={!can} type={type} className={field} value={f[k] ?? ""} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} /></L>;
  const idx = d.stages.findIndex((s: Any) => s.k === l.stage);
  const nextStage = d.stages[idx + 1]?.k;
  return (
    <Box title={`${l.shop}`} note={`${l.phoneFull ? `+91 ${l.phoneFull}` : l.phoneMasked} · ${l.area || "area not set"} · ${d.stages[idx]?.name}${l.liveId ? ` · pharmacy id ${l.liveId}` : ""}`}
      right={l.phoneFull ? <a className="t-caption font-semibold text-green-700" href={`tel:+91${l.phoneFull}`}>Call</a> : null}>
      {live && <div className="mb-3 rounded-xl border-2 border-gold bg-gold-50 p-3 text-sm" role="status"><b>{l.shop} is live</b> as partner pharmacy {live}, on a free trial.</div>}
      {can && <div className="mb-3 flex flex-wrap items-center gap-2">
        {!l.owner && <Button small tone="secondary" onClick={() => save({ claim: true })}>Take this lead</Button>}
        {nextStage && nextStage !== "live" && nextStage !== "lost" && <Button small onClick={() => save({ stage: nextStage })}>Move to: {d.stages[idx + 1].name}</Button>}
        {(l.stage === "training" || l.stage === "agreement") && role === "manager" && <Button small onClick={async () => { if (!(await save())) return; const r = await bizAct({ action: "go_live", id: l.id }); setE(r.error ?? ""); if (!r.error) { setLive(r.data?.phId ?? ""); done(); } }}>Go live</Button>}
        <span className="flex items-center gap-1"><input className={`${field} h-8 w-48`} placeholder="Why they aren't joining" value={lost} onChange={(ev) => setLost(ev.target.value)} aria-label="Reason not joining" /><Button small tone="ghost" disabled={lost.trim().length < 5} onClick={() => save({ stage: "lost", lostReason: lost })}>Not joining</Button></span>
      </div>}
      {l.missing.length > 0 && l.stage !== "live" && <p className="t-caption mb-3 text-gold-ink">Still needed before "Documents checked": {l.missing.join(", ")}.</p>}
      <div className="grid gap-3 sm:grid-cols-4">
        {T("ownerName", "Owner's name")}{T("nextAt", "Next follow-up", "date")}
        <L label="Plan"><select disabled={!can} className={field} value={f.plan} onChange={(ev) => setF({ ...f, plan: ev.target.value })}>{d.plans.map((p: Any) => <option key={p.id} value={p.id}>{p.name} ({p.fee ? `${inr(p.fee)}/month` : "free"}, {p.commissionPct}%)</option>)}</select></L>
        {T("hours", "Opening hours")}
        <L label="Shop address" wide><input disabled={!can} className={field} value={f.address} onChange={(ev) => setF({ ...f, address: ev.target.value })} /></L>
        {T("lat", "Latitude (map)")}{T("lng", "Longitude (map)")}
        {T("disc", "Store discount off MRP (%)")}{T("fee", "Delivery fee (₹)")}
        {D("licenceNo", "Drug licence no. (20B/21B)")}{D("licenceExpires", "Licence valid until", "date")}{D("gst", "GSTIN")}{D("agreementDate", "Agreement signed", "date")}
        {D("pharmacist", "Registered pharmacist")}{D("pharmacistReg", "Pharmacist registration no.")}{D("pharmacistRegExpires", "Registration valid until", "date")}{D("bankLast4", "Payout account, last 4 digits")}
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" disabled={!can} checked={!!f.docs.bankVerified} onChange={(ev) => setF({ ...f, docs: { ...f.docs, bankVerified: ev.target.checked } })} /> Payout account checked (penny drop or cancelled cheque)</label>
      </div>
      <Err e={e} />
      {can && <div className="mt-3"><Button tone="secondary" onClick={() => save()}>Save details</Button></div>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div><h4 className="t-caption mb-1 font-bold">Notes</h4>
          {can && <div className="mb-2 flex gap-2"><input className={`${field} flex-1`} placeholder="Call notes, what they asked" value={note} onChange={(ev) => setNote(ev.target.value)} aria-label="Note" /><Button small tone="secondary" disabled={note.trim().length < 2} onClick={async () => { if (await save({ note })) setNote(""); }}>Add</Button></div>}
          <ul className="space-y-1">{[...l.notes].reverse().map((n: Any, i: number) => <li key={i} className="text-sm"><span className="t-caption text-muted">{n.by}, {when(n.at)}:</span> {n.text}</li>)}</ul></div>
        <div><h4 className="t-caption mb-1 font-bold">History</h4><ul className="space-y-0.5">{[...l.history].reverse().map((h: Any, i: number) => <li key={i} className="t-caption"><span className="text-muted">{when(h.at)} · {h.by}:</span> {h.text}</li>)}</ul></div>
      </div>
    </Box>
  );
}
