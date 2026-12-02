"use client";

import { useEffect, useState } from "react";
import type { buildReport } from "@/server/tower/reports";
import { Button, field, inr, RULE_NAME as RULE } from "./kit";
import { DataTable, Pills, Search, Toggle, textMatch, type Col } from "./grid";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;

/**
 * Reports (spec item 13): the shift report (today) and the weekly ops review (last 7 days), with every number limited
 * to the zones the person works, plus a CSV of the orders for Excel or Google Sheets.
 */
type R = Omit<Awaited<ReturnType<typeof buildReport>>, "perOrder"> & { orders: number };
const iso = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const ACTION: Record<string, string> = { advance: "Moved an order on", flag: "Flagged a problem", note: "Internal note", credit: "Goodwill credit", cancel_order: "Cancelled an order", cancel_parcel: "Cancelled a parcel", approve_return: "Approved a return", unlock_otp: "Unlocked a delivery code", cold_decision: "Cold-chain decision", clear_sos: "Closed an SOS", cash_deposit: "Recorded a cash deposit", return_decision: "Decided a return", approval_asked: "Asked for approval", approval_given: "Approved", approval_declined: "Declined a request", close_store: "Opened/closed a pharmacy", handover: "Wrote a handover", handover_ack: "Read a handover", settings: "Changed settings", export: "Downloaded a report", call: "Masked call", printed: "Printed the fallback sheet", sign_in: "Signed in with Google", dispatch_open: "Opened a trip to all riders", eta_apply: "Changed promised times", rain_mode: "Rain mode", stock: "Changed pharmacy stock", case_open: "Opened a case", case_resolve: "Resolved a case", refund_paid: "Recorded a refund payment", partner_record: "Updated a pharmacy record", pharmacy_payout: "Paid a pharmacy", rider_record: "Updated a rider record", rider_status: "Suspended/reinstated a rider", fraud_review: "Reviewed a fraud flag", auto_dispatch: "Offered a trip to a rider", offer: "Pharmacy offer", promotion: "Pharmacy promotion", plan: "Pharmacy plan", plan_bill: "Plan bill", lead: "Sales lead", go_live: "Pharmacy went live", place: "Hospital, nursing home or clinic", rider_pay: "Paid a rider", concern_answer: "Answered a rider concern", reveal_phone: "Saw a phone number", chat_close: "Closed a support chat", rx_verified: "Checked a prescription", rider_concern: "Rider raised a concern", concern_resolved: "Closed a rider concern", breach_logged: "Logged a data breach", breach_updated: "Updated a data breach", demo_data: "Demo data", duty: "Rider went on or off duty", offer_missed: "Pharmacy missed an offer", privacy_closed: "Closed a privacy request", reveal: "Saw a phone number", sos: "Rider SOS", store_paused: "Pharmacy paused itself", store_rx_view: "Pharmacy viewed a prescription", store_stock: "Pharmacy changed stock" };

type Range = "today" | "yesterday" | "7" | "30" | "month" | "lastmonth" | "custom";
type Dim = "pharmacy" | "area" | "rider" | "hour" | "speed" | "pay" | "zone";
const DIMS: [Dim, string][] = [["pharmacy", "Pharmacy"], ["area", "Drop area"], ["rider", "Rider"], ["hour", "Hour of day"], ["speed", "Speed"], ["pay", "Payment"], ["zone", "Zone"]];
type Tot = R["totals"];
/** [label, key, how to show, which way is better, hint] */
const TILES: [string, keyof Tot, "n" | "pct" | "min" | "inr" | "star", "up" | "down" | null, string?][] = [
  ["Orders", "orders", "n", "up"], ["Delivered", "delivered", "n", "up"], ["Sales (delivered)", "sales", "inr", "up"], ["Average order", "avgOrder", "inr", "up"],
  ["On time", "onTimePct", "pct", "up"], ["Needed a person", "needsPersonPct", "pct", "down", "Share of orders with an urgent or soon problem"],
  ["First staff action", "medianFirstActionMin", "min", "down", "Median time from a problem appearing to the first staff action"],
  ["Cancelled by MedMate", "cancelledByMedmate", "n", "down"], ["Cancelled by customer", "cancelledByCustomer", "n", "down"],
  ["Pharmacy accepted first offer", "firstOfferAcceptPct", "pct", "up"], ["Avg minutes to confirm", "avgConfirmMin", "min", "down"], ["Avg minutes packing to pickup", "avgPickupMin", "min", "down"],
  ["Avg minutes on the road", "avgRideMin", "min", "down"], ["Customer rating", "rating", "star", "up"], ["Returns", "returns", "n", "down"], ["Cold-chain breaches", "coldBreaches", "n", "down"],
  ["Credits given", "credits", "inr", "down"], ["Refunds", "refunds", "inr", "down"], ["Problems raised", "problems", "n", "down"], ["Marked delivered by hand", "handDelivered", "n", "down"],
  ["Cash orders", "cashPct", "pct", null], ["Express orders", "expressPct", "pct", null], ["Staff actions", "staffActions", "n", null],
];
const show = (v: number | null | undefined, how: string) => (v === null || v === undefined ? "–" : how === "pct" ? `${v}%` : how === "min" ? `${v} min` : how === "inr" ? inr(v) : how === "star" ? `${v}★` : String(v));

