"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Tiles, Toggle, textMatch, useUrlState, type Col } from "./grid";

/**
 * Compliance (Tier 1): the Schedule H1 register, batch recall, cold-chain log, customer privacy requests, data
 * breaches, rider concerns and the rider welfare-fee report. Shift leads, city managers and support (view only).
 */
type Sub = "h1" | "recall" | "cold" | "privacy" | "breaches" | "concerns" | "welfare";
const SUBS: [Sub, string][] = [["h1", "H1 register"], ["recall", "Batch recall"], ["cold", "Cold chain"], ["privacy", "Privacy requests"], ["breaches", "Data breaches"], ["concerns", "Rider concerns"], ["welfare", "Rider welfare fee"]];
const iso = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const date = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const when = (t: number) => `${date(t)}, ${clock(t)}`;
const left = (due: number) => { const d = Math.ceil((due - Date.now()) / 864e5); return d < 0 ? `${-d} days overdue` : d === 0 ? "due today" : `${d} days left`; };

type Any = Record<string, unknown>;
function useView<T = Any>(q: string | null) {
  const [d, setD] = useState<T | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    if (!q) return;
    setErr("");
    fetch(`/api/tower/compliance?${q}`, { cache: "no-store" }).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error); setD(j); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q]);
  useEffect(() => { setD(null); load(); }, [load]);
  return { d, err, reload: load };
}
async function act(body: Any) {
  const r = await fetch("/api/tower/compliance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return r.ok ? null : String(d.error ?? "Could not save");
}

export function Compliance({ role }: { role: string }) {
  const [sub, setSub] = useUrlState<Sub>("sub", "h1");
  if (role === "agent") return <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">Compliance records are for shift leads, city managers and support.</p>;
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-1.5">{SUBS.map(([k, t]) => <button key={k} type="button" onClick={() => setSub(k)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${sub === k ? "bg-forest text-white" : "bg-surface text-ink-2 ring-1 ring-line"}`}>{t}</button>)}</nav>
      {sub === "h1" && <H1 />}
      {sub === "recall" && <Recall role={role} />}
      {sub === "cold" && <Cold />}
      {sub === "privacy" && <Privacy role={role} />}
      {sub === "breaches" && <Breaches role={role} />}
      {sub === "concerns" && <Concerns role={role} />}
      {sub === "welfare" && <Welfare />}
    </div>
  );
}

function Range({ from, to, set }: { from: string; to: string; set: (f: string, t: string) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <input type="date" className={`${field} h-8`} value={from} max={to} onChange={(e) => set(e.target.value, to)} aria-label="From" />
      to <input type="date" className={`${field} h-8`} value={to} min={from} max={iso(Date.now())} onChange={(e) => set(from, e.target.value)} aria-label="To" />
    </span>
  );
}
const Box = ({ title, note, right, children }: { title: string; note?: string; right?: React.ReactNode; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-line bg-surface p-4">
    <div className="mb-1 flex flex-wrap items-center gap-2"><h3 className="t-title flex-1">{title}</h3>{right}</div>
    {note && <p className="t-caption mb-3 text-muted">{note}</p>}
    {children}
  </section>
);
const Err = ({ e }: { e: string }) => (e ? <p className="t-caption font-bold text-red" role="alert">{e}</p> : null);
/** Quick periods (7, 30, 90, 180 days) or any dates up to six months. */
function usePeriod(days: number) {
  const [p, setP] = useUrlState("period", String(days));
  const [r, setR] = useUrlState("dates", { from: iso(Date.now() - (days - 1) * 864e5), to: iso(Date.now()) });
  const pick = (k: string) => { setP(k); if (k !== "custom") setR({ from: iso(Date.now() - (Number(k) - 1) * 864e5), to: iso(Date.now()) }); };
  const el = (
    <span className="flex flex-wrap items-center gap-2">
      <Pills label="Period" value={p} set={pick} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["180", "6 months"], ["custom", "Choose dates"]]} />
      {p === "custom" && <Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} />}
    </span>
  );
  return { ...r, el };
}
const Wait = () => <p className="text-sm text-muted">Loading…</p>;


