"use client";

import { useCallback, useEffect, useState } from "react";
import { ago, Button, Chip, clock, field, inr, post, type Snap } from "./kit";
import { Alerts, Box, date, Err, iso, Table, useRange, when } from "./ops";

/**
 * Riders tab (tower): live duty, cash held and hand-ins, orders waiting for a rider; who is delivering, going to a pickup, free, off duty or suspended right now; and for each rider a
 * profile with papers, performance, every trip, cash and pay, pay runs, complaints about them and their own concerns.
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export function usePeople(q: string | null, every = 0) {
  const [d, setD] = useState<Any | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    if (!q) return;
    fetch(`/api/tower/people?${q}`, { cache: "no-store" }).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error); setD(j); setErr(""); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q]);
  useEffect(() => { load(); if (!every) return; const t = setInterval(load, every); return () => clearInterval(t); }, [load, every]);
  return { d, err, reload: load, setD };
}
export async function peopleAct(body: Any) {
  const r = await fetch("/api/tower/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = (await r?.json().catch(() => ({}))) ?? {};
  return { error: r?.ok ? null : String(d.error ?? "Could not save"), data: d as Any };
}
const STATUS: Record<string, [string, "green" | "amber" | "plain" | "red" | "forest"]> = { delivering: ["Delivering now", "forest"], pickup: ["Going to pickup", "amber"], free: ["On duty, free", "green"], off: ["Off duty", "plain"], suspended: ["Suspended", "red"] };

type Live = { snap: Snap; open: (id: string) => void; onDone: (msg: string) => void };

export function RiderHub({ role, live }: { role: string; live: Live }) {
  const { d, err, reload } = usePeople("view=riders", 15000);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [dep, setDep] = useState<Record<string, string>>({});
  const { snap } = live;
  const waiting = snap.orders.filter((o) => o.status !== "cancelled" && o.stage === 1 && !o.rider && !o.parcels.some((g) => g.rider));
  const freeNow = snap.riders.filter((r) => r.onDuty && !r.onTrip).length;
  if (!d) return <Err e={err} />;
  // Live duty, cash and SOS come from the tower snapshot (every few seconds); match by name and last 4 digits.
  const liveOf = (r: Any) => snap.riders.find((x) => x.phone.slice(-4) === r.key && x.name === r.name) ?? snap.riders.find((x) => x.phone.slice(-4) === r.key);
  // Riders who never opened the rider app have no duty record; their number is still on today's orders.
  const phoneOf = (r: Any) => liveOf(r)?.phone ?? snap.orders.flatMap((o) => [o.rider, ...o.parcels.map((g) => g.rider)]).find((x) => x && x.phone.slice(-4) === r.key && x.name === r.name)?.phone;
  const deposit = async (phone: string) => {
    const x = await post({ action: "cash_deposit", phone, amount: Number(dep[phone] || 0) });
    if (x.ok) { setDep({ ...dep, [phone]: "" }); reload(); }
    live.onDone(x.ok ? "Cash deposit recorded" : x.error ?? "Could not save");
  };
  const list = d.riders.filter((r: Any) => (filter === "all" || r.status === filter || (filter === "active" && ["delivering", "pickup", "free"].includes(r.status))) && (!q || r.name.toLowerCase().includes(q.toLowerCase()) || r.key.includes(q)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[["all", "All riders", d.counts.total], ["active", "Active now", d.counts.delivering + d.counts.pickup + d.counts.free], ["delivering", "Delivering now", d.counts.delivering], ["pickup", "Going to pickup", d.counts.pickup], ["free", "On duty, free", d.counts.free], ["off", "Off duty", d.counts.off], ["suspended", "Suspended", d.counts.suspended]].map(([k, t, n]) => (
          <button key={k} type="button" onClick={() => setFilter(String(k))} className={`rounded-xl px-3 py-2 text-left ${filter === k ? "bg-forest text-white" : "bg-surface ring-1 ring-line"}`}><span className="block text-xs opacity-80">{t}</span><b className="text-lg">{n}</b></button>
        ))}
      </div>
      <Box title={`Waiting for a rider · ${waiting.length}`} note={`${freeNow} on duty and free right now.`}>
        {waiting.length === 0 ? <p className="t-caption text-muted">Every packed order has a rider.</p> : <div className="flex flex-wrap gap-1.5">{waiting.map((o) => <button key={o.id} type="button" onClick={() => live.open(o.id)} className="rounded-lg bg-surface-2 px-3 py-1.5 text-left text-sm hover:bg-mint-50">#{o.id} · {o.phName} <span className="t-caption text-muted">· {ago(snap.now - (o.stageAt[1] ?? o.at))}</span></button>)}</div>}
      </Box>
      <Box title="Riders" right={<input className={`${field} h-8 w-48`} placeholder="Name or last 4 digits" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search riders" />} note={`Refreshes every 15 seconds. Open a rider for their profile, trips, money, complaints and concerns. Cash orders stop being offered to a rider holding more than ${inr(snap.riderCashLimit)} until they hand it in.`}>
        {list.length === 0 ? <p className="t-caption text-muted">No riders here.</p> : <Table head={["Rider", "Phone", "Now", "Trips in hand", "Last seen", "Delivered today", "Earned today", "Cash held", "Papers", ""]} rows={list.map((r: Any) => {
          const lv = liveOf(r);
          return [
          <b key="n">{r.name}{r.sos && <span className="ml-1"><Chip tone="red">SOS {clock(r.sos)}</Chip></span>}</b>,
          <span key="p">{r.phoneMasked}{phoneOf(r) && snap.me.canAct && <a className="t-caption ml-1.5 font-semibold text-green-700" href={`tel:+91${phoneOf(r)}`}>Call</a>}</span>,
          <span key="s"><Chip tone={STATUS[r.status][1]}>{STATUS[r.status][0]}{r.onDutySince ? ` · since ${clock(r.onDutySince)}` : ""}</Chip>{!lv && <span className="t-caption block text-muted">No rider app</span>}</span>,
          r.trips.length ? <span key="t">{r.trips.map((t: Any) => <span key={t.id} className="block"><button type="button" onClick={() => live.open(t.id)} className="font-semibold text-green-700 underline">#{t.id}</button> <span className="t-caption text-ink-2">{t.stage === 2 ? "on the way" : "pickup"} · {t.pharmacy}{t.cash ? ` · cash ${inr(t.cash)}` : ""}</span></span>)}</span> : "–",
          r.seenMinAgo === null ? "–" : <span key="seen" className={r.seenMinAgo > 5 && ["delivering", "pickup"].includes(r.status) ? "font-semibold text-red" : ""}>{r.seenMinAgo} min ago{!r.located ? " · no location" : ""}</span>,
          r.deliveredToday, inr(r.earnedToday),
          lv?.cash ? <div key="c" className="space-y-1"><span className={lv.over ? "font-bold text-red" : ""}>{inr(lv.cash)}{lv.over ? " · over limit" : ""}</span>{snap.me.canAct && <div className="flex gap-1"><input className={`${field} h-8 w-20`} inputMode="numeric" placeholder="₹" value={dep[lv.phone] ?? ""} onChange={(e) => setDep({ ...dep, [lv.phone]: e.target.value.replace(/\D/g, "").slice(0, 6) })} aria-label={`Cash ${r.name} handed in`} /><Button small tone="secondary" disabled={!Number(dep[lv.phone])} onClick={() => deposit(lv.phone)}>Handed in</Button></div>}</div> : "–",
          r.alerts ? <Chip key="a" tone="amber">{r.alerts} to check</Chip> : <Chip key="a" tone="green">OK</Chip>,
          <Button key="o" small tone="ghost" onClick={() => setOpen(open === r.key ? null : r.key)}>{open === r.key ? "Close" : "Profile"}</Button>];
        })} />}
      </Box>
      {open && <RiderProfile key={open} riderKey={open} role={role} />}
    </div>
  );
}

function RiderProfile({ riderKey, role }: { riderKey: string; role: string }) {
  const r = useRange(30);
  const [reveal, setReveal] = useState(false);
  const { d, err, reload } = usePeople(`view=rider&key=${riderKey}&${r.q}${reveal ? "&reveal=1" : ""}`);
  const [tab, setTab] = useState("overview");
  if (!d) return <Err e={err} />;
  const s = d.stats, m = d.money, rec = d.record;
  return (
    <Box title={`${rec.name || "Rider"}`} right={r.el} note={`${rec.phoneFull ? `+91 ${rec.phoneFull}` : rec.phoneMasked} · ${d.live.suspended ? "suspended" : d.live.onDuty ? `on duty since ${clock(d.live.since)}` : "off duty"}${rec.joined ? ` · joined ${rec.joined}` : ""}`}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[["overview", "Overview"], ["trips", `Trips (${d.history.length})`], ["money", "Money and pay"], ["complaints", `Complaints (${d.complaints.cases.length + d.complaints.lowRatings.length})`], ["support", `Their concerns (${d.support.filter((c: Any) => c.status === "open").length} open)`]].map(([k, t]) => <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full px-3 py-1 text-sm font-semibold ${tab === k ? "bg-forest text-white" : "bg-surface-2"}`}>{t}</button>)}
        {(role === "lead" || role === "manager") && !rec.phoneFull && <Button small tone="ghost" onClick={() => setReveal(true)}>Show number (logged)</Button>}
        {rec.phoneFull && <a className="t-caption self-center font-semibold text-green-700" href={`tel:+91${rec.phoneFull}`}>Call</a>}
      </div>
      {tab === "overview" && <div className="space-y-3">
        <dl className="flex flex-wrap gap-2 text-sm">{[["Trips given", s.assigned], ["Delivered", s.delivered], ["Cancelled", s.cancelled], ["Could not deliver", s.failed], ["Return trips", s.returns], ["On time", s.onTimePct === null ? "–" : `${s.onTimePct}%`], ["Average delivery", s.avgMin === null ? "–" : `${s.avgMin} min`], ["Rating", s.rating === null ? "–" : `${s.rating} (${s.ratings})`], ["Distance", `${s.km} km`], ["Hours on duty", s.hours], ["Far from address", s.farDeliveries]].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-1.5"><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <p><span className="text-muted">Driving licence:</span> {rec.dlNo || "–"}{rec.dlExpires ? ` (to ${rec.dlExpires})` : ""}</p>
          <p><span className="text-muted">Vehicle:</span> {rec.vehicleNo || "–"}{rec.rcExpires ? ` · RC to ${rec.rcExpires}` : ""}{rec.insuranceExpires ? ` · insured to ${rec.insuranceExpires}` : ""}</p>
          <p><span className="text-muted">Police verification:</span> {rec.policeVerified || "–"}</p>
          <p><span className="text-muted">Emergency contact:</span> {rec.emergencyName || "–"}</p>
          {rec.status === "suspended" && <p className="text-red sm:col-span-2">Suspended by {rec.suspendedBy}: {rec.suspendReason}</p>}
        </div>
        <Alerts list={rec.alerts} />
        <p className="t-caption text-muted">Edit papers or suspend in Operations → Rider records.</p>
        {d.shifts.length > 0 && <div><h4 className="t-caption mb-1 font-bold">Recent shifts</h4><p className="t-caption text-ink-2">{d.shifts.slice(0, 12).map((x: Any) => `${date(x.start)} ${clock(x.start)}–${x.end ? clock(x.end) : "now"}`).join(" · ")}</p></div>}
      </div>}
      {tab === "trips" && (d.history.length === 0 ? <p className="t-caption text-muted">No trips in this period.</p> : <Table head={["Order", "When", "Pharmacy", "Drop area", "Status", "Took", "Promised", "Km", "Cash", "Rating"]} rows={d.history.map((h: Any) => [`#${h.id}`, when(h.at), h.pharmacy, h.area || "–", h.note ? <span key="s" title={h.note}>{h.status} ⓘ</span> : h.status, h.minutes === null ? "–" : <span key="m" className={h.promised && h.minutes > h.promised ? "font-semibold text-red" : ""}>{h.minutes} min</span>, h.promised ? `${h.promised} min` : "–", h.km ?? "–", h.cash ? inr(h.cash) : "–", h.stars ? `${h.stars}★` : "–"])} />)}
      {tab === "money" && <div className="space-y-3">
        <dl className="flex flex-wrap gap-2 text-sm">{[["Trip pay", `${inr(m.pay.base)} (${s.delivered} × ${inr(m.rates.perTrip)})`], ["Distance pay", inr(m.pay.distance)], ["Daily bonus", `${inr(m.pay.bonus)} (${m.pay.bonusDays} days)`], ["Pay for period", inr(m.pay.total)], ["Welfare fee MedMate pays", inr(m.welfareFee)], ["Delivery fees charged", inr(m.deliveryFees)], ["MedMate margin on delivery", inr(m.margin)]].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-1.5"><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
        <dl className="flex flex-wrap gap-2 text-sm">{[["Cash collected (all time)", inr(m.cashCollected)], ["Cash handed in", inr(m.cashDeposited)], ["Cash still with rider", inr(m.cashHeld)]].map(([k, v], i) => <div key={String(k)} className={`rounded-lg px-3 py-1.5 ${i === 2 && m.cashHeld > 0 ? "bg-gold-100" : "bg-surface-2"}`}><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
        <p className="t-caption text-muted">Rates (Settings): {inr(m.rates.perTrip)} a trip{m.rates.perKm ? `, ${inr(m.rates.perKm)} a km` : ""}{m.rates.dailyTarget ? `, ${inr(m.rates.dailyBonus)} bonus on days with ${m.rates.dailyTarget}+ trips` : ""}. Record cash handed in on the Riders tab.</p>
        {d.canPay && <PayRun riderKey={riderKey} total={m.pay.total} done={reload} />}
        <h4 className="t-caption font-bold">Pay sent</h4>
        {m.payRuns.length === 0 ? <p className="t-caption text-muted">No pay recorded yet.</p> : <Table head={["Period", "Trips", "Amount", "Bank ref", "By"]} rows={m.payRuns.map((p: Any) => [`${p.from} to ${p.to}`, p.trips, inr(p.amount), p.ref, `${p.by}, ${date(p.at)}`])} />}
        <h4 className="t-caption font-bold">Cash handed in</h4>
        {m.deposits.length === 0 ? <p className="t-caption text-muted">None yet.</p> : <Table head={["When", "Amount", "Recorded by"]} rows={m.deposits.map((x: Any) => [when(x.at), inr(x.amount), x.by])} />}
      </div>}
      {tab === "complaints" && <div className="space-y-3">
        {d.complaints.cases.length === 0 && d.complaints.lowRatings.length === 0 && <p className="t-caption text-muted">No complaints about this rider's deliveries.</p>}
        {d.complaints.cases.length > 0 && <Table head={["Case", "Order", "About", "What the customer said", "Status"]} rows={d.complaints.cases.map((c: Any) => [when(c.at), `#${c.orderId}`, c.kind, c.text, c.status === "open" ? <Chip key="s" tone="amber">Open</Chip> : <Chip key="s" tone="green">Resolved</Chip>])} />}
        {d.complaints.lowRatings.length > 0 && <Table head={["Low rating", "Order", "Stars", "Said"]} rows={d.complaints.lowRatings.map((x: Any) => [when(x.at), `#${x.orderId}`, `${x.stars}★`, x.tags.join(", ") || "–"])} />}
        <p className="t-caption text-muted">Complaints are handled in the Cases tab. A complaint is about the delivery; check the trip before acting against the rider.</p>
      </div>}
      {tab === "support" && <Concerns list={d.support} can={d.canAnswer} done={reload} />}
    </Box>
  );
}
function PayRun({ riderKey, total, done }: { riderKey: string; total: number; done: () => void }) {
  const [f, setF] = useState({ from: iso(Date.now() - 7 * 864e5), to: iso(Date.now() - 864e5), ref: "" });
  const [e, setE] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-line p-3">
      <span className="t-caption w-full text-ink-2">Record pay sent to this rider (the amount is worked out from their trips in the period; current range: {inr(total)}).</span>
      <label className="flex flex-col text-sm"><span className="text-ink-2">From</span><input type="date" className={`${field} h-8`} value={f.from} onChange={(ev) => setF({ ...f, from: ev.target.value })} /></label>
      <label className="flex flex-col text-sm"><span className="text-ink-2">To</span><input type="date" className={`${field} h-8`} value={f.to} min={f.from} onChange={(ev) => setF({ ...f, to: ev.target.value })} /></label>
      <label className="flex flex-col text-sm"><span className="text-ink-2">Bank ref (UTR)</span><input className={`${field} h-8`} value={f.ref} onChange={(ev) => setF({ ...f, ref: ev.target.value.toUpperCase().slice(0, 30) })} /></label>
      <Button small disabled={f.ref.length < 8} onClick={async () => { const r = await peopleAct({ action: "rider_pay", key: riderKey, ...f }); setE(r.error ?? ""); if (!r.error) { setF({ ...f, ref: "" }); done(); } }}>Record pay</Button>
      <Err e={e} />
    </div>
  );
}
function Concerns({ list, can, done }: { list: Any[]; can: boolean; done: () => void }) {
  const [reply, setReply] = useState<Record<string, string>>({});
  const [e, setE] = useState("");
  if (!list.length) return <p className="t-caption text-muted">This rider hasn't raised any concerns. Riders raise them from the rider app (pay, blocks, safety, harassment, app problems).</p>;
  return (
    <div className="space-y-2"><Err e={e} />
      {list.map((c) => (
        <div key={c.id} className={`rounded-xl border p-3 text-sm ${c.status === "open" ? (c.dueAt < Date.now() ? "border-red" : "border-gold") : "border-line"}`}>
          <p className="flex flex-wrap items-center gap-2"><Chip tone={c.status === "open" ? (c.dueAt < Date.now() ? "red" : "amber") : "green"}>{c.status === "open" ? `Answer by ${date(c.dueAt)}` : "Answered"}</Chip><b>{c.kind}</b><span className="t-caption text-muted">{when(c.at)}</span></p>
          <p className="mt-1">{c.text}</p>
          {c.reply ? <p className="t-caption mt-1 text-ink-2">Reply ({c.closedBy}): {c.reply}</p> : can && <div className="mt-2 flex gap-2"><input className={`${field} flex-1`} placeholder="Reply the rider will see" value={reply[c.id] ?? ""} onChange={(ev) => setReply({ ...reply, [c.id]: ev.target.value })} aria-label="Reply" /><Button small disabled={(reply[c.id] ?? "").trim().length < 5} onClick={async () => { const r = await peopleAct({ action: "concern_answer", id: c.id, reply: reply[c.id] }); setE(r.error ?? ""); if (!r.error) done(); }}>Send reply</Button></div>}
        </div>
      ))}
    </div>
  );
}