export function Reports({ city }: { city: string }) {
  const now = Date.now();
  const today = iso(now);
  const [range, setRange] = useState<Range>("today");
  const [custom, setCustom] = useState({ from: iso(now - 6 * 864e5), to: today });
  const [compare, setCompare] = useState(true);
  const [dim, setDim] = useState<Dim>("pharmacy");
  const [bq, setBq] = useState("");
  const [r, setR] = useState<(R & { prev: { from: number; to: number; totals: Tot } | null }) | null>(null);
  const [err, setErr] = useState("");
  const ym = today.slice(0, 7);
  const lastMonthEnd = new Date(Date.parse(`${ym}-01T00:00:00+05:30`) - 864e5);
  const lm = iso(lastMonthEnd.getTime());
  const [from, to] = range === "today" ? [today, today] : range === "yesterday" ? [iso(now - 864e5), iso(now - 864e5)] : range === "7" ? [iso(now - 6 * 864e5), today] : range === "30" ? [iso(now - 29 * 864e5), today]
    : range === "month" ? [`${ym}-01`, today] : range === "lastmonth" ? [`${lm.slice(0, 7)}-01`, lm] : [custom.from, custom.to];
  const q = `from=${from}&to=${to}&city=${encodeURIComponent(city)}`;
  useEffect(() => {
    setR(null); setErr("");
    fetch(`/api/tower/reports?${q}${compare ? "&compare=1" : ""}`, { cache: "no-store" }).then(async (x) => { const d = await x.json(); if (!x.ok) throw new Error(d.error); setR(d); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q, compare]);
  const t = r?.totals, p = r?.prev?.totals;
  const delta = (k: keyof Tot, how: string, better: "up" | "down" | null) => {
    if (!p || !t) return null;
    const a = t[k] as number | null, b = p[k] as number | null;
    if (a === null || b === null || a === undefined || b === undefined || a === b) return a === b && a !== null ? <span className="t-micro text-muted">same as before</span> : null;
    const up = a > b;
    const text = how === "pct" ? `${up ? "+" : "−"}${Math.abs(Math.round(a - b))} pts` : how === "min" || how === "star" ? `${up ? "+" : "−"}${Math.abs(Math.round((a - b) * 10) / 10)}${how === "min" ? " min" : "★"}` : b ? `${up ? "+" : "−"}${Math.abs(Math.round(((a - b) / b) * 100))}%` : `${up ? "+" : "−"}${how === "inr" ? inr(Math.abs(a - b)) : Math.abs(a - b)}`;
    const good = better === null ? null : (better === "up") === up;
    return <span className={`t-micro font-semibold ${good === null ? "text-muted" : good ? "text-green-700" : "text-red"}`} title={`Before: ${show(b, how)}`}>{up ? "▲" : "▼"} {text}</span>;
  };
  const rows: Any[] = (r?.breakdowns?.[dim] ?? []).filter((x: Any) => textMatch(bq, dim === "hour" ? `${x.key}:00` : x.key));
  const label = (x: Any) => (dim === "hour" ? `${x.key}:00–${String((Number(x.key) + 1) % 24).padStart(2, "0")}:00` : dim === "speed" ? x.key[0].toUpperCase() + x.key.slice(1) : x.key);
  const bcols: Col<Any>[] = [
    { key: "key", label: DIMS.find((d) => d[0] === dim)![1], sort: (x) => x.key, csv: label, render: (x) => <b>{label(x)}</b> },
    { key: "orders", label: "Orders", sort: (x) => x.orders, render: (x) => x.orders },
    { key: "share", label: "Share", sort: (x) => x.orders, csv: (x) => (t?.orders ? Math.round((x.orders / t.orders) * 100) : ""), render: (x) => t?.orders ? <span className="flex items-center gap-1.5"><span className="inline-block h-1.5 rounded-full bg-forest" style={{ width: `${Math.max(2, Math.round((x.orders / t.orders) * 60))}px` }} />{Math.round((x.orders / t.orders) * 100)}%</span> : "–" },
    { key: "delivered", label: "Delivered", sort: (x) => x.delivered, render: (x) => x.delivered },
    { key: "ontime", label: "On time", sort: (x) => x.onTimePct, render: (x) => x.onTimePct === null ? "–" : <span className={x.onTimePct < 80 ? "font-semibold text-red" : ""}>{x.onTimePct}%</span> },
    { key: "cancelled", label: "Cancelled", sort: (x) => x.cancelled, csv: (x) => x.cancelled, render: (x) => x.cancelled ? <span>{x.cancelled}{x.cancelledByMedmate > 0 && <span className="t-micro block text-muted">{x.cancelledByMedmate} by MedMate</span>}</span> : 0 },
    { key: "person", label: "Needed a person", sort: (x) => x.needsPersonPct, render: (x) => show(x.needsPersonPct, "pct") },
    { key: "offer", label: "First offer accepted", sort: (x) => x.firstOfferAcceptPct, render: (x) => show(x.firstOfferAcceptPct, "pct") },
    { key: "confirm", label: "Min to confirm", sort: (x) => x.avgConfirmMin, render: (x) => x.avgConfirmMin ?? "–" },
    { key: "pickup", label: "Min to pickup", sort: (x) => x.avgPickupMin, render: (x) => x.avgPickupMin ?? "–" },
    { key: "ride", label: "Min on the road", sort: (x) => x.avgRideMin, render: (x) => x.avgRideMin ?? "–" },
    { key: "sales", label: "Sales", sort: (x) => x.sales, render: (x) => inr(x.sales) },
    { key: "aov", label: "Avg order", sort: (x) => x.avgOrder, render: (x) => (x.avgOrder ? inr(x.avgOrder) : "–") },
    { key: "rating", label: "Rating", sort: (x) => x.rating, csv: (x) => x.rating ?? "", render: (x) => (x.rating ? `${x.rating}★ (${x.ratings})` : "–") },
    { key: "returns", label: "Returns", sort: (x) => x.returns, render: (x) => x.returns },
    { key: "problems", label: "Problems", sort: (x) => x.problems, render: (x) => x.problems },
    { key: "cold", label: "Cold breaches", sort: (x) => x.coldBreaches, render: (x) => x.coldBreaches || "–" },
  ];
  const dcols: Col<Any>[] = [
    { key: "day", label: "Day", sort: (d) => d.day, render: (d) => <b>{new Date(d.day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</b> },
    { key: "orders", label: "Orders", sort: (d) => d.orders, render: (d) => d.orders },
    { key: "delivered", label: "Delivered", sort: (d) => d.delivered, render: (d) => d.delivered },
    { key: "ontime", label: "On time", sort: (d) => d.onTimePct, render: (d) => show(d.onTimePct, "pct") },
    { key: "person", label: "Needed a person", sort: (d) => d.needsPersonPct, render: (d) => show(d.needsPersonPct, "pct") },
    { key: "cancel", label: "Cancelled by MedMate", sort: (d) => d.cancelledByMedmate, render: (d) => d.cancelledByMedmate },
    { key: "confirm", label: "Avg min to confirm", sort: (d) => d.avgConfirmMin, render: (d) => d.avgConfirmMin ?? "–" },
    { key: "ride", label: "Avg min on the road", sort: (d) => d.avgRideMin, render: (d) => d.avgRideMin ?? "–" },
    { key: "sales", label: "Sales", sort: (d) => d.sales, render: (d) => inr(d.sales) },
    { key: "rating", label: "Rating", sort: (d) => d.rating, render: (d) => show(d.rating, "star") },
    { key: "credits", label: "Credits", sort: (d) => d.credits, render: (d) => inr(d.credits) },
    { key: "problems", label: "Problems", sort: (d) => d.problems, render: (d) => d.problems },
  ];
  const fmt = (ms: number, end = false) => iso(end ? ms - 1 : ms);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pills<Range> label="Period" value={range} set={setRange} options={[["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Choose dates"]]} />
        {range === "custom" && <span className="flex items-center gap-1.5 text-sm"><input type="date" className={`${field} h-8`} value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />to<input type="date" className={`${field} h-8`} value={custom.to} min={custom.from} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></span>}
        <Toggle on={compare} set={setCompare}>Compare with the period before</Toggle>
        <a href={`/api/tower/reports?${q}&format=csv`} className="ml-auto"><Button small tone="secondary">Download orders (CSV)</Button></a>
      </div>
      <p className="t-caption text-muted">{r ? `${r.city} · ${from === to ? from : `${from} to ${to}`}${r.prev ? ` · compared with ${fmt(r.prev.from)}${fmt(r.prev.from) === fmt(r.prev.to, true) ? "" : ` to ${fmt(r.prev.to, true)}`}` : ""} · up to 92 days` : ""}</p>
      {err && <p className="t-caption rounded-lg bg-red-bg px-3 py-2 font-semibold text-red">{err}</p>}
      {!r || !t ? !err && <p className="t-caption text-muted">Working it out…</p> : (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
            {TILES.map(([k, key, how, better, hint]) => <div key={k} title={hint} className="rounded-xl border border-line bg-surface px-3 py-2"><dt className="t-caption text-muted">{k}</dt><dd className="t-h3">{show(t[key] as number | null, how)}</dd>{delta(key, how, better)}</div>)}
          </dl>
          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2"><h3 className="t-title mr-2">Split by</h3><Pills<Dim> label="Split by" value={dim} set={(v) => { setDim(v); setBq(""); }} options={DIMS.map(([k, l]) => [k, l, (r.breakdowns?.[k] ?? []).length])} /><Search value={bq} set={setBq} placeholder="Find" width="w-40" /></div>
            <DataTable key={dim} rows={rows} cols={bcols} rowKey={(x) => x.key} initialSort={dim === "hour" ? ["key", "asc"] : ["orders", "desc"]} csvName={`report-by-${dim}-${from}-to-${to}`} empty="No orders in this period." />
            <p className="t-caption mt-2 text-muted">Drop area comes from the customer's address; rider is who delivered (orders not yet given a rider are left out of that split).</p>
          </section>
          <div className="grid gap-4 lg:grid-cols-3">
            <Table title="Problems raised" rows={r.problemsByRule.map(([k, n]) => [RULE[k] ?? k, n])} empty="No problems in this period" />
            <Table title="Why MedMate cancelled" rows={r.cancelReasons} empty="No cancellations by MedMate" />
            <Table title="Staff actions" rows={r.actionsByType.map(([k, n]) => [ACTION[k] ?? k, n])} empty="No staff actions" />
          </div>
          {r.byDay.length > 1 && <DataTable rows={r.byDay as Any[]} cols={dcols} rowKey={(d) => d.day} initialSort={["day", "asc"]} csvName={`report-by-day-${from}-to-${to}`} />}
          <p className="t-caption text-muted">Built from order records, the activity log and the problems the tower raised. Problems are counted from when this version of the tower started recording them. Green arrows are better than the period before, red worse.</p>
        </>
      )}
    </div>
  );
}

function Table({ title, rows, empty }: { title: string; rows: [string, number][]; empty: string }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-3">
      <h3 className="t-title mb-2">{title}</h3>
      {rows.length === 0 ? <p className="t-caption text-muted">{empty}</p> : <ul className="space-y-1 text-sm">{rows.map(([k, n]) => <li key={k} className="flex justify-between gap-2"><span className="text-ink-2">{k}</span><span className="font-semibold">{n}</span></li>)}</ul>}
    </section>
  );
}