// ------------------------------------------------------------------ H1 register
type H1Row = { at: number; orderId: string; pharmacy: string; patient: string; phone: string; prescriber: { name: string; reg: string } | null; rxDate: string | null; checkedBy: string | null; items: { name: string; qty: number; batch: string | null; exp: string | null }[]; dispensedBy: string };
function H1() {
  const r = usePeriod(7);
  const q = `view=h1&from=${r.from}&to=${r.to}`;
  const { d, err } = useView<{ rows: H1Row[] }>(q);
  const [s, setS] = useUrlState("s", "");
  const [ph, setPh] = useUrlState("ph", "");
  const [med, setMed] = useUrlState("med", "");
  const [f, setF] = useUrlState("f", { noRx: false, noBatch: false, notChecked: false });
  const rows = d?.rows ?? [];
  const noBatch = (x: H1Row) => x.items.some((i) => !i.batch);
  const shown = rows.filter((x) => (!ph || x.pharmacy === ph) && (!med || x.items.some((i) => i.name === med)) && (!f.noRx || !x.prescriber) && (!f.noBatch || noBatch(x)) && (!f.notChecked || !x.checkedBy)
    && textMatch(s, x.orderId, x.patient, x.phone, x.prescriber?.name, x.prescriber?.reg, x.dispensedBy, ...x.items.map((i) => `${i.name} ${i.batch ?? ""}`)));
  const gaps = rows.filter((x) => !x.prescriber || noBatch(x)).length;
  const cols: Col<H1Row>[] = [
    { key: "at", label: "When", sort: (x) => x.at, render: (x) => <span className="whitespace-nowrap">{when(x.at)}</span> },
    { key: "order", label: "Order", sort: (x) => x.orderId, render: (x) => <span>#{x.orderId}<span className="t-caption block text-muted">{x.pharmacy}</span></span> },
    { key: "patient", label: "Patient", sort: (x) => x.patient, render: (x) => <span>{x.patient}<span className="t-caption block text-muted">{x.phone}</span></span> },
    { key: "rx", label: "Prescriber", sort: (x) => x.prescriber?.name ?? null, render: (x) => x.prescriber ? <span>{x.prescriber.name}<span className="t-caption block text-muted">Reg. {x.prescriber.reg}{x.rxDate ? ` · Rx ${x.rxDate}` : ""}</span></span> : <Chip tone="red">Not recorded</Chip> },
    { key: "items", label: "Medicine · qty · batch", sort: (x) => x.items[0]?.name ?? null, render: (x) => <span>{x.items.map((i, k) => <span key={k} className="block">{i.name} × {i.qty} · {i.batch ? `${i.batch} (exp ${i.exp})` : <b className="text-red">no batch</b>}</span>)}</span> },
    { key: "qty", label: "Qty", sort: (x) => x.items.reduce((t, i) => t + i.qty, 0), render: (x) => x.items.reduce((t, i) => t + i.qty, 0) },
    { key: "by", label: "Dispensed by", sort: (x) => x.dispensedBy, render: (x) => <span>{x.dispensedBy}{x.checkedBy && <span className="t-caption block text-muted">Rx checked by {x.checkedBy}</span>}</span> },
  ];
  const meds = countBy(rows.flatMap((x) => x.items), (i) => i.name);
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Entries", rows.length], ["Patients", new Set(rows.map((x) => x.patient + x.phone)).size], ["Units supplied", rows.reduce((t, x) => t + x.items.reduce((a, i) => a + i.qty, 0), 0)], ["No prescriber recorded", rows.filter((x) => !x.prescriber).length, rows.some((x) => !x.prescriber)], ["Missing a batch", rows.filter(noBatch).length, rows.some(noBatch)], ["Pharmacies", new Set(rows.map((x) => x.pharmacy)).size]]} />}
      <Box title="Schedule H1 register" note="Every supply of a Schedule H1 medicine: patient, prescriber, medicine, quantity and batch. Kept for three years, separately from customer accounts. The official download (recorded in the activity log) has full names and addresses for the Drugs Inspector."
        right={<>{r.el}<a className="t-btn-s text-green underline" href={`/api/tower/compliance?${q}&format=csv`}>Download register (CSV)</a></>}>
        <Err e={err} />
        {gaps > 0 && <p className="t-caption mb-2 rounded-lg bg-red-bg px-3 py-2 text-red">{gaps} {gaps === 1 ? "entry is" : "entries are"} missing the prescriber or a batch number (usually orders from pharmacies not on the dashboard). Complete them from the pharmacy's paper register.</p>}
        {!d ? <Wait /> : <>
          <div className="mb-3 space-y-2">
            <FilterBar active={!!(s || ph || med) || Object.values(f).some(Boolean)} clear={() => { setS(""); setPh(""); setMed(""); setF({ noRx: false, noBatch: false, notChecked: false }); }}>
              <Search value={s} set={setS} placeholder="Order, patient, prescriber, medicine, batch" width="w-72" />
              <Sel label="Pharmacy" all="Any pharmacy" value={ph} set={setPh} options={countBy(rows, (x) => x.pharmacy)} />
              <Sel label="Medicine" all="Any medicine" value={med} set={setMed} options={meds} />
            </FilterBar>
            <div className="flex flex-wrap gap-1.5">
              <Toggle on={f.noRx} set={(v) => setF({ ...f, noRx: v })}>No prescriber ({rows.filter((x) => !x.prescriber).length})</Toggle>
              <Toggle on={f.noBatch} set={(v) => setF({ ...f, noBatch: v })}>Missing a batch ({rows.filter(noBatch).length})</Toggle>
              <Toggle on={f.notChecked} set={(v) => setF({ ...f, notChecked: v })}>Prescription check not recorded ({rows.filter((x) => !x.checkedBy).length})</Toggle>
            </div>
          </div>
          <DataTable rows={shown} cols={cols} rowKey={(x) => x.orderId + x.pharmacy} initialSort={["at", "desc"]} noCsv empty={rows.length ? "No entry matches these filters." : "No Schedule H1 supplies in these dates."} rowClass={(x) => (!x.prescriber || noBatch(x) ? "bg-red/5" : "")} />
        </>}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ recall
type Hit = { orderId: string; at: number; pharmacy: string; product: string; qty: number; batch: string; exp: string; customer: string; phone: string; delivered: boolean };
function Recall({ role }: { role: string }) {
  const [batch, setBatch] = useState("");
  const [q, setQ] = useState<string | null>(null);
  const { d, err } = useView<{ hits: Hit[] }>(q);
  const [show, setShow] = useUrlState("show", "all");
  const [ph, setPh] = useUrlState("ph", "");
  const hits = d?.hits ?? [];
  const shown = hits.filter((h) => (show === "all" || (show === "delivered") === h.delivered) && (!ph || h.pharmacy === ph));
  const cols: Col<Hit>[] = [
    { key: "order", label: "Order", sort: (h) => h.orderId, render: (h) => <b>#{h.orderId}</b> },
    { key: "at", label: "Placed", sort: (h) => h.at, render: (h) => date(h.at) },
    { key: "product", label: "Medicine", sort: (h) => h.product, render: (h) => `${h.product} × ${h.qty}` },
    { key: "exp", label: "Batch · expiry", sort: (h) => h.exp, render: (h) => `${h.batch} · exp ${h.exp}` },
    { key: "ph", label: "Pharmacy", sort: (h) => h.pharmacy, render: (h) => h.pharmacy },
    { key: "cust", label: "Customer", sort: (h) => h.customer, render: (h) => <span>{h.customer}<span className="t-caption block text-muted">{h.phone}</span></span> },
    { key: "state", label: "Status", sort: (h) => (h.delivered ? 1 : 0), render: (h) => (h.delivered ? <Chip>Delivered</Chip> : <Chip tone="amber">Not delivered yet: stop it</Chip>) },
  ];
  return (
    <Box title="Batch recall" note="When a manufacturer or the regulator recalls a batch: every order that received it, from the batch numbers pharmacies scan at packing. Orders from pharmacies not on the dashboard have no batch on record.">
      <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (batch.trim()) setQ(`view=recall&batch=${encodeURIComponent(batch.trim())}`); }}>
        <input className={`${field} h-9 w-56 uppercase`} placeholder="Batch number" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Batch number" />
        <Button type="submit" disabled={!batch.trim()}>Find orders</Button>
        {hits.length > 0 && role === "manager" && <a className="t-btn-s self-center text-green underline" href={`/api/tower/compliance?${q}&format=csv`}>Download with phone numbers (logged)</a>}
      </form>
      <Err e={err} />
      {d && (hits.length === 0 ? <p className="text-sm text-muted">No order received this batch.</p> : (
        <div className="space-y-3">
          <Tiles items={[["Orders", hits.length], ["Delivered: call the customer", hits.filter((h) => h.delivered).length, hits.some((h) => h.delivered)], ["Not delivered: stop it", hits.filter((h) => !h.delivered).length, hits.some((h) => !h.delivered)], ["Units", hits.reduce((t, h) => t + h.qty, 0)], ["Pharmacies", new Set(hits.map((h) => h.pharmacy)).size], ["Customers", new Set(hits.map((h) => h.customer + h.phone)).size]]} />
          <p className="text-sm">Call each customer, stop taking the batch from shelves, and log the calls as notes on the orders.</p>
          <div className="flex flex-wrap items-center gap-2"><Pills label="Show" value={show} set={setShow} options={[["all", "All", hits.length], ["notyet", "Not delivered", hits.filter((h) => !h.delivered).length], ["delivered", "Delivered", hits.filter((h) => h.delivered).length]]} /><Sel label="Pharmacy" all="Any pharmacy" value={ph} set={setPh} options={countBy(hits, (h) => h.pharmacy)} /></div>
          <DataTable rows={shown} cols={cols} rowKey={(h) => `${h.orderId}-${h.product}`} initialSort={["state", "asc"]} noCsv />
        </div>
      ))}
    </Box>
  );
}

// ------------------------------------------------------------------ cold chain
type ColdOrder = { orderId: string; at: number; pharmacy: string; breach: boolean; readings: { at: number; temp: number; where: string; by: string; box?: string }[] };
function Cold() {
  const r = usePeriod(7);
  const { d, err } = useView<{ orders: ColdOrder[] }>(`view=cold&from=${r.from}&to=${r.to}`);
  const [show, setShow] = useUrlState("show", "all");
  const [s, setS] = useUrlState("s", "");
  const [ph, setPh] = useUrlState("ph", "");
  const [noHand, setNoHand] = useUrlState("noHand", false);
  const all = d?.orders ?? [];
  const temps = (o: ColdOrder) => o.readings.map((x) => x.temp);
  const handed = (o: ColdOrder) => o.readings.some((x) => /hand|deliver|customer/i.test(x.where));
  const base = all.filter((o) => (!ph || o.pharmacy === ph) && (!noHand || !handed(o)) && textMatch(s, o.orderId, o.pharmacy, ...o.readings.map((x) => `${x.by} ${x.box ?? ""}`)));
  const shown = base.filter((o) => show === "all" || (show === "breach") === o.breach);
  const cols: Col<ColdOrder>[] = [
    { key: "order", label: "Order", sort: (o) => o.orderId, render: (o) => <b>#{o.orderId}</b> },
    { key: "at", label: "Placed", sort: (o) => o.at, csv: (o) => when(o.at), render: (o) => <span className="whitespace-nowrap">{when(o.at)}</span> },
    { key: "ph", label: "Pharmacy", sort: (o) => o.pharmacy, render: (o) => o.pharmacy },
    { key: "state", label: "Result", sort: (o) => (o.breach ? 0 : 1), csv: (o) => (o.breach ? "outside 2-8" : "in range"), render: (o) => (o.breach ? <Chip tone="red">Outside 2–8 °C</Chip> : <Chip tone="green">In range</Chip>) },
    { key: "min", label: "Lowest", sort: (o) => (o.readings.length ? Math.min(...temps(o)) : null), csv: (o) => (o.readings.length ? Math.min(...temps(o)) : ""), render: (o) => (o.readings.length ? <span className={Math.min(...temps(o)) < 2 ? "font-semibold text-red" : ""}>{Math.min(...temps(o))} °C</span> : "–") },
    { key: "max", label: "Highest", sort: (o) => (o.readings.length ? Math.max(...temps(o)) : null), csv: (o) => (o.readings.length ? Math.max(...temps(o)) : ""), render: (o) => (o.readings.length ? <span className={Math.max(...temps(o)) > 8 ? "font-semibold text-red" : ""}>{Math.max(...temps(o))} °C</span> : "–") },
    { key: "n", label: "Readings", sort: (o) => o.readings.length, render: (o) => <span>{o.readings.length}{!handed(o) && <span className="t-micro block text-gold-ink">no hand-over reading</span>}</span> },
    { key: "log", label: "Log", csv: (o) => o.readings.map((x) => `${x.temp}C ${x.where} ${clock(x.at)} ${x.by}`).join(" > "), render: (o) => <span className="t-caption text-ink-2">{o.readings.map((x) => `${x.temp}°C ${x.where} ${clock(x.at)}${x.box ? ` (box ${x.box})` : ""}`).join(" → ")}</span> },
  ];
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Cold-chain parcels", all.length], ["Outside 2–8 °C", all.filter((o) => o.breach).length, all.some((o) => o.breach)], ["In range", all.length ? `${Math.round((all.filter((o) => !o.breach).length / all.length) * 100)}%` : "–"], ["No hand-over reading", all.filter((o) => !handed(o)).length, all.some((o) => !handed(o))], ["Readings", all.reduce((t, o) => t + o.readings.length, 0)], ["Pharmacies", new Set(all.map((o) => o.pharmacy)).size]]} />}
      <Box title="Cold-chain log" note="Temperatures for every cold-chain parcel: at packing (required, 2–8 °C), from box loggers if fitted, and at hand-over to the customer. Any reading outside 2–8 °C shows on the Problems queue at once (E17)." right={r.el}>
        <Err e={err} />
        {!d ? <Wait /> : <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Pills label="Result" value={show} set={setShow} options={[["all", "All", base.length], ["breach", "Outside 2–8 °C", base.filter((o) => o.breach).length], ["ok", "In range", base.filter((o) => !o.breach).length]]} />
            <Search value={s} set={setS} placeholder="Order, pharmacy, box, who" width="w-48" />
            <Sel label="Pharmacy" all="Any pharmacy" value={ph} set={setPh} options={countBy(all, (o) => o.pharmacy)} />
            <Toggle on={noHand} set={setNoHand}>No hand-over reading</Toggle>
          </div>
          <DataTable rows={shown} cols={cols} rowKey={(o) => o.orderId} initialSort={["state", "asc"]} csvName="cold-chain-log" empty={all.length ? "Nothing matches." : "No cold-chain parcels with readings in these dates."} rowClass={(o) => (o.breach ? "bg-red/5" : "")} />
        </>}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ privacy requests
type Prq = { id: string; key: string; at: number; phone: string; kind: string; text: string; status: string; dueAt: number; reply?: string; closedAt?: number; closedBy?: string };
const sortBy = (sort: string) => (a: { at: number; dueAt: number; status: string }, b: { at: number; dueAt: number; status: string }) =>
  sort === "newest" ? b.at - a.at : sort === "oldest" ? a.at - b.at : (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || a.dueAt - b.dueAt;
const SortSel = ({ v, set }: { v: string; set: (v: string) => void }) => <select className={`${field} h-8`} value={v} onChange={(e) => set(e.target.value)} aria-label="Sort"><option value="due">Due soonest first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>;
const answerDays = (xs: { at: number; closedAt?: number }[]) => {
  const done = xs.filter((x) => x.closedAt);
  if (!done.length) return "–";
  const h = done.reduce((t, x) => t + (x.closedAt! - x.at), 0) / done.length / 3600e3;
  return h < 1 ? "under 1 hour" : h < 48 ? `${Math.round(h)} hours` : `${Math.round((h / 24) * 10) / 10} days`;
};
function Privacy({ role }: { role: string }) {
  const { d, err, reload } = useView<{ items: Prq[]; kinds: Record<string, string>; inactive: number; inactiveYears: number }>("view=privacy");
  const [show, setShow] = useUrlState("show", "open");
  const [kind, setKind] = useUrlState("kind", "");
  const [s, setS] = useUrlState("s", "");
  const [sort, setSort] = useUrlState("sort", "due");
  const items = d?.items ?? [];
  const over = (x: Prq) => x.status === "open" && x.dueAt < Date.now();
  const base = items.filter((x) => (!kind || x.kind === kind) && textMatch(s, x.text, x.phone, x.reply, x.closedBy));
  const shown = base.filter((x) => show === "all" || (show === "overdue" ? over(x) : x.status === show)).sort(sortBy(sort));
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Open", items.filter((x) => x.status === "open").length, items.some((x) => x.status === "open")], ["Overdue", items.filter(over).length, items.some(over)], ["Due in 7 days", items.filter((x) => x.status === "open" && x.dueAt >= Date.now() && x.dueAt - Date.now() < 7 * 864e5).length], ["Done", items.filter((x) => x.status === "done").length], ["Declined", items.filter((x) => x.status === "declined").length], ["Average time to close", answerDays(items)], [`Inactive ${d.inactiveYears}+ years`, d.inactive, d.inactive > 0]]} cols="lg:grid-cols-7" />}
      <Box title="Customer privacy requests and complaints" note="Requests customers raise from Account → Privacy (see, correct or erase their data, withdraw a consent, nominate someone) and complaints. The law allows at most 90 days; Settings sets our target. Proof of each customer's consent choices is kept automatically.">
        <Err e={err} />
        {d && d.inactive > 0 && <p className="t-caption mb-3 rounded-lg bg-mint-50 px-3 py-2">{d.inactive} {d.inactive === 1 ? "account has" : "accounts have"} not been used for {d.inactiveYears}+ years. Under the retention policy, tell them and erase after 48 hours unless they sign in (do this by request until it is automated).</p>}
        {!d ? <Wait /> : <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Pills label="Status" value={show} set={setShow} options={[["open", "Open", base.filter((x) => x.status === "open").length], ["overdue", "Overdue", base.filter(over).length], ["done", "Done", base.filter((x) => x.status === "done").length], ["declined", "Declined", base.filter((x) => x.status === "declined").length], ["all", "All", base.length]]} />
            <Search value={s} set={setS} placeholder="Words, last 4 digits, staff" width="w-48" />
            <Sel label="Kind" all="Any request" value={kind} set={setKind} options={countBy(items, (x) => x.kind, (k) => d.kinds[k] ?? k)} />
            <SortSel v={sort} set={setSort} />
          </div>
          {shown.length === 0 ? <p className="text-sm text-muted">{items.length ? "No request matches these filters." : "No requests yet."}</p> : <div className="space-y-3">{shown.map((x) => <PrivacyItem key={x.id} x={x} kinds={d.kinds} canAnswer={role === "manager"} done={reload} />)}</div>}
        </>}
      </Box>
    </div>
  );
}

function PrivacyItem({ x, kinds, canAnswer, done }: { x: Prq; kinds: Record<string, string>; canAnswer: boolean; done: () => void }) {
  const [reply, setReply] = useState("");
  const [e, setE] = useState("");
  const close = async (status: "done" | "declined") => { const r = await act({ action: "privacy_close", key: x.key, id: x.id, status, reply }); if (r) setE(r); else done(); };
  return (
    <div className="rounded-xl border border-line p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2"><b>{kinds[x.kind] ?? x.kind}</b><span className="text-muted">{when(x.at)} · {x.phone}</span>{x.status === "open" ? <Chip tone={x.dueAt < Date.now() ? "red" : "amber"}>{left(x.dueAt)}</Chip> : <Chip tone="green">{x.status === "done" ? "Done" : "Declined"}</Chip>}</p>
      <p className="mt-1 whitespace-pre-wrap">{x.text}</p>
      {x.reply && <p className="t-caption mt-1 text-ink-2">Reply ({x.closedBy}, {x.closedAt ? date(x.closedAt) : ""}): {x.reply}</p>}
      {x.status === "open" && canAnswer && (
        <div className="mt-2 flex flex-col gap-2">
          <textarea className={`${field} min-h-16 py-2`} placeholder="Reply the customer will see (what you did, or why not)" value={reply} onChange={(ev) => setReply(ev.target.value)} />
          <span className="flex gap-2"><Button small onClick={() => void close("done")}>Mark done</Button><Button small tone="secondary" onClick={() => void close("declined")}>Decline with reason</Button></span>
          <Err e={e} />
          {x.kind === "erase" && <p className="t-caption text-muted">To erase: ask the customer to use Account → Privacy → Delete my account, or erase it for them after confirming who they are. Schedule H1 and tax records stay, as the law requires.</p>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ breaches
type BreachRow = { id: string; foundAt: number; by: string; what: string; data: string; people: number; boardAt?: number; boardBy?: string; peopleAt?: number; peopleBy?: string; closedAt?: number; notes: { at: number; by: string; text: string }[] };
function Breaches({ role }: { role: string }) {
  const { d, err, reload } = useView<{ items: BreachRow[] }>("view=breaches");
  const [f, setF] = useState({ what: "", data: "", people: "", foundAt: "" });
  const [e, setE] = useState("");
  const [adding, setAdding] = useState(false);
  const [show, setShow] = useUrlState("show", "open");
  const [s, setS] = useUrlState("s", "");
  const [sort, setSort] = useUrlState("sort", "newest");
  const add = async () => {
    const r = await act({ action: "breach_log", what: f.what, data: f.data, people: Number(f.people) || 0, foundAt: f.foundAt ? Date.parse(f.foundAt) : Date.now() });
    if (r) setE(r); else { setF({ what: "", data: "", people: "", foundAt: "" }); setAdding(false); setE(""); reload(); }
  };
  const items = d?.items ?? [];
  const late = (b: BreachRow) => !b.closedAt && !b.boardAt && Date.now() > b.foundAt + 72 * 3600e3;
  const base = items.filter((b) => textMatch(s, b.what, b.data, b.by, ...b.notes.map((n) => n.text)));
  const shown = base.filter((b) => show === "all" || (show === "open" ? !b.closedAt : show === "late" ? late(b) : show === "untold" ? !b.peopleAt && !b.closedAt : !!b.closedAt))
    .sort((a, b) => (sort === "oldest" ? a.foundAt - b.foundAt : sort === "people" ? b.people - a.people : b.foundAt - a.foundAt));
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Open", items.filter((b) => !b.closedAt).length, items.some((b) => !b.closedAt)], ["Board report overdue (72 h)", items.filter(late).length, items.some(late)], ["People not told yet", items.filter((b) => !b.peopleAt && !b.closedAt).length, items.some((b) => !b.peopleAt && !b.closedAt)], ["Closed", items.filter((b) => b.closedAt).length], ["People affected (all)", items.reduce((t, b) => t + b.people, 0)], ["Logged", items.length]]} />}
      <Box title="Personal data breaches" note="Any leak, loss or wrong access to customer data. Tell affected people without delay and report to the Data Protection Board; the detailed report is due within 72 hours of finding it. City managers log and update breaches."
        right={role === "manager" && <Button small tone={adding ? "secondary" : "danger"} onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "Log a breach"}</Button>}>
        {adding && (
          <div className="mb-4 grid gap-2 rounded-xl border border-red/40 p-3 sm:grid-cols-2">
            <textarea className={`${field} min-h-16 py-2 sm:col-span-2`} placeholder="What happened" value={f.what} onChange={(ev) => setF({ ...f, what: ev.target.value })} />
            <input className={field} placeholder="Which data (names, phones, prescriptions…)" value={f.data} onChange={(ev) => setF({ ...f, data: ev.target.value })} />
            <input className={field} inputMode="numeric" placeholder="People affected (estimate)" value={f.people} onChange={(ev) => setF({ ...f, people: ev.target.value.replace(/\D/g, "") })} />
            <label className="text-sm text-ink-2">Found at <input type="datetime-local" className={`${field} h-9`} value={f.foundAt} onChange={(ev) => setF({ ...f, foundAt: ev.target.value })} /></label>
            <Button onClick={() => void add()}>Save</Button>
            <Err e={e} />
          </div>
        )}
        <Err e={err} />
        {!d ? <Wait /> : <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Pills label="Show" value={show} set={setShow} options={[["open", "Open", base.filter((b) => !b.closedAt).length], ["late", "Board report overdue", base.filter(late).length], ["untold", "People not told", base.filter((b) => !b.peopleAt && !b.closedAt).length], ["closed", "Closed", base.filter((b) => b.closedAt).length], ["all", "All", base.length]]} />
            <Search value={s} set={setS} placeholder="What, data, notes" width="w-48" />
            <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="people">Most people first</option></select>
          </div>
          {shown.length === 0 ? <p className="text-sm text-muted">{items.length ? "No breach matches these filters." : "No breaches logged."}</p> : shown.map((b) => <BreachItem key={b.id} b={b} canEdit={role === "manager"} done={reload} />)}
        </>}
      </Box>
    </div>
  );
}

function BreachItem({ b, canEdit, done }: { b: BreachRow; canEdit: boolean; done: () => void }) {
  const [note, setNote] = useState("");
  const [e, setE] = useState("");
  const due = b.foundAt + 72 * 3600e3;
  const hrs = Math.round((due - Date.now()) / 3600e3);
  const step = async (s: string) => { const r = await act({ action: "breach_step", id: b.id, step: s, note }); if (r) setE(r); else { setNote(""); done(); } };
  return (
    <div className="mb-3 rounded-xl border border-line p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2"><b>Found {when(b.foundAt)}</b><span className="text-muted">logged by {b.by} · about {b.people} people</span>
        {b.closedAt ? <Chip tone="green">Closed</Chip> : b.boardAt ? <Chip tone="amber">Reported, open</Chip> : <Chip tone="red">{hrs >= 0 ? `Report to the Board within ${hrs} h` : `Board report ${-hrs} h overdue`}</Chip>}</p>
      <p className="mt-1">{b.what}</p>
      <p className="t-caption text-ink-2">Data: {b.data}</p>
      <p className="t-caption mt-1 text-ink-2">{b.peopleAt ? `People told ${when(b.peopleAt)} (${b.peopleBy})` : "People not told yet"} · {b.boardAt ? `Board report ${when(b.boardAt)} (${b.boardBy})` : "Board not told yet"}</p>
      {b.notes.map((n, i) => <p key={i} className="t-caption text-muted">{when(n.at)} {n.by}: {n.text}</p>)}
      {canEdit && !b.closedAt && (
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${field} h-8 min-w-0 flex-1`} placeholder="Note (what was done)" value={note} onChange={(ev) => setNote(ev.target.value)} />
          <Button small tone="secondary" onClick={() => void step("note")}>Add note</Button>
          {!b.peopleAt && <Button small tone="secondary" onClick={() => void step("people")}>People told</Button>}
          {!b.boardAt && <Button small onClick={() => void step("board")}>Reported to the Board</Button>}
          {b.boardAt && <Button small tone="secondary" onClick={() => void step("close")}>Close</Button>}
          <Err e={e} />
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ rider concerns
type Con = { id: string; at: number; phone: string; name: string; kind: string; text: string; orderId?: string; status: string; dueAt: number; reply?: string; closedAt?: number; closedBy?: string };
function Concerns({ role }: { role: string }) {
  const { d, err, reload } = useView<{ items: Con[]; kinds: Record<string, string> }>("view=concerns");
  const [show, setShow] = useUrlState("show", "open");
  const [kind, setKind] = useUrlState("kind", "");
  const [rider, setRider] = useUrlState("rider", "");
  const [s, setS] = useUrlState("s", "");
  const [sort, setSort] = useUrlState("sort", "due");
  const items = d?.items ?? [];
  const over = (c: Con) => c.status === "open" && c.dueAt < Date.now();
  const base = items.filter((c) => (!kind || c.kind === kind) && (!rider || c.name === rider) && textMatch(s, c.text, c.name, c.phone, c.orderId, c.reply, c.closedBy));
  const shown = base.filter((c) => show === "all" || (show === "overdue" ? over(c) : show === "open" ? c.status === "open" : c.status !== "open")).sort(sortBy(sort));
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Open", items.filter((c) => c.status === "open").length, items.some((c) => c.status === "open")], ["Overdue", items.filter(over).length, items.some(over)], ["Answered", items.filter((c) => c.status !== "open").length], ["Average time to answer", answerDays(items)], ["Riders who raised one", new Set(items.map((c) => c.name + c.phone)).size], ["About safety or harassment", items.filter((c) => /safety|harass/i.test(c.kind)).length, items.some((c) => c.status === "open" && /safety|harass/i.test(c.kind))]]} />}
      <Box title="Rider concerns" note="Pay, blocking, safety, harassment or app problems riders raise from the rider app. Each gets a written answer the rider sees in the app; the target time is in Settings.">
        <Err e={err} />
        {!d ? <Wait /> : <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Pills label="Status" value={show} set={setShow} options={[["open", "Open", base.filter((c) => c.status === "open").length], ["overdue", "Overdue", base.filter(over).length], ["answered", "Answered", base.filter((c) => c.status !== "open").length], ["all", "All", base.length]]} />
            <Search value={s} set={setS} placeholder="Words, rider, order" width="w-48" />
            <Sel label="Kind" all="Any concern" value={kind} set={setKind} options={countBy(items, (c) => c.kind, (k) => d.kinds[k] ?? k)} />
            <Sel label="Rider" all="Any rider" value={rider} set={setRider} options={countBy(items, (c) => c.name)} />
            <SortSel v={sort} set={setSort} />
          </div>
          {shown.length === 0 ? <p className="text-sm text-muted">{items.length ? "No concern matches these filters." : "No concerns raised."}</p> : shown.map((c) => <ConcernItem key={c.id} c={c} kinds={d.kinds} canAnswer={role !== "support"} done={reload} />)}
        </>}
      </Box>
    </div>
  );
}

function ConcernItem({ c, kinds, canAnswer, done }: { c: Con; kinds: Record<string, string>; canAnswer: boolean; done: () => void }) {
  const [reply, setReply] = useState("");
  const [e, setE] = useState("");
  return (
    <div className="mb-3 rounded-xl border border-line p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2"><b>{kinds[c.kind] ?? c.kind}</b><span className="text-muted">{c.name} {c.phone} · {when(c.at)}{c.orderId ? ` · order #${c.orderId}` : ""}</span>{c.status === "open" ? <Chip tone={c.dueAt < Date.now() ? "red" : "amber"}>{left(c.dueAt)}</Chip> : <Chip tone="green">Answered</Chip>}</p>
      <p className="mt-1 whitespace-pre-wrap">{c.text}</p>
      {c.reply && <p className="t-caption mt-1 text-ink-2">Answer ({c.closedBy}): {c.reply}</p>}
      {c.status === "open" && canAnswer && (
        <div className="mt-2 flex gap-2">
          <input className={`${field} h-8 min-w-0 flex-1`} placeholder="Answer the rider will see" value={reply} onChange={(ev) => setReply(ev.target.value)} />
          <Button small onClick={async () => { const r = await act({ action: "concern_resolve", id: c.id, reply }); if (r) setE(r); else done(); }}>Send answer</Button>
        </div>
      )}
      <Err e={e} />
    </div>
  );
}

// ------------------------------------------------------------------ welfare fee
type Wel = { riders: { name: string; phone: string; trips: number; payout: number; fee: number }[]; trips: number; payout: number; fee: number; perTrip: number; pct: number };
function Welfare() {
  const quarter = (back: number) => {
    const d = new Date(Date.now() + 5.5 * 3600e3);
    let y = d.getUTCFullYear(), qs = Math.floor(d.getUTCMonth() / 3) * 3 - back * 3;
    while (qs < 0) { qs += 12; y -= 1; }
    const from = `${y}-${String(qs + 1).padStart(2, "0")}-01`;
    const end = new Date(Date.UTC(y, qs + 3, 1) - 864e5).toISOString().slice(0, 10);
    return { from, to: back ? end : iso(Date.now()) };
  };
  const [p, setP] = useUrlState("period", "this");
  const [r, setR] = useUrlState("dates", quarter(0));
  const [s, setS] = useUrlState("s", "");
  const q = `view=welfare&from=${r.from}&to=${r.to}`;
  const { d, err } = useView<Wel>(q);
  const pick = (k: string) => { setP(k); if (k === "this") setR(quarter(0)); if (k === "last") setR(quarter(1)); };
  const rows = (d?.riders ?? []).filter((x) => textMatch(s, x.name, x.phone));
  type W = Wel["riders"][number];
  const cols: Col<W>[] = [
    { key: "name", label: "Rider", sort: (x) => x.name, csv: (x) => `${x.name} ${x.phone}`, render: (x) => <span>{x.name} <span className="text-muted">{x.phone}</span></span> },
    { key: "trips", label: "Delivered trips", sort: (x) => x.trips, render: (x) => x.trips },
    { key: "payout", label: "Payout", sort: (x) => x.payout, render: (x) => inr(x.payout) },
    { key: "fee", label: "Welfare fee", sort: (x) => x.fee, render: (x) => `₹${x.fee}` },
    { key: "share", label: "Share of trips", sort: (x) => x.trips, csv: (x) => (d?.trips ? Math.round((x.trips / d.trips) * 100) : ""), render: (x) => (d?.trips ? `${Math.round((x.trips / d.trips) * 100)}%` : "–") },
  ];
  return (
    <div className="space-y-4">
      {d && <Tiles items={[["Delivered trips", d.trips], ["Riders", d.riders.length], ["Payout", inr(d.payout)], ["Trip rate", inr(d.perTrip)], ["Fee rate", `${d.pct}%`], ["Welfare fee", `₹${d.fee.toLocaleString("en-IN")}`]]} />}
      <Box title="Rider welfare fee (Karnataka)" note="Delivered trips per rider and the welfare fee on their payout, for the quarterly self-declaration. Payout is worked out from the trip rate in Settings until MedMate pays riders through the system; confirm the notified fee rate before filing. The download (logged) includes a total row for filing."
        right={<><Pills label="Quarter" value={p} set={pick} options={[["this", "This quarter"], ["last", "Last quarter"], ["custom", "Choose dates"]]} />{p === "custom" && <Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} />}<a className="t-btn-s text-green underline" href={`/api/tower/compliance?${q}&format=csv`}>Download for filing (CSV)</a></>}>
        <Err e={err} />
        {!d ? <Wait /> : <>
          <p className="t-caption mb-2 text-muted">{r.from} to {r.to}</p>
          <div className="mb-3"><Search value={s} set={setS} placeholder="Rider" width="w-48" /></div>
          <DataTable rows={rows} cols={cols} rowKey={(x) => x.phone + x.name} initialSort={["trips", "desc"]} noCsv empty="No delivered trips in these dates." footer={rows.length ? `${rows.reduce((t, x) => t + x.trips, 0)} trips · payout ${inr(rows.reduce((t, x) => t + x.payout, 0))} · fee ₹${rows.reduce((t, x) => t + x.fee, 0)}` : undefined} />
        </>}
      </Box>
    </div>
  );
}
