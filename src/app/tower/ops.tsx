"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";

/**
 * Operations (Tier 2): automatic dispatch, delivery times learned from real orders, pharmacy stock, the customer
 * message outbox, refunds and cash reconciliation, pharmacy partner records with scorecards and payouts, rider
 * records with earnings and hours, and fraud checks. Support sees everything and changes nothing.
 */
type Sub = "dispatch" | "eta" | "stock" | "outbox" | "payments" | "partners" | "riders" | "fraud";
const SUBS: [Sub, string, boolean][] = [["dispatch", "Dispatch", false], ["eta", "Delivery times", false], ["stock", "Pharmacy stock", false], ["outbox", "Customer messages", false], ["payments", "Refunds and cash", true], ["partners", "Pharmacy partners", true], ["riders", "Rider records", true], ["fraud", "Fraud checks", true]];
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
    {note && <p className="t-caption mb-3 text-muted">{note}</p>}
    {children}
  </section>
);
export const Err = ({ e }: { e: string }) => (e ? <p className="t-caption font-bold text-red" role="alert">{e}</p> : null);
export const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="text-left text-ink-2">{head.map((h) => <th key={h} className="whitespace-nowrap border-b border-line px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className="px-2 py-1.5 align-top">{c}</td>)}</tr>)}</tbody>
  </table></div>
);
function Range({ from, to, set }: { from: string; to: string; set: (f: string, t: string) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <input type="date" className={`${field} h-8`} value={from} max={to} onChange={(e) => set(e.target.value, to)} aria-label="From" />
      to <input type="date" className={`${field} h-8`} value={to} min={from} max={iso(Date.now())} onChange={(e) => set(from, e.target.value)} aria-label="To" />
    </span>
  );
}
export function useRange(days: number) {
  const [r, setR] = useState({ from: iso(Date.now() - days * 864e5), to: iso(Date.now()) });
  return { ...r, q: `from=${r.from}&to=${r.to}`, el: <Range from={r.from} to={r.to} set={(from, to) => setR({ from, to })} /> };
}
export const Alerts = ({ list }: { list: { level: "red" | "amber"; text: string }[] }) => (list.length ? <span className="flex flex-wrap gap-1">{list.map((a) => <Chip key={a.text} tone={a.level}>{a.text}</Chip>)}</span> : <Chip tone="green">Papers in order</Chip>);

export function Operations({ role }: { role: string }) {
  const [sub, setSub] = useState<Sub>("dispatch");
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
  useEffect(() => { const t = setInterval(reload, 10000); return () => clearInterval(t); }, [reload]);
  if (!d) return <Err e={err} />;
  return (
    <div className="space-y-4">
      <Box title="Orders waiting for a rider" note={d.ops.autoDispatch ? `Each packed order is offered to the best rider for ${d.ops.offerSec} s (nearest, least busy, or already collecting nearby within ${d.ops.groupKm} km), up to ${d.ops.tries} riders, then to everyone on duty. Change this in Settings.` : "Automatic dispatch is off (Settings): every packed order is shown to every rider on duty."}>
        <Err e={msg} />
        {d.waiting.length === 0 ? <p className="t-caption text-muted">No packed order is waiting for a rider.</p> : (
          <Table head={["Order", "Pharmacy", "Now", "Tried", ""]} rows={d.waiting.map((w: Any) => [
            <span key="i" className="font-semibold">#{w.id}<span className="t-caption block text-muted">placed {clock(w.at)}{w.pay === "cod" ? " · cash" : ""}</span></span>,
            w.pharmacy,
            !w.dispatch ? <Chip>Waiting for the first offer</Chip> : w.dispatch.open ? <Chip tone="amber">Open to all riders</Chip> : <span>Offered to <b>{w.dispatch.name}</b> · {w.dispatch.km} km{w.dispatch.grouped ? ` · grouped with #${w.dispatch.grouped}` : ""} · {w.secondsLeft}s left</span>,
            w.dispatch?.tried?.length ?? 0,
            role !== "support" && !w.dispatch?.open ? <Button small tone="secondary" onClick={async () => { const r = await opsAct({ action: "open_all", ref: w.ref, orderId: w.id }); setMsg(r.error ?? ""); reload(); }}>Offer to all now</Button> : null,
          ])} />
        )}
      </Box>
      <Box title="Riders on duty" note="A rider without a recent location can't be chosen automatically; they still see trips opened to everyone.">
        {d.riders.length === 0 ? <p className="t-caption text-muted">No rider is on duty.</p> : (
          <Table head={["Rider", "Phone", "Last seen", "Location", "Trips now"]} rows={d.riders.map((r: Any) => [r.name, `••••${r.phone}`, r.seenMinAgo === null ? "–" : `${r.seenMinAgo} min ago`, r.located ? "Yes" : <Chip tone="amber">No location</Chip>, r.trips.length ? r.trips.map((t: string) => `#${t}`).join(", ") : "Free"])} />
        )}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ delivery times
function Eta({ role }: { role: string }) {
  const { d, err, reload } = useOps("view=eta");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  useEffect(() => { if (d) setEdit(Object.fromEntries(Object.entries(d.applied.times).map(([k, v]) => [k, String(v)]))); }, [d]);
  if (!d) return <Err e={err} />;
  const all = (ph: string) => d.stats.find((s: Any) => s.ph === ph && s.part === "all");
  const canApply = role === "manager";
  return (
    <div className="space-y-4">
      <Box title="Rain mode" right={role === "manager" || role === "lead" ? <Button small tone={d.rain ? "danger" : "secondary"} onClick={async () => { const r = await opsAct({ action: "rain", on: !d.rain }); setMsg(r.error ?? ""); reload(); }}>{d.rain ? "Turn rain mode off" : "Turn rain mode on"}</Button> : null}
        note={d.rain ? `On: every new order is promised ${d.rainExtraMin} extra minutes.` : `Off. Turn it on when it rains; new orders are then promised ${d.rainExtraMin} extra minutes (Settings). No weather feed is connected yet, so this is a manual switch.`}>
        <Err e={msg} />
      </Box>
      <Box title="Promised times per pharmacy" note="Learned from orders delivered in the last 4 weeks. Suggested = the time 80% of orders made it in, rounded up to 5 minutes (needs at least 10 orders). A city manager applies it; the customer app then promises that time.">
        <Table head={["Pharmacy", "Orders", "Hand-over", "Ride per km", "Median", "80% within", "Promised", "On time", "Suggested", "Promise now"]} rows={d.base.map((p: Any) => {
          const s = all(p.id);
          return [p.name, s?.n ?? 0, s?.handoverMin != null ? `${s.handoverMin} min` : "–", s?.minPerKm != null ? `${s.minPerKm} min` : "–", s?.medianMin != null ? `${s.medianMin} min` : "–", s?.p80Min != null ? `${s.p80Min} min` : "–",
            s?.promisedMin != null ? `${s.promisedMin} min` : "–", s?.onTimePct != null ? <Chip key="o" tone={s.onTimePct >= 90 ? "green" : s.onTimePct >= 75 ? "amber" : "red"}>{s.onTimePct}%</Chip> : "–",
            s?.suggested ? <button key="s" type="button" disabled={!canApply} className="font-semibold text-green-700 underline disabled:no-underline" onClick={() => setEdit({ ...edit, [p.id]: String(s.suggested) })}>{s.suggested} min</button> : <span className="text-muted">too few orders</span>,
            <input key="e" disabled={!canApply} className={`${field} h-8 w-20`} inputMode="numeric" placeholder={`${p.eta}`} value={edit[p.id] ?? ""} onChange={(e) => setEdit({ ...edit, [p.id]: e.target.value.replace(/\D/g, "").slice(0, 3) })} aria-label={`Promised minutes for ${p.name}`} />];
        })} />
        {canApply && <div className="mt-3 flex flex-wrap items-center gap-2"><Button onClick={async () => { const times = Object.fromEntries(Object.entries(edit).filter(([, v]) => v).map(([k, v]) => [k, Number(v)])); const r = await opsAct({ action: "eta_apply", times }); setMsg(r.error ?? "Saved: new orders use these times"); reload(); }}>Apply promised times</Button><span className="t-caption text-muted">Empty = the catalogue time (shown faint).{d.applied.at ? ` Last applied by ${d.applied.by}, ${when(d.applied.at)}.` : ""}</span></div>}
      </Box>
      <Box title="By part of the day" note="Where a pharmacy is much slower at one time of day, staff it better then, or ask the pharmacy.">
        <Table head={["Pharmacy", ...d.parts.map((p: Any) => `${p.k[0].toUpperCase()}${p.k.slice(1)} (${p.label})`)]} rows={d.base.map((p: Any) => [p.name, ...d.parts.map((part: Any) => { const s = d.stats.find((x: Any) => x.ph === p.id && x.part === part.k); return s ? `${s.medianMin} min median · ${s.n} orders` : "–"; })])} />
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ stock
export function Stock({ role }: { role: string }) {
  const [ph, setPh] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const { d, err, reload } = useOps(`view=stock&ph=${ph}&q=${encodeURIComponent(q)}`);
  if (!d) return <Err e={err} />;
  const can = role !== "support";
  const mark = async (id: string, out: boolean) => { const r = await opsAct({ action: "stock_mark", ph, id, out }); setMsg(r.error ?? (out ? "Marked out of stock" : "Back in stock")); reload(); };
  return (
    <div className="space-y-4">
      <Box title="Out of stock by pharmacy" note="Customers aren't offered an item from a pharmacy that is out of it, so fewer orders hit 'an item is short'. Pharmacies mark items on their dashboard, report them short on an order, or upload a stock file; MedMate staff can do it for them here.">
        <div className="flex flex-wrap gap-2">{d.pharmacies.map((p: Any) => <button key={p.id} type="button" onClick={() => { setPh(p.id); setQ(""); }} className={`rounded-xl px-3 py-2 text-left text-sm ring-1 ${ph === p.id ? "bg-forest text-white ring-forest" : "bg-surface ring-line"}`}><b>{p.name}</b><span className="block text-xs opacity-80">{p.out} out of stock{p.onDashboard ? "" : " · not on dashboard"}</span></button>)}</div>
      </Box>
      {ph && (
        <Box title={d.pharmacies.find((p: Any) => p.id === ph)?.name ?? ""} note={d.importedAt ? `Last stock file: ${when(d.importedAt)}` : "No stock file uploaded yet."}>
          <Err e={msg} />
          {can && <div className="mb-3 flex flex-wrap items-center gap-2">
            <input className={`${field} w-72`} placeholder="Search a medicine" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search medicines" />
            <label className="t-caption flex items-center gap-2">Stock file (CSV: name or code, quantity) <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const r = await opsAct({ action: "stock_file", ph, text: await f.text() }); setMsg(r.error ?? `Read: ${r.data.out} out, ${r.data.back} back in${r.data.unknownCount ? `, ${r.data.unknownCount} not recognised` : ""}`); reload(); }} /></label>
          </div>}
          {d.found.length > 0 && <Table head={["Medicine", ""]} rows={d.found.map((p: Any) => [p.name, <Button key="b" small tone={p.out ? "secondary" : "danger"} onClick={() => mark(p.id, !p.out)}>{p.out ? "Back in stock" : "Out of stock"}</Button>])} />}
          {d.out.length === 0 ? <p className="t-caption mt-2 text-muted">Nothing marked out of stock.</p> : (
            <Table head={["Out of stock", "How", "By", "Since", ""]} rows={d.out.map((x: Any) => [x.name, x.how === "short" ? "Short on an order" : x.how === "file" ? "Stock file" : "Marked", x.by, date(x.at), can ? <Button key="b" small tone="secondary" onClick={() => mark(x.id, false)}>Back in stock</Button> : null])} />
          )}
        </Box>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ customer messages
function Outbox({ role }: { role: string }) {
  const r = useRange(2);
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState("");
  const { d, err, reload } = useOps(`view=outbox&${r.q}${status ? `&status=${status}` : ""}`);
  const CH = { whatsapp: "WhatsApp", sms: "SMS", test: "Test mode" } as Record<string, string>;
  return (
    <Box title="Messages to customers" right={<>{r.el}<select className={`${field} h-8`} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All</option><option value="sent">Sent</option><option value="failed">Failed</option><option value="test">Test mode</option></select></>}
      note={d ? (d.channel === "test" ? "Test mode: no WhatsApp or SMS provider is set up, so nothing leaves MedMate. These are the messages customers would get. Set WHATSAPP_TOKEN and WHATSAPP_PHONE_ID (or the TWILIO_* settings) to send for real." : `Sending by ${CH[d.channel]}. Failed messages can be sent again.`) : undefined}>
      <Err e={err || msg} />
      {d && (d.items.length === 0 ? <p className="t-caption text-muted">No messages in this period.</p> : (
        <Table head={["When", "To", "Order", "Message", "Status", ""]} rows={d.items.map((m: Any) => [when(m.at), m.phone, m.orderId ? `#${m.orderId}` : "–", <span key="t" className="block max-w-md">{m.text}</span>,
          <Chip key="s" tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "plain"}>{m.status === "test" ? "Test mode" : m.status === "sent" ? `Sent · ${CH[m.channel]}` : `Failed${m.error ? `: ${m.error}` : ""}`}</Chip>,
          m.status === "failed" && (role === "manager" || role === "lead") ? <Button key="r" small tone="secondary" onClick={async () => { const x = await opsAct({ action: "resend", id: m.id }); setMsg(x.error ?? ""); reload(); }}>Send again</Button> : null])} />
      ))}
    </Box>
  );
}

// ------------------------------------------------------------------ refunds and cash
function Payments({ role }: { role: string }) {
  const r = useRange(7);
  const { d, err, reload } = useOps(`view=payments&${r.q}`);
  return (
    <div className="space-y-4">
      <Box title="Refunds" right={r.el} note="Refunds from support cases. MedMate Money refunds are paid at once; UPI and bank refunds stay 'to pay' until Finance records the bank reference (UTR). The customer is told at each step.">
        <Err e={err} />
        {d && (d.refunds.length === 0 ? <p className="t-caption text-muted">No refunds in this period.</p> : (
          <Table head={["When", "Customer", "Order", "Amount", "To", "Approved", "Status"]} rows={d.refunds.map((x: Any) => [when(x.at), x.phone, x.orderId ? `#${x.orderId}` : "–", inr(x.amount), x.method === "wallet" ? "MedMate Money" : x.method === "upi" ? "UPI" : "Bank",
            x.approvedBy, x.status === "to_pay" ? <RefundPay key="p" x={x} can={role === "manager" || role === "lead"} done={reload} /> : <Chip key="s" tone={x.status === "paid" ? "green" : "red"}>{x.status === "paid" ? `Paid${x.utr ? ` · ${x.utr}` : ""}` : "Failed"}</Chip>])} />
        ))}
      </Box>
      {d && (
        <Box title="Cash and payments check" note="Cash riders collected against cash they handed in, per day. A gap that stays open is cash still with the rider. Prepaid orders without a payment reference may not have been paid.">
          <dl className="mb-3 flex flex-wrap gap-2 text-sm">{[["Cash orders", `${d.money.cod} · ${inr(d.money.codValue)}`], ["Prepaid orders", `${d.money.prepaid} · ${inr(d.money.prepaidValue)}`], ["Prepaid, no payment reference", d.money.unpaid.length]].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-1.5"><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
          {d.money.riders.length === 0 ? <p className="t-caption text-muted">No cash collected in this period.</p> : (
            <Table head={["Rider", "Collected", "Handed in", "Still with rider", "By day"]} rows={d.money.riders.map((x: Any) => [`${x.name} (${x.phone})`, inr(x.collected), inr(x.deposited), x.gap > 0 ? <Chip key="g" tone="amber">{inr(x.gap)}</Chip> : "–", <span key="d" className="t-caption">{x.days.map((y: Any) => `${y.date.slice(5)}: ${inr(y.collected)} in, ${inr(y.deposited)} handed`).join(" · ")}</span>])} />
          )}
          {d.money.unpaid.length > 0 && <p className="t-caption mt-2 text-gold-ink">Check with the payment provider: {d.money.unpaid.slice(0, 20).map((u: Any) => `#${u.id} (${inr(u.total)})`).join(", ")}</p>}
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
  const [month, setMonth] = useState(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7));
  const { d, err, reload } = useOps(`view=partners&month=${month}`);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <Box title="Scorecard and payout" right={<input type="month" className={`${field} h-8`} value={month} max={new Date().toISOString().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />}
        note="Offers answered, speed, misses and shorts for the month, and what MedMate owes each pharmacy: delivered items less commission. A pharmacy whose drug licence has expired is closed for orders until its record is updated.">
        <Err e={err} />
        {d && <Table head={["Pharmacy", "Offers", "Accepted", "Answer time", "Missed", "Short", "Delivered", "Rating", "Items value", "Commission", "Payable", "Papers", ""]} rows={d.cards.map((c: Any) => [
          <b key="n">{c.name}</b>, c.offers, c.acceptedPct === null ? "–" : <Chip key="a" tone={c.acceptedPct >= 90 ? "green" : c.acceptedPct >= 75 ? "amber" : "red"}>{c.acceptedPct}%</Chip>, c.answerSec === null ? "–" : `${c.answerSec}s`,
          c.missed, c.shorts, c.delivered, c.rating ?? "–", inr(c.value), `${inr(c.commission)} (${c.pct}%)`, <b key="p">{inr(c.payable)}</b>, <Alerts key="al" list={c.alerts} />,
          <span key="x" className="flex flex-wrap items-center gap-1.5">{c.paid ? <Chip tone="green">Paid · {c.paid.ref}</Chip> : role === "manager" && c.payable > 0 ? <Payout month={month} ph={c.id} amount={c.payable} done={reload} /> : null}<Button small tone="ghost" onClick={() => setOpen(open === c.id ? null : c.id)}>Record</Button></span>,
        ])} />}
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
  const canEdit = role === "manager" || role === "lead";
  return (
    <div className="space-y-4">
      <Box title="Riders" right={canEdit ? <Button small tone="secondary" onClick={() => setOpen({ status: "active" })}>Add a rider</Button> : null} note="Driving licence, vehicle papers, insurance and police verification. Only a city manager suspends a rider, with a reason the rider is told; a suspended rider can't take trips.">
        <Err e={err} />
        {d && <Table head={["Rider", "Phone", "Licence", "Vehicle", "Papers", "Status", ""]} rows={d.riders.map((x: Any) => [<b key="n">{x.name || "(no name)"}</b>, x.phoneMasked, x.dlNo || "–", x.vehicleNo || "–", <Alerts key="a" list={x.alerts} />,
          x.status === "suspended" ? <Chip key="s" tone="red">Suspended: {x.suspendReason}</Chip> : x.onDuty ? <Chip key="s" tone="green">On duty</Chip> : <Chip key="s">Off duty</Chip>,
          canEdit ? <Button key="e" small tone="ghost" onClick={() => setOpen(x)}>Open</Button> : null])} />}
      </Box>
      {open && <RiderForm key={open.key ?? "new"} x={open} role={role} done={() => { setOpen(null); reload(); }} />}
      <Box title="Earnings and hours" right={r.el} note={d ? `Pay at ₹${d.perTrip} per trip (Settings) until real payouts exist; the welfare fee is the Karnataka gig workers fee on that pay. Hours count time on duty.` : undefined}>
        {d && (d.earnings.length === 0 ? <p className="t-caption text-muted">No trips or duty time in this period.</p> : <Table head={["Rider", "Phone", "Trips", "Return trips", "Hours on duty", "Pay", "Per hour", "Welfare fee"]} rows={d.earnings.map((x: Any) => [x.name, x.phone, x.trips, x.returns, x.hours, inr(x.pay), x.perHour === null ? "–" : inr(x.perHour), inr(x.welfareFee)])} />)}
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
  return (
    <Box title="Fraud checks · last 30 days" note="Patterns worth a look. Nothing is blocked automatically: check the orders, decide, and record what you found.">
      <Err e={err} />
      {d && (d.flags.length === 0 ? <p className="t-caption text-muted">Nothing flagged.</p> : (
        <div className="space-y-2">{d.flags.map((f: Any) => <FlagRow key={f.id} f={f} name={d.names[f.kind]} can={role === "manager" || role === "lead"} done={reload} />)}</div>
      ))}
    </Box>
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
