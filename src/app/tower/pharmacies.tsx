"use client";

import { useMemo, useState } from "react";
import { localityOf } from "@/server/ops-math";
import { ago, Button, Chip, inr, post, type Snap } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Toggle, textMatch, type Col } from "./grid";
import { Err, iso, useOps, when } from "./ops";

/**
 * S5 · Pharmacies: every pharmacy in this city, live right now (waiting, packing, not confirming, open or closed) and
 * over a chosen period (offers answered, time to confirm, delivered, cancelled, short, returns, sales, ratings, last
 * order), with stock, papers, plan, promotion, dashboard and who to call. Sort any column, filter, search, download.
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Period = "today" | "7" | "30";
type Row = Any & { id: string; name: string; area: string };

export function Pharmacies({ snap, onDone }: { snap: Snap; onDone: (m: string) => void }) {
  const [period, setPeriod] = useState<Period>("today");
  const days = period === "today" ? 0 : Number(period) - 1;
  const { d, err, reload } = useOps(`view=pharmacy_board&from=${iso(snap.now - days * 864e5)}&to=${iso(snap.now)}`);
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [status, setStatus] = useState("");
  const [plan, setPlan] = useState("");
  const [need, setNeed] = useState({ waiting: false, problems: false, papers: false, stock: false, declined: false, promoted: false, dashboard: false });

  const rows: Row[] = useMemo(() => {
    const extra = new Map<string, Any>(((d?.items ?? []) as Any[]).map((x) => [x.id, x]));
    return snap.pharmacies.map((ph) => {
      const mine = snap.orders.filter((o) => o.phId === ph.id || o.via.some((v) => v.id === ph.id));
      const waiting = mine.filter((o) => o.status !== "cancelled" && o.stage === 0 && !o.rxPending && !o.issue);
      const x = extra.get(ph.id) ?? {};
      return {
        ...x, ...ph, locality: localityOf(ph.area),
        waiting: waiting.length, packing: mine.filter((o) => o.status !== "cancelled" && o.stage === 1).length,
        notConfirming: snap.problems.filter((p) => p.rule === "confirm" && waiting.some((o) => o.id === p.orderId)).length,
        state: snap.closed[ph.id] || x.pausedReason ? "paused" : ph.open ? "open" : "closed",
      };
    });
  }, [snap, d]);

  const toggleNeed = (k: keyof typeof need) => (v: boolean) => setNeed({ ...need, [k]: v });
  const shown = rows.filter((r) => {
    if (area && r.locality !== area) return false;
    if (status && r.state !== status) return false;
    if (plan && r.plan !== plan) return false;
    if (need.waiting && !r.waiting) return false;
    if (need.problems && !r.notConfirming) return false;
    if (need.papers && !r.papers) return false;
    if (need.stock && !r.outOfStock) return false;
    if (need.declined && !(r.declined || r.missed)) return false;
    if (need.promoted && !r.promoted) return false;
    if (need.dashboard && !r.onDashboard) return false;
    return textMatch(q, r.name, r.area, r.pharmacist, r.licenceNo, r.contactName, r.contactPhone, r.id);
  });
  const active = !!(q || area || status || plan || Object.values(need).some(Boolean));
  const clear = () => { setQ(""); setArea(""); setStatus(""); setPlan(""); setNeed({ waiting: false, problems: false, papers: false, stock: false, declined: false, promoted: false, dashboard: false }); };
  const toggle = async (id: string, closed: boolean) => { const r = await post({ action: "close_store", phId: id, closed }); onDone(r.ok ? (closed ? "Marked closed for today" : "Reopened") : r.error ?? "Could not save"); reload(); };

  const sum = (k: string) => shown.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  const offers = sum("offers"), accepted = sum("accepted");
  const label = { today: "today", "7": "in the last 7 days", "30": "in the last 30 days" }[period];
  const tiles: [string, string | number][] = [
    ["Open now", `${shown.filter((r) => r.state === "open").length} of ${shown.length}`], ["Closed today or paused", shown.filter((r) => r.state === "paused").length],
    ["Waiting to confirm now", sum("waiting")], ["Packing now", sum("packing")],
    [`Orders ${label}`, sum("orders")], ["Offers accepted", offers ? `${Math.round((accepted / offers) * 100)}%` : "–"],
    ["Declined or missed", sum("declined") + sum("missed")], ["Delivered", sum("delivered")], ["Sales", inr(sum("sales"))], ["Papers to check", shown.filter((r) => r.papers).length],
  ];
  const n = (v: unknown) => (v === null || v === undefined ? "–" : String(v));
  const cols: Col<Row>[] = [
    { key: "name", label: "Pharmacy", sort: (r) => r.name, render: (r) => <div className="min-w-[10rem]"><p className="font-semibold">{r.name}</p><p className="t-caption text-muted">{r.area}{r.pharmacist ? ` · ${r.pharmacist}` : ""}</p><p className="mt-0.5 flex flex-wrap gap-1">{r.promoted && <Chip tone="forest">Promoted</Chip>}{r.onDashboard && <Chip>On dashboard</Chip>}</p></div>, csv: (r) => r.name },
    { key: "area", label: "Area", sort: (r) => r.locality, render: (r) => r.locality },
    { key: "state", label: "Status", sort: (r) => r.state, render: (r) => <div>{r.state === "paused" ? <Chip tone="red">{snap.closed[r.id] ? "Closed today" : "Paused"}</Chip> : r.state === "open" ? <Chip tone="green">Open</Chip> : <Chip>Closed</Chip>}<p className="t-micro mt-0.5 text-muted">{r.pausedReason && !snap.closed[r.id] ? r.pausedReason : r.hours}</p></div>, csv: (r) => r.state },
    { key: "waiting", label: "Waiting now", sort: (r) => r.waiting, render: (r) => r.waiting ? <b>{r.waiting}</b> : "0" },
    { key: "packing", label: "Packing now", sort: (r) => r.packing, render: (r) => r.packing },
    { key: "notConfirming", label: "Not confirming", sort: (r) => r.notConfirming, render: (r) => r.notConfirming ? <Chip tone="amber">{r.notConfirming}</Chip> : "0" },
    { key: "orders", label: "Orders", sort: (r) => r.orders ?? null, render: (r) => n(r.orders) },
    { key: "acceptedPct", label: "Accepted", sort: (r) => r.acceptedPct ?? null, render: (r) => r.acceptedPct === null || r.acceptedPct === undefined ? "–" : <span className={r.acceptedPct < 80 ? "font-bold text-red" : ""} title={`${r.accepted} of ${r.offers} offers`}>{r.acceptedPct}%</span> },
    { key: "declined", label: "Declined", sort: (r) => r.declined ?? null, render: (r) => n(r.declined) },
    { key: "missed", label: "Missed", sort: (r) => r.missed ?? null, render: (r) => r.missed ? <span className="font-bold text-red">{r.missed}</span> : n(r.missed) },
    { key: "confirmMin", label: "Avg confirm", sort: (r) => r.confirmMin ?? null, render: (r) => r.confirmMin === null || r.confirmMin === undefined ? "–" : r.confirmMin < 1 ? "under 1 min" : `${r.confirmMin} min` },
    { key: "delivered", label: "Delivered", sort: (r) => r.delivered ?? null, render: (r) => n(r.delivered) },
    { key: "cancelled", label: "Cancelled", sort: (r) => r.cancelled ?? null, render: (r) => n(r.cancelled) },
    { key: "shorts", label: "Short", sort: (r) => r.shorts ?? null, render: (r) => r.shorts ? <span className="font-bold text-red">{r.shorts}</span> : n(r.shorts) },
    { key: "returns", label: "Returns", sort: (r) => r.returns ?? null, render: (r) => n(r.returns) },
    { key: "sales", label: "Sales", sort: (r) => r.sales ?? null, render: (r) => r.sales === undefined ? "–" : inr(r.sales) },
    { key: "rating", label: "Rating", sort: (r) => r.rating ?? null, render: (r) => <span title="From MedMate orders in this period; the app rating below">{r.rating ? `${r.rating} (${r.ratings})` : "–"}<span className="t-micro block text-muted">app {r.appRating}</span></span>, csv: (r) => r.rating ?? "" },
    { key: "lastOrderAt", label: "Last order", sort: (r) => r.lastOrderAt ?? null, render: (r) => r.lastOrderAt ? <span title={when(r.lastOrderAt)}>{ago(snap.now - r.lastOrderAt)} ago</span> : "–", csv: (r) => (r.lastOrderAt ? when(r.lastOrderAt) : "") },
    { key: "outOfStock", label: "Out of stock", sort: (r) => r.outOfStock ?? null, render: (r) => r.outOfStock ? <Chip tone="amber">{r.outOfStock} items</Chip> : n(r.outOfStock) },
    { key: "papers", label: "Papers", sort: (r) => r.papers ?? null, render: (r) => r.papers === undefined ? "–" : r.papers ? <span title={(r.papersText ?? []).join("\n")}><Chip tone={r.papersRed ? "red" : "amber"}>{r.papers} to check</Chip></span> : <Chip tone="green">OK</Chip> },
    { key: "plan", label: "Plan", sort: (r) => r.plan ?? null, render: (r) => r.plan ? <span className="capitalize">{r.plan}{r.planStatus === "trial" ? " (trial)" : r.planStatus === "cancelled" ? " (cancelled)" : ""}</span> : "–" },
    { key: "contact", label: "Contact", sort: (r) => r.contactName || null, render: (r) => r.contactPhone ? <span className="whitespace-nowrap">{r.contactName || "Pharmacy"}<a className="t-caption ml-1.5 font-semibold text-green-700" href={`tel:${r.contactPhone.startsWith("0") ? r.contactPhone : `+91${r.contactPhone}`}`}>Call</a></span> : <span className="t-caption text-muted" title="Add it in Operations → Pharmacy partners">Not recorded</span>, csv: (r) => [r.contactName, r.contactPhone].filter(Boolean).join(" ") },
    { key: "act", label: "", render: (r) => snap.me.canLead ? <Button small tone={snap.closed[r.id] ? "secondary" : "ghost"} onClick={() => toggle(r.id, !snap.closed[r.id])}>{snap.closed[r.id] ? "Reopen" : "Mark closed today"}</Button> : null },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pills<Period> label="Period" value={period} set={setPeriod} options={[["today", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"]]} />
        <span className="t-caption text-muted">"Now" columns are live; the rest cover {label.replace(/^in /, "")}.</span>
        <Err e={err} />
      </div>
      <FilterBar active={active} clear={clear}>
        <Search value={q} set={setQ} placeholder="Name, area, pharmacist, licence, contact…" />
        <Sel label="Area" all="Every area" value={area} set={setArea} options={countBy(rows, (r) => r.locality)} />
        <Sel label="Status" all="Any status" value={status} set={setStatus} options={[["open", "Open", rows.filter((r) => r.state === "open").length], ["closed", "Closed (outside hours)", rows.filter((r) => r.state === "closed").length], ["paused", "Closed today or paused", rows.filter((r) => r.state === "paused").length]]} />
        <Sel label="Plan" all="Any plan" value={plan} set={setPlan} options={countBy(rows, (r) => r.plan, (k) => k[0].toUpperCase() + k.slice(1))} />
        <Toggle on={need.waiting} set={toggleNeed("waiting")}>Orders waiting</Toggle>
        <Toggle on={need.problems} set={toggleNeed("problems")}>Not confirming</Toggle>
        <Toggle on={need.declined} set={toggleNeed("declined")}>Declined or missed</Toggle>
        <Toggle on={need.stock} set={toggleNeed("stock")}>Out-of-stock items</Toggle>
        <Toggle on={need.papers} set={toggleNeed("papers")}>Papers to check</Toggle>
        <Toggle on={need.promoted} set={toggleNeed("promoted")}>Promoted</Toggle>
        <Toggle on={need.dashboard} set={toggleNeed("dashboard")}>On dashboard</Toggle>
      </FilterBar>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map(([k, v]) => <div key={k} className="rounded-xl border border-line bg-surface px-3 py-2"><dt className="t-caption text-muted">{k}</dt><dd className="t-h3">{v}</dd></div>)}
      </dl>
      <DataTable rows={shown} cols={cols} rowKey={(r) => r.id} initialSort={["waiting", "desc"]} csvName={`pharmacies-${period}`} empty="No pharmacy matches these filters."
        rowClass={(r) => (r.notConfirming ? "bg-gold-50/60" : r.state === "paused" ? "bg-surface-2/60" : "")}
        footer={`"Mark closed today" is recorded for the team and Partner Success. Accepted below 80% and any missed offers are in red. Contact numbers are kept in Operations → Pharmacy partners.`} />
    </div>
  );
}
