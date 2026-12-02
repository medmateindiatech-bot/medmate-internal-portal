"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Chip, field, inr } from "./kit";
import { Box, date, Err, iso, Stock, Table, when } from "./ops";

/**
 * Pharmacy business (tower): each pharmacy's month at a glance, stock, offers, paid promotions, plans and bills, and
 * the sales and onboarding pipeline that ends with "Go live".
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Sub = "overview" | "stock" | "offers" | "promos" | "plans" | "leads";
const SUBS: [Sub, string][] = [["overview", "Overview"], ["leads", "Sales and onboarding"], ["offers", "Offers"], ["promos", "Promotions"], ["plans", "Plans and bills"], ["stock", "Stock"]];

function useBiz(q: string | null) {
  const [d, setD] = useState<Any | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    if (!q) return;
    fetch(`/api/tower/biz?${q}`, { cache: "no-store" }).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error); setD(j); setErr(""); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q]);
  useEffect(() => { load(); }, [load]);
  return { d, err, reload: load };
}
async function bizAct(body: Any) {
  const r = await fetch("/api/tower/biz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = (await r?.json().catch(() => ({}))) ?? {};
  return { error: r?.ok ? null : String(d.error ?? "Could not save"), data: d as Any };
}
const L = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => <label className={`flex flex-col gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}><span className="text-ink-2">{label}</span>{children}</label>;
const PhSelect = ({ list, value, set }: { list: Any[]; value: string; set: (v: string) => void }) => <select className={field} value={value} onChange={(e) => set(e.target.value)}><option value="">Choose a pharmacy…</option>{list.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.area}</option>)}</select>;

export function Business({ role }: { role: string }) {
  const [sub, setSub] = useState<Sub>("overview");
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
function Overview() {
  const [month, setMonth] = useState(iso(Date.now()).slice(0, 7));
  const { d, err } = useBiz(`view=overview&month=${month}`);
  const sum = (k: string) => (d?.cards ?? []).reduce((s: number, c: Any) => s + (Number(c[k]) || 0), 0);
  return (
    <Box title="Every pharmacy this month" right={<input type="month" className={`${field} h-8`} value={month} max={iso(Date.now()).slice(0, 7)} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />}
      note="Orders, what they sold through MedMate, MedMate's commission, promotions and the plan fee, and what MedMate pays them. Promotion spend beyond the plan's free credit and an unpaid plan fee are taken from the payout.">
      <Err e={err} />
      {d && <>
        <dl className="mb-3 flex flex-wrap gap-2 text-sm">{[["Items sold", inr(sum("value"))], ["Commission", inr(sum("commission"))], ["Promotion spend", inr(sum("promoSpend"))], ["Plan fees", inr(sum("planFee"))], ["To pay pharmacies", inr(sum("payable"))], ["Promoted now", d.promoted.length]].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-1.5"><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
        <Table head={["Pharmacy", "Plan", "Orders offered", "Accepted", "Delivered", "Short", "Rating", "Items sold", "Commission", "Promotions", "Plan fee", "Payout", "Papers"]} rows={d.cards.map((c: Any) => [
          <b key="n">{c.name}{d.promoted.includes(c.id) && <span className="ml-1"><Chip tone="forest">Promoted</Chip></span>}</b>,
          <span key="p">{c.plan}{c.subStatus === "trial" ? <span className="t-caption block text-muted">trial to {c.trialEnds}</span> : c.subStatus === "cancelled" ? <span className="t-caption block text-red">cancelled</span> : null}</span>,
          c.offers, c.acceptedPct === null ? "–" : <Chip key="a" tone={c.acceptedPct >= 90 ? "green" : c.acceptedPct >= 75 ? "amber" : "red"}>{c.acceptedPct}%</Chip>, c.delivered, c.shorts, c.rating ?? "–",
          inr(c.value), `${inr(c.commission)} (${c.pct}%)`, c.promoSpend ? `${inr(c.promoSpend)}${c.promoCredit ? ` (${inr(c.promoCredit)} free)` : ""}` : "–", c.planFee ? inr(c.planFee) : "–", <b key="pay">{inr(c.payable)}</b>,
          c.alerts.length ? <Chip key="al" tone={c.alerts.some((a: Any) => a.level === "red") ? "red" : "amber"}>{c.alerts.length} to check</Chip> : <Chip key="al" tone="green">OK</Chip>,
        ])} />
        <p className="t-caption mt-2 text-muted">Pay pharmacies and fix their papers in Operations → Pharmacy partners.</p>
      </>}
    </Box>
  );
}

// ------------------------------------------------------------------ offers
function Offers({ role }: { role: string }) {
  const [q, setQ] = useState("");
  const { d, err, reload } = useBiz(`view=offers&q=${encodeURIComponent(q)}`);
  const [f, setF] = useState<Any>({ ph: "", kind: "pct", pct: "5", productId: "", productName: "", off: "", from: iso(Date.now()), to: iso(Date.now() + 30 * 864e5), fundedBy: "pharmacy", note: "" });
  const [msg, setMsg] = useState("");
  const [showEnded, setShowEnded] = useState(false);
  const can = role !== "support";
  if (!d) return <Err e={err} />;
  const items = d.items.filter((o: Any) => showEnded || o.live || (!o.ended && o.from > d.today));
  return (
    <div className="space-y-4">
      {can && <Box title="New offer" note="Offers show in the customer app at once and are worked out on the bill. Prescription medicines never carry offers. An offer MedMate pays for needs a city manager.">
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
        {f.kind === "item" && d.found.length > 0 && !f.productId && <div className="mt-2 flex flex-wrap gap-1.5">{d.found.map((p: Any) => <button key={p.id} type="button" className="rounded-lg bg-surface-2 px-2 py-1 text-sm hover:bg-mint-50" onClick={() => { setF({ ...f, productId: p.id, productName: p.name }); setQ(""); }}>{p.name} · {inr(p.price)}</button>)}</div>}
        <div className="mt-3 flex items-center gap-2"><Button disabled={!f.ph || (f.kind === "item" && (!f.productId || !f.off))} onClick={async () => { const r = await bizAct({ action: "offer_save", ...f, pct: Number(f.pct), off: Number(f.off) }); setMsg(r.error ?? "Offer saved: customers see it now"); if (!r.error) { setF({ ...f, productId: "", productName: "", off: "" }); reload(); } }}>Save offer</Button><Err e={msg.startsWith("Offer saved") ? "" : msg} />{msg.startsWith("Offer saved") && <span className="t-caption text-green-700">{msg}</span>}</div>
      </Box>}
      <Box title="Offers" right={<label className="t-caption flex items-center gap-1.5"><input type="checkbox" checked={showEnded} onChange={(e) => setShowEnded(e.target.checked)} /> Show ended</label>}>
        {items.length === 0 ? <p className="t-caption text-muted">No offers running.</p> : <Table head={["Pharmacy", "Offer", "Dates", "Paid by", "Set by", "Status", ""]} rows={items.map((o: Any) => [o.pharmacy, o.kind === "pct" ? `${o.pct}% off health products` : `₹${o.off} off ${o.product}`, `${o.from} to ${o.to}`, o.fundedBy === "medmate" ? "MedMate" : "Pharmacy", o.by,
          o.live ? <Chip key="s" tone="green">Running</Chip> : o.ended || o.to < d.today ? <Chip key="s">Ended</Chip> : <Chip key="s" tone="amber">Starts {o.from}</Chip>,
          can && !o.ended && o.to >= d.today ? <Button key="e" small tone="ghost" onClick={async () => { const r = await bizAct({ action: "offer_end", key: o.key }); setMsg(r.error ?? ""); reload(); }}>End now</Button> : null])} />}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ promotions
function Promos({ role }: { role: string }) {
  const { d, err, reload } = useBiz("view=promos");
  const [f, setF] = useState<Any>({ ph: "", name: "Top of the list", cpo: "", dailyBudget: "", from: iso(Date.now()), to: iso(Date.now() + 30 * 864e5) });
  const [msg, setMsg] = useState("");
  const can = role === "manager" || role === "lead";
  if (!d) return <Err e={err} />;
  return (
    <div className="space-y-4">
      <Box title="How a pharmacy gets more orders" note="">
        <ul className="t-caption list-disc space-y-1 pl-5 text-ink-2">
          <li>A promoted pharmacy is shown first in the pharmacy list and marked <b>Promoted</b>, so customers know it is paid placement.</li>
          <li>When a customer's basket can go to several pharmacies, a promoted one is recommended over one that is up to {inr(d.maxBoost)} cheaper (Settings). It never wins over a pharmacy that has more of the basket.</li>
          <li>The pharmacy pays per delivered order it led while promoted, up to its daily budget. When the day's budget is used, the promotion rests until tomorrow. Spend is taken from its monthly payout; the Pro plan includes free promotion credit.</li>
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
      <Box title="Promotions">
        {d.items.length === 0 ? <p className="t-caption text-muted">No promotions yet.</p> : <Table head={["Pharmacy", "Promotion", "Dates", "Per order", "Daily budget", "Orders", "Spent", "Now", ""]} rows={d.items.map((p: Any) => [p.pharmacy, p.name, `${p.from} to ${p.to}`, inr(p.cpo), inr(p.dailyBudget), p.orders, inr(p.spend),
          p.status === "ended" ? <Chip key="s">Ended</Chip> : p.status === "paused" ? <Chip key="s" tone="amber">Paused</Chip> : p.showing ? <Chip key="s" tone="green">Showing</Chip> : <Chip key="s" tone="amber">Resting (budget used or not started)</Chip>,
          can && p.status !== "ended" ? <span key="a" className="flex gap-1">{p.status === "active" ? <Button small tone="ghost" onClick={async () => { await bizAct({ action: "promo_status", id: p.id, status: "paused" }); reload(); }}>Pause</Button> : <Button small tone="ghost" onClick={async () => { await bizAct({ action: "promo_status", id: p.id, status: "active" }); reload(); }}>Resume</Button>}<Button small tone="ghost" onClick={async () => { await bizAct({ action: "promo_status", id: p.id, status: "ended" }); reload(); }}>End</Button></span> : null])} />}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ plans and bills
function Plans({ role }: { role: string }) {
  const { d, err, reload } = useBiz("view=plans");
  const [msg, setMsg] = useState("");
  const [ref, setRef] = useState<Record<string, string>>({});
  const mgr = role === "manager";
  if (!d) return <Err e={err} />;
  return (
    <div className="space-y-4">
      <Box title="Plans" note="Prices are placeholders until MedMate sets real ones: a city manager changes them in Settings → Pharmacy business. New pharmacies start with a free trial; bills are made on the first of each month and the pharmacy gets a message.">
        <div className="grid gap-3 sm:grid-cols-3">{d.plans.map((p: Any) => <div key={p.id} className="rounded-xl border border-line p-3"><p className="t-title">{p.name}</p><p className="text-lg font-bold">{p.fee ? `${inr(p.fee)} / month` : "Free"}</p><p className="t-caption text-ink-2">{p.commissionPct}% commission{p.promoCredit ? ` · ${inr(p.promoCredit)} promotion credit` : ""}</p><p className="t-caption mt-1 text-muted">{p.perks}</p><p className="t-caption mt-1 font-semibold">{d.subs.filter((s: Any) => s.plan === p.id && s.status !== "cancelled").length} pharmacies</p></div>)}</div>
      </Box>
      <Box title="Each pharmacy's plan"><Err e={msg} />
        <Table head={["Pharmacy", "Plan", "Status", "Since", "Last change", mgr ? "Change" : ""]} rows={d.subs.map((s: Any) => [s.name, d.plans.find((p: Any) => p.id === s.plan)?.name, s.status === "trial" ? <Chip key="s" tone="amber">Trial to {s.trialEnds}</Chip> : s.status === "cancelled" ? <Chip key="s" tone="red">Cancelled</Chip> : <Chip key="s" tone="green">Active</Chip>,
          s.since ? date(s.since) : "–", s.history.length ? `${s.history[s.history.length - 1].text} · ${s.history[s.history.length - 1].by}` : "–",
          mgr ? <span key="c" className="flex gap-1"><select className={`${field} h-8`} value="" onChange={async (e) => { const r = await bizAct({ action: "plan_set", ph: s.ph, plan: e.target.value }); setMsg(r.error ?? ""); reload(); }} aria-label="Change plan"><option value="">Move to…</option>{d.plans.filter((p: Any) => p.id !== s.plan || s.status === "cancelled").map((p: Any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{s.status !== "cancelled" && <Button small tone="ghost" onClick={async () => { const r = await bizAct({ action: "plan_cancel", ph: s.ph }); setMsg(r.error ?? ""); reload(); }}>Cancel</Button>}</span> : null])} />
      </Box>
      <Box title="Plan bills" note="Due bills are taken from that month's payout unless the pharmacy pays first. Overdue after the 10th.">
        {d.bills.length === 0 ? <p className="t-caption text-muted">No bills yet (every pharmacy is on a free plan or trial).</p> : <Table head={["Month", "Pharmacy", "Plan", "Amount", "Status", ""]} rows={d.bills.map((b: Any) => {
          const overdue = b.status === "due" && (b.month < d.month || Number(iso(Date.now()).slice(8, 10)) > 10);
          return [b.month, b.pharmacy, b.plan, inr(b.amount), b.status === "due" ? <Chip key="s" tone={overdue ? "red" : "amber"}>{overdue ? "Overdue" : "Due"}</Chip> : <Chip key="s" tone="green">{b.status === "paid" ? `Paid · ${b.ref}` : b.status === "deducted" ? "From payout" : `Waived: ${b.ref}`}</Chip>,
            mgr && b.status === "due" ? <span key="a" className="flex flex-wrap gap-1"><input className={`${field} h-8 w-32`} placeholder="UTR or reason" value={ref[b.key] ?? ""} onChange={(e) => setRef({ ...ref, [b.key]: e.target.value.slice(0, 60) })} aria-label="Reference" /><Button small onClick={async () => { const r = await bizAct({ action: "bill_mark", key: b.key, status: "paid", ref: ref[b.key] }); setMsg(r.error ?? ""); reload(); }}>Paid</Button><Button small tone="secondary" onClick={async () => { const r = await bizAct({ action: "bill_mark", key: b.key, status: "deducted" }); setMsg(r.error ?? ""); reload(); }}>From payout</Button><Button small tone="ghost" onClick={async () => { const r = await bizAct({ action: "bill_mark", key: b.key, status: "waived", ref: ref[b.key] }); setMsg(r.error ?? ""); reload(); }}>Waive</Button></span> : null];
        })} />}
      </Box>
    </div>
  );
}

// ------------------------------------------------------------------ sales and onboarding
function Leads({ role }: { role: string }) {
  const { d, err, reload } = useBiz("view=leads");
  const [stage, setStage] = useState("open");
  const [open, setOpen] = useState<string | null>(null);
  const [add, setAdd] = useState<Any | null>(null);
  const [msg, setMsg] = useState("");
  const can = role !== "support";
  if (!d) return <Err e={err} />;
  const today = iso(Date.now());
  const items = d.items.filter((l: Any) => (stage === "open" ? l.stage !== "live" && l.stage !== "lost" : stage === "due" ? l.nextAt && l.nextAt <= today && l.stage !== "live" && l.stage !== "lost" : l.stage === stage));
  const cur = d.items.find((l: Any) => l.id === open);
  return (
    <div className="space-y-4">
      <Box title="Pipeline" right={can ? <Button small onClick={() => setAdd(add ? null : { shop: "", phone: "", area: "", source: "sales" })}>{add ? "Close" : "Add a lead"}</Button> : null}
        note="Every pharmacy from first call to live. Sign-ups from the 'Partner with us' page arrive here by themselves and get a message that we'll call. A lead can't pass 'Documents checked' until the licence, GSTIN, pharmacist and bank account check out; a city manager makes it live, which creates the pharmacy in the app, its dashboard login and a free-trial plan.">
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          {d.summary.stages.map((s: Any) => <button key={s.k} type="button" onClick={() => setStage(s.k)} className={`rounded-lg px-3 py-1.5 ${stage === s.k ? "bg-forest text-white" : "bg-surface-2"}`}>{s.name} <b>{s.n}</b></button>)}
          <button type="button" onClick={() => setStage("open")} className={`rounded-lg px-3 py-1.5 ${stage === "open" ? "bg-forest text-white" : "bg-surface-2"}`}>All open</button>
          <button type="button" onClick={() => setStage("due")} className={`rounded-lg px-3 py-1.5 ${stage === "due" ? "bg-forest text-white" : d.summary.due ? "bg-gold-100 text-gold-ink" : "bg-surface-2"}`}>Follow-up due <b>{d.summary.due}</b></button>
        </div>
        <p className="t-caption mb-2 text-ink-2">{d.summary.untouched ? <span className="font-semibold text-red">{d.summary.untouched} new lead{d.summary.untouched === 1 ? "" : "s"} waiting over a day for a call. </span> : null}Won {d.summary.conversion ?? "–"}% of closed leads. {d.summary.people.map((p: Any) => `${p.owner}: ${p.open} open, ${p.live} live`).join(" · ")}</p>
        {add && <div className="mb-3 grid gap-3 rounded-xl bg-surface-2 p-3 sm:grid-cols-4">
          <L label="Pharmacy name"><input className={field} value={add.shop} onChange={(e) => setAdd({ ...add, shop: e.target.value })} /></L>
          <L label="Mobile"><input className={field} inputMode="numeric" value={add.phone} onChange={(e) => setAdd({ ...add, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></L>
          <L label="Area"><input className={field} value={add.area} onChange={(e) => setAdd({ ...add, area: e.target.value })} /></L>
          <L label="Source"><select className={field} value={add.source} onChange={(e) => setAdd({ ...add, source: e.target.value })}><option value="sales">Our sales visit or call</option><option value="referral">Referral</option></select></L>
          <div className="sm:col-span-4"><Button onClick={async () => { const r = await bizAct({ action: "lead_add", ...add }); setMsg(r.error ?? ""); if (!r.error) { setAdd(null); setOpen(r.data.id); reload(); } }}>Add lead</Button></div>
        </div>}
        <Err e={msg} />
        {items.length === 0 ? <p className="t-caption text-muted">No leads here.</p> : <Table head={["Pharmacy", "Area", "Stage", "Owner", "Next follow-up", "Still needed", ""]} rows={items.map((l: Any) => [
          <b key="n">{l.shop}<span className="t-caption block font-normal text-muted">{l.source === "website" ? "Website" : l.source === "referral" ? "Referral" : "Sales"} · {date(l.at)}</span></b>, l.area || "–",
          <Chip key="s" tone={l.stage === "live" ? "green" : l.stage === "lost" ? "red" : "plain"}>{d.stages.find((s: Any) => s.k === l.stage)?.name}</Chip>, l.owner ?? <span className="text-red">Not taken</span>,
          l.nextAt ? <span key="f" className={l.nextAt <= today ? "font-semibold text-red" : ""}>{l.nextAt}</span> : "–", l.stage === "live" ? "–" : `${l.missing.length} of 7 checks`,
          <Button key="o" small tone="ghost" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? "Close" : "Open"}</Button>])} />}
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
  const [pin, setPin] = useState<Any | null>(null);
  const can = role !== "support" && l.stage !== "live";
  const save = async (extra: Any = {}) => { const r = await bizAct({ action: "lead_update", id: l.id, ...f, lat: f.lat === "" ? undefined : Number(f.lat), lng: f.lng === "" ? undefined : Number(f.lng), disc: Number(f.disc), fee: Number(f.fee), ...extra }); setE(r.error ?? ""); if (!r.error) done(); return !r.error; };
  const D = (k: string, label: string, type = "text") => <L label={label}><input disabled={!can} type={type} className={field} value={f.docs[k] ?? ""} onChange={(ev) => setF({ ...f, docs: { ...f.docs, [k]: ev.target.value } })} /></L>;
  const T = (k: string, label: string, type = "text") => <L label={label}><input disabled={!can} type={type} className={field} value={f[k] ?? ""} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} /></L>;
  const idx = d.stages.findIndex((s: Any) => s.k === l.stage);
  const nextStage = d.stages[idx + 1]?.k;
  return (
    <Box title={`${l.shop}`} note={`${l.phoneFull ? `+91 ${l.phoneFull}` : l.phoneMasked} · ${l.area || "area not set"} · ${d.stages[idx]?.name}${l.liveId ? ` · pharmacy id ${l.liveId}` : ""}`}
      right={l.phoneFull ? <a className="t-caption font-semibold text-green-700" href={`tel:+91${l.phoneFull}`}>Call</a> : null}>
      {pin && <div className="mb-3 rounded-xl border-2 border-gold bg-gold-50 p-3 text-sm" role="status"><b>{l.shop} is live.</b> Dashboard login: <b>{pin.loginId}</b>, PIN <b className="font-mono text-base">{pin.pin}</b>. Give the PIN to the owner in person; it is shown only now. The pharmacy appears in the customer app within two minutes.</div>}
      {can && <div className="mb-3 flex flex-wrap items-center gap-2">
        {!l.owner && <Button small tone="secondary" onClick={() => save({ claim: true })}>Take this lead</Button>}
        {nextStage && nextStage !== "live" && nextStage !== "lost" && <Button small onClick={() => save({ stage: nextStage })}>Move to: {d.stages[idx + 1].name}</Button>}
        {(l.stage === "training" || l.stage === "agreement") && role === "manager" && <Button small onClick={async () => { if (!(await save())) return; const r = await bizAct({ action: "go_live", id: l.id }); setE(r.error ?? ""); if (!r.error) { setPin(r.data); done(); } }}>Go live</Button>}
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
