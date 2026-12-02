"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";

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
  const [sub, setSub] = useState<Sub>("h1");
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

// ------------------------------------------------------------------ H1 register
type H1Row = { at: number; orderId: string; pharmacy: string; patient: string; phone: string; prescriber: { name: string; reg: string } | null; rxDate: string | null; checkedBy: string | null; items: { name: string; qty: number; batch: string | null; exp: string | null }[]; dispensedBy: string };
function H1() {
  const [r, setR] = useState({ from: iso(Date.now() - 6 * 864e5), to: iso(Date.now()) });
  const q = `view=h1&from=${r.from}&to=${r.to}`;
  const { d, err } = useView<{ rows: H1Row[] }>(q);
  const gaps = d?.rows.filter((x) => !x.prescriber || x.items.some((i) => !i.batch)).length ?? 0;
  return (
    <Box title="Schedule H1 register" note="Every supply of a Schedule H1 medicine: patient, prescriber, medicine, quantity and batch. Kept for three years, separately from customer accounts. The download has full names and addresses for the Drugs Inspector."
      right={<><Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} /><a className="t-btn-s text-green underline" href={`/api/tower/compliance?${q}&format=csv`}>Download CSV</a></>}>
      <Err e={err} />
      {gaps > 0 && <p className="t-caption mb-2 rounded-lg bg-red-bg px-3 py-2 text-red">{gaps} {gaps === 1 ? "entry is" : "entries are"} missing the prescriber or a batch number (usually orders from pharmacies not on the dashboard). Complete them from the pharmacy's paper register.</p>}
      {!d ? <p className="text-sm text-muted">Loading…</p> : d.rows.length === 0 ? <p className="text-sm text-muted">No Schedule H1 supplies in these dates.</p> : (
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="t-caption text-muted"><tr><th className="py-1 pr-3">When</th><th className="pr-3">Order</th><th className="pr-3">Patient</th><th className="pr-3">Prescriber</th><th className="pr-3">Medicine · qty · batch</th><th>Dispensed by</th></tr></thead>
          <tbody className="divide-y divide-line">{d.rows.map((x) => (
            <tr key={x.orderId + x.pharmacy} className="align-top">
              <td className="py-1.5 pr-3 whitespace-nowrap">{when(x.at)}</td>
              <td className="pr-3">#{x.orderId}<br /><span className="t-caption text-muted">{x.pharmacy}</span></td>
              <td className="pr-3">{x.patient}<br /><span className="t-caption text-muted">{x.phone}</span></td>
              <td className="pr-3">{x.prescriber ? <>{x.prescriber.name}<br /><span className="t-caption text-muted">Reg. {x.prescriber.reg}{x.rxDate ? ` · Rx ${x.rxDate}` : ""}</span></> : <Chip tone="red">Not recorded</Chip>}</td>
              <td className="pr-3">{x.items.map((i, k) => <p key={k}>{i.name} × {i.qty} · {i.batch ? `${i.batch} (exp ${i.exp})` : <b className="text-red">no batch</b>}</p>)}</td>
              <td>{x.dispensedBy}{x.checkedBy && <><br /><span className="t-caption text-muted">Rx checked by {x.checkedBy}</span></>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Box>
  );
}

// ------------------------------------------------------------------ recall
type Hit = { orderId: string; at: number; pharmacy: string; product: string; qty: number; batch: string; exp: string; customer: string; phone: string; delivered: boolean };
function Recall({ role }: { role: string }) {
  const [batch, setBatch] = useState("");
  const [q, setQ] = useState<string | null>(null);
  const { d, err } = useView<{ hits: Hit[] }>(q);
  return (
    <Box title="Batch recall" note="When a manufacturer or the regulator recalls a batch: every order that received it, from the batch numbers pharmacies scan at packing. Orders from pharmacies not on the dashboard have no batch on record.">
      <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (batch.trim()) setQ(`view=recall&batch=${encodeURIComponent(batch.trim())}`); }}>
        <input className={`${field} h-9 w-56 uppercase`} placeholder="Batch number" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Batch number" />
        <Button type="submit" disabled={!batch.trim()}>Find orders</Button>
        {d && d.hits.length > 0 && role === "manager" && <a className="t-btn-s self-center text-green underline" href={`/api/tower/compliance?${q}&format=csv`}>Download with phone numbers</a>}
      </form>
      <Err e={err} />
      {d && (d.hits.length === 0 ? <p className="text-sm text-muted">No order received this batch.</p> : (
        <>
          <p className="mb-2 text-sm"><b>{d.hits.length}</b> {d.hits.length === 1 ? "order" : "orders"} · {d.hits.filter((h) => h.delivered).length} delivered. Call each customer, stop taking the batch from shelves, and log the calls as notes on the orders.</p>
          <ul className="divide-y divide-line text-sm">{d.hits.map((h, i) => <li key={i} className="flex flex-wrap gap-x-3 py-1.5"><b>#{h.orderId}</b><span>{date(h.at)}</span><span>{h.product} × {h.qty}</span><span className="text-muted">exp {h.exp}</span><span>{h.pharmacy}</span><span>{h.customer} {h.phone}</span>{h.delivered ? <Chip>Delivered</Chip> : <Chip tone="amber">Not delivered yet: stop it</Chip>}</li>)}</ul>
        </>
      ))}
    </Box>
  );
}

// ------------------------------------------------------------------ cold chain
type ColdOrder = { orderId: string; at: number; pharmacy: string; breach: boolean; readings: { at: number; temp: number; where: string; by: string; box?: string }[] };
function Cold() {
  const [r, setR] = useState({ from: iso(Date.now() - 6 * 864e5), to: iso(Date.now()) });
  const { d, err } = useView<{ orders: ColdOrder[] }>(`view=cold&from=${r.from}&to=${r.to}`);
  return (
    <Box title="Cold-chain log" note="Temperatures for every cold-chain parcel: at packing (required, 2–8 °C), from box loggers if fitted, and at hand-over to the customer. Any reading outside 2–8 °C shows on the Problems queue at once (E17)." right={<Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} />}>
      <Err e={err} />
      {!d ? <p className="text-sm text-muted">Loading…</p> : d.orders.length === 0 ? <p className="text-sm text-muted">No cold-chain parcels with readings in these dates.</p> : (
        <ul className="divide-y divide-line text-sm">{d.orders.map((o) => (
          <li key={o.orderId} className="py-2">
            <p className="flex flex-wrap items-center gap-2"><b>#{o.orderId}</b><span className="text-muted">{when(o.at)} · {o.pharmacy}</span>{o.breach ? <Chip tone="red">Outside 2–8 °C</Chip> : <Chip tone="green">In range</Chip>}</p>
            <p className="t-caption mt-0.5 text-ink-2">{o.readings.map((x) => `${x.temp}°C ${x.where} ${clock(x.at)}${x.box ? ` (box ${x.box})` : ""}`).join(" → ")}</p>
          </li>
        ))}</ul>
      )}
    </Box>
  );
}

// ------------------------------------------------------------------ privacy requests
type Prq = { id: string; key: string; at: number; phone: string; kind: string; text: string; status: string; dueAt: number; reply?: string; closedAt?: number; closedBy?: string };
function Privacy({ role }: { role: string }) {
  const { d, err, reload } = useView<{ items: Prq[]; kinds: Record<string, string>; inactive: number; inactiveYears: number }>("view=privacy");
  const open = d?.items.filter((x) => x.status === "open") ?? [];
  return (
    <Box title="Customer privacy requests and complaints" note="Requests customers raise from Account → Privacy (see, correct or erase their data, withdraw a consent, nominate someone) and complaints. The law allows at most 90 days; Settings sets our target. Proof of each customer's consent choices is kept automatically.">
      <Err e={err} />
      {d && <p className="t-caption mb-3 rounded-lg bg-mint-50 px-3 py-2">{d.inactive} {d.inactive === 1 ? "account has" : "accounts have"} not been used for {d.inactiveYears}+ years. Under the retention policy, tell them and erase after 48 hours unless they sign in (do this by request until it is automated).</p>}
      {!d ? <p className="text-sm text-muted">Loading…</p> : d.items.length === 0 ? <p className="text-sm text-muted">No requests yet.</p> : (
        <div className="space-y-3">
          {open.length > 0 && <p className="text-sm font-bold">{open.length} open</p>}
          {d.items.map((x) => <PrivacyItem key={x.id} x={x} kinds={d.kinds} canAnswer={role === "manager"} done={reload} />)}
        </div>
      )}
    </Box>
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
  const add = async () => {
    const r = await act({ action: "breach_log", what: f.what, data: f.data, people: Number(f.people) || 0, foundAt: f.foundAt ? Date.parse(f.foundAt) : Date.now() });
    if (r) setE(r); else { setF({ what: "", data: "", people: "", foundAt: "" }); setAdding(false); setE(""); reload(); }
  };
  return (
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
      {!d ? <p className="text-sm text-muted">Loading…</p> : d.items.length === 0 ? <p className="text-sm text-muted">No breaches logged.</p> : d.items.map((b) => <BreachItem key={b.id} b={b} canEdit={role === "manager"} done={reload} />)}
    </Box>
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
  return (
    <Box title="Rider concerns" note="Pay, blocking, safety, harassment or app problems riders raise from the rider app. Each gets a written answer the rider sees in the app; the target time is in Settings.">
      <Err e={err} />
      {!d ? <p className="text-sm text-muted">Loading…</p> : d.items.length === 0 ? <p className="text-sm text-muted">No concerns raised.</p> : d.items.map((c) => <ConcernItem key={c.id} c={c} kinds={d.kinds} canAnswer={role !== "support"} done={reload} />)}
    </Box>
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
  const q0 = () => { const d = new Date(Date.now() + 5.5 * 3600e3); const qs = Math.floor(d.getUTCMonth() / 3) * 3; return `${d.getUTCFullYear()}-${String(qs + 1).padStart(2, "0")}-01`; };
  const [r, setR] = useState({ from: q0(), to: iso(Date.now()) });
  const q = `view=welfare&from=${r.from}&to=${r.to}`;
  const { d, err } = useView<Wel>(q);
  return (
    <Box title="Rider welfare fee (Karnataka)" note="Delivered trips per rider and the welfare fee on their payout, for the quarterly self-declaration. Payout is worked out from the trip rate in Settings until MedMate pays riders through the system; confirm the notified fee rate before filing."
      right={<><Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} /><a className="t-btn-s text-green underline" href={`/api/tower/compliance?${q}&format=csv`}>Download CSV</a></>}>
      <Err e={err} />
      {!d ? <p className="text-sm text-muted">Loading…</p> : (
        <>
          <p className="mb-2 text-sm"><b>{d.trips}</b> trips · payout <b>{inr(d.payout)}</b> at {inr(d.perTrip)} a trip · welfare fee <b>₹{d.fee.toLocaleString("en-IN")}</b> at {d.pct}%</p>
          {d.riders.length === 0 ? <p className="text-sm text-muted">No delivered trips in these dates.</p> : (
            <table className="w-full text-left text-sm"><thead className="t-caption text-muted"><tr><th className="py-1">Rider</th><th>Trips</th><th>Payout</th><th>Fee</th></tr></thead>
              <tbody className="divide-y divide-line">{d.riders.map((x) => <tr key={x.phone + x.name}><td className="py-1">{x.name} <span className="text-muted">{x.phone}</span></td><td>{x.trips}</td><td>{inr(x.payout)}</td><td>₹{x.fee}</td></tr>)}</tbody></table>
          )}
        </>
      )}
    </Box>
  );
}

