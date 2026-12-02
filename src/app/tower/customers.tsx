"use client";

import { useEffect, useRef, useState } from "react";
import { ago, Button, Chip, clock, field, inr } from "./kit";
import { Box, date, Err, iso, Table, when } from "./ops";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Toggle, textMatch, type Col } from "./grid";
import { peopleAct, usePeople } from "./riderhub";

/**
 * Customers (tower): search, a profile with orders, money, refunds, cases, chat and staff notes. Health details are
 * never shown here. Support chat: every conversation, longest-waiting first, with quick replies and "open a case".
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const DAY = 864e5;
const NOFLAGS = { live: false, open: false, overdue: false, toPay: false, wallet: false, cod: false, low: false, returns: false, chat: false, rx: false, noName: false };
export function Customers({ role, openKey }: { role: string; openKey?: string | null }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(q), 300); return () => clearTimeout(t); }, [q]);
  const { d, err } = usePeople(`view=customers&q=${encodeURIComponent(term)}`, 60000);
  const [open, setOpen] = useState<string | null>(openKey ?? null);
  useEffect(() => { if (openKey) setOpen(openKey); }, [openKey]);
  const [joined, setJoined] = useState("");
  const [last, setLast] = useState("");
  const [count, setCount] = useState("");
  const [area, setArea] = useState("");
  const [pharm, setPharm] = useState("");
  const [f, setF] = useState(NOFLAGS);
  const now = Date.now();
  const rows: Any[] = d?.items ?? [];
  const test: Record<keyof typeof NOFLAGS, (c: Any) => boolean> = {
    live: (c) => c.live.length > 0, open: (c) => c.casesOpen > 0, overdue: (c) => c.casesOverdue > 0, toPay: (c) => c.refundsToPay > 0, wallet: (c) => c.wallet > 0,
    cod: (c) => c.cod > 0, low: (c) => c.lowRatings > 0, returns: (c) => c.returns > 0, chat: (c) => c.chat === "waiting", rx: (c) => c.prescriptions > 0, noName: (c) => !c.named,
  };
  const joinedOk = (c: Any) => !joined || (joined === "today" ? c.since >= new Date(new Date(now).toDateString()).getTime() : c.since >= now - Number(joined) * DAY);
  const lastOk = (c: Any) => !last || (last === "never" ? !c.lastOrder : last.startsWith("in") ? !!c.lastOrder && c.lastOrder >= now - Number(last.slice(2)) * DAY : !!c.lastOrder && c.lastOrder < now - Number(last.slice(3)) * DAY);
  const countOk = (c: Any) => !count || (count === "0" ? c.orders === 0 : count === "1" ? c.orders === 1 : c.orders >= Number(count));
  const shown = rows.filter((c) => joinedOk(c) && lastOk(c) && countOk(c) && (!area || c.locality === area) && (!pharm || c.usualPharmacy === pharm) && (Object.keys(f) as (keyof typeof NOFLAGS)[]).every((k) => !f[k] || test[k](c)));
  const n = (k: keyof typeof NOFLAGS) => rows.filter(test[k]).length;
  const active = !!(joined || last || count || area || pharm) || Object.values(f).some(Boolean);
  const buyers = shown.filter((c) => c.orders > 0);
  const spent = shown.reduce((t, c) => t + c.spent, 0), delivered = shown.reduce((t, c) => t + c.delivered, 0);
  const tiles: [string, string | number, boolean?][] = [
    ["Customers shown", shown.length],
    ["New in 7 days", shown.filter((c) => c.since >= now - 7 * DAY).length],
    ["Ordered in 30 days", shown.filter((c) => c.lastOrder && c.lastOrder >= now - 30 * DAY).length],
    ["Never ordered", shown.length - buyers.length],
    ["Repeat customers", buyers.length ? `${Math.round((buyers.filter((c) => c.orders >= 2).length / buyers.length) * 100)}%` : "–"],
    ["Orders in progress", shown.reduce((t, c) => t + c.live.length, 0)],
    ["Open complaints", shown.reduce((t, c) => t + c.casesOpen, 0), shown.some((c) => c.casesOverdue > 0)],
    ["Refunds to pay", shown.reduce((t, c) => t + c.refundsToPay, 0), shown.some((c) => c.refundsToPay > 0)],
    ["MedMate Money held", inr(shown.reduce((t, c) => t + c.wallet, 0))],
    ["Spent (delivered)", inr(spent)],
    ["Average order", delivered ? inr(Math.round(spent / delivered)) : "–"],
    ["Chats waiting", shown.filter((c) => c.chat === "waiting").length, shown.some((c) => c.chat === "waiting")],
  ];
  const dt = (t: number | null) => (t ? date(t) : "–");
  const cols: Col<Any>[] = [
    { key: "name", label: "Customer", sort: (c) => (c.named ? c.name : null), csv: (c) => c.name, render: (c) => <b className={c.named ? "" : "font-normal text-muted"}>{c.name}</b> },
    { key: "mobile", label: "Mobile", sort: (c) => c.last4, csv: (c) => c.phoneMasked, render: (c) => <span className="whitespace-nowrap">{c.phoneMasked}</span> },
    { key: "area", label: "Area", sort: (c) => c.locality || null, csv: (c) => c.area, render: (c) => c.area ? <span>{c.area}{c.pin && !c.area.includes(c.pin) ? ` ${c.pin}` : ""}{c.addresses > 1 && <span className="t-micro block text-muted">{c.addresses} addresses</span>}</span> : "–" },
    { key: "since", label: "Joined", sort: (c) => c.since, csv: (c) => iso(c.since), render: (c) => dt(c.since) },
    { key: "orders", label: "Orders", sort: (c) => c.orders, render: (c) => c.orders },
    { key: "delivered", label: "Delivered", sort: (c) => c.delivered, render: (c) => c.delivered },
    { key: "cancelled", label: "Cancelled", sort: (c) => c.cancelled, render: (c) => c.cancelled ? <span className="text-red">{c.cancelled}</span> : 0 },
    { key: "live", label: "In progress", sort: (c) => c.live.length, csv: (c) => c.live.join(" "), render: (c) => c.live.length ? <span className="t-caption" title={c.live.map((id: string) => `#${id}`).join("\n")}>{c.live.slice(0, 3).map((id: string) => <span key={id} className="block whitespace-nowrap">#{id}</span>)}{c.live.length > 3 && <span className="block text-muted">and {c.live.length - 3} more</span>}</span> : "–" },
    { key: "spent", label: "Spent", sort: (c) => c.spent, render: (c) => inr(c.spent) },
    { key: "avg", label: "Avg order", sort: (c) => c.avgOrder || null, render: (c) => (c.avgOrder ? inr(c.avgOrder) : "–") },
    { key: "cod", label: "Cash orders", sort: (c) => c.cod, render: (c) => c.cod },
    { key: "first", label: "First order", sort: (c) => c.firstOrder, csv: (c) => (c.firstOrder ? iso(c.firstOrder) : ""), render: (c) => dt(c.firstOrder) },
    { key: "last", label: "Last order", sort: (c) => c.lastOrder, csv: (c) => (c.lastOrder ? iso(c.lastOrder) : ""), render: (c) => c.lastOrder ? <span>{date(c.lastOrder)}<span className="t-micro block text-muted">{ago(now - c.lastOrder)} ago</span></span> : "–" },
    { key: "seen", label: "Last active", sort: (c) => c.lastSeen, csv: (c) => iso(c.lastSeen), render: (c) => dt(c.lastSeen) },
    { key: "rating", label: "Rating they gave", sort: (c) => c.rating, csv: (c) => c.rating ?? "", render: (c) => c.rating ? <span>{c.rating}★{c.lowRatings > 0 && <span className="t-micro block text-red">{c.lowRatings} low (1–2★)</span>}</span> : "–" },
    { key: "returns", label: "Returns", sort: (c) => c.returns, render: (c) => c.returns || "–" },
    { key: "cases", label: "Complaints", sort: (c) => c.casesOpen * 1000 + c.cases, csv: (c) => `${c.casesOpen} open of ${c.cases}`, render: (c) => c.cases ? <span>{c.casesOpen ? <Chip tone={c.casesOverdue ? "red" : "amber"}>{c.casesOpen} open{c.casesOverdue ? `, ${c.casesOverdue} overdue` : ""}</Chip> : null}<span className="t-micro block text-muted">{c.cases} in all</span></span> : "–" },
    { key: "refunds", label: "Refunds", sort: (c) => c.refunded + c.refundsToPay * 1e6, csv: (c) => `${c.refunds} (paid ${c.refunded}, ${c.refundsToPay} to pay)`, render: (c) => c.refunds ? <span>{inr(c.refunded)} paid{c.refundsToPay > 0 && <span className="block"><Chip tone="amber">{c.refundsToPay} to pay</Chip></span>}</span> : "–" },
    { key: "wallet", label: "MedMate Money", sort: (c) => c.wallet, render: (c) => (c.wallet ? <b>{inr(c.wallet)}</b> : inr(0)) },
    { key: "rx", label: "Prescriptions", sort: (c) => c.prescriptions, render: (c) => c.prescriptions || "–" },
    { key: "family", label: "Family", sort: (c) => c.family, render: (c) => c.family || "–" },
    { key: "pharm", label: "Usual pharmacy", sort: (c) => c.usualPharmacy || null, render: (c) => c.usualPharmacy || "–" },
    { key: "chat", label: "Support chat", sort: (c) => (c.chat ? ["waiting", "answered", "closed"].indexOf(c.chat) : null), csv: (c) => c.chat ?? "", render: (c) => c.chat === "waiting" ? <Chip tone="amber">Waiting</Chip> : c.chat ? <span className="t-caption text-ink-2">{c.chat === "answered" ? "Answered" : "Closed"}</span> : "–" },
    { key: "open", label: "", render: (c) => <Button small tone="ghost" onClick={() => setOpen(open === c.key ? null : c.key)}>{open === c.key ? "Close" : "Profile"}</Button> },
  ];
  return (
    <div className="space-y-4">
      {d && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {tiles.map(([k, v, warn]) => <div key={k} className={`rounded-xl px-3 py-2 ${warn ? "bg-gold-100 ring-1 ring-gold" : "bg-surface ring-1 ring-line"}`}><dt className="t-caption text-muted">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}
      </dl>}
      <Box title={`Customers${d ? ` · ${shown.length} of ${d.total}` : ""}`} note="Newest order first; click a heading to sort. Numbers are masked; a shift lead or city manager can reveal one in the profile (logged). Health details are never shown here.">
        <div className="mb-3 space-y-2">
          <FilterBar active={active || !!q} clear={() => { setQ(""); setJoined(""); setLast(""); setCount(""); setArea(""); setPharm(""); setF(NOFLAGS); }}>
            <Search value={q} set={setQ} placeholder="Name, mobile (4+ digits) or order number" width="w-72" />
            <Sel label="Joined" all="Joined any time" value={joined} set={setJoined} options={[["today", "Joined today"], ["7", "Joined in 7 days"], ["30", "Joined in 30 days"], ["90", "Joined in 90 days"]]} />
            <Sel label="Last order" all="Last order any time" value={last} set={setLast} options={[["in7", "Ordered in 7 days"], ["in30", "Ordered in 30 days"], ["not30", "No order for 30+ days"], ["not90", "No order for 90+ days"], ["never", "Never ordered"]]} />
            <Sel label="Number of orders" all="Any number of orders" value={count} set={setCount} options={[["0", "No orders", rows.filter((c) => c.orders === 0).length], ["1", "1 order (first-timers)", rows.filter((c) => c.orders === 1).length], ["2", "2+ orders (repeat)", rows.filter((c) => c.orders >= 2).length], ["5", "5+ orders", rows.filter((c) => c.orders >= 5).length]]} />
            <Sel label="Area" all="All areas" value={area} set={setArea} options={countBy(rows, (c) => c.locality)} />
            <Sel label="Usual pharmacy" all="Any usual pharmacy" value={pharm} set={setPharm} options={countBy(rows, (c) => c.usualPharmacy)} />
          </FilterBar>
          <div className="flex flex-wrap gap-1.5">
            {([["live", "Order in progress"], ["open", "Open complaint"], ["overdue", "Complaint overdue"], ["toPay", "Refund to pay"], ["chat", "Chat waiting"], ["wallet", "Has MedMate Money"], ["cod", "Pays cash"], ["low", "Gave a low rating"], ["returns", "Returned something"], ["rx", "Has prescriptions"], ["noName", "No name yet"]] as [keyof typeof NOFLAGS, string][]).map(([k, t]) => <Toggle key={k} on={f[k]} set={(v) => setF({ ...f, [k]: v })}>{t} ({n(k)})</Toggle>)}
          </div>
          <Err e={err} />
          {d && d.more > 0 && <p className="t-caption text-muted">Showing the 2,000 most recent; search to find the other {d.more}.</p>}
        </div>
        {d && <DataTable rows={shown} cols={cols} rowKey={(c) => c.key} initialSort={["last", "desc"]} csvName="customers" empty="No customer matches these filters."
          rowClass={(c) => (c.casesOverdue ? "bg-red/5" : c.chat === "waiting" || c.refundsToPay ? "bg-gold-100/40" : "")} />}
      </Box>
      {open && <CustomerProfile key={open} custKey={open} role={role} />}
    </div>
  );
}

function CustomerProfile({ custKey, role }: { custKey: string; role: string }) {
  const [reveal, setReveal] = useState(false);
  const { d, err, reload } = usePeople(`view=customer&key=${custKey}${reveal ? "&reveal=1" : ""}`);
  const [tab, setTab] = useState("orders");
  const [note, setNote] = useState("");
  const [cr, setCr] = useState({ amount: "", reason: "" });
  const [e, setE] = useState("");
  if (!d) return <Err e={err} />;
  const can = role !== "support";
  const s = d.stats;
  return (
    <Box title={d.profile.name || "Customer"} note={`${d.phoneFull ? `+91 ${d.phoneFull}` : d.phoneMasked} · customer since ${date(d.since)}${d.profile.age !== null ? ` · ${d.profile.age} yrs` : ""}${d.profile.gender ? ` · ${d.profile.gender}` : ""}${d.profile.email ? ` · ${d.profile.email}` : ""}`}
      right={<>{(role === "lead" || role === "manager") && !d.phoneFull && <Button small tone="ghost" onClick={() => setReveal(true)}>Show number (logged)</Button>}{d.phoneFull && <a className="t-caption font-semibold text-green-700" href={`tel:+91${d.phoneFull}`}>Call</a>}</>}>
      <dl className="mb-3 flex flex-wrap gap-2 text-sm">{[["Orders", s.orders], ["Delivered", s.delivered], ["Cancelled", s.cancelled], ["Spent", inr(s.spent)], ["Average order", inr(s.avgOrder)], ["Cash orders", s.cod], ["Their average rating", s.rating ?? "–"], ["Usual pharmacy", s.favouritePharmacy ?? "–"], ["MedMate Money", inr(d.wallet)], ["Family members", d.family], ["Prescriptions", d.prescriptions]].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-1.5"><dt className="text-xs text-muted">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
      <p className="t-caption mb-3 text-ink-2">Addresses: {d.addresses.length ? d.addresses.map((a: Any) => `${a.label} (${a.area}${a.pin && !a.area.includes(a.pin) ? ` ${a.pin}` : ""})`).join(" · ") : "none saved"}{d.chat ? ` · Support chat: ${d.chat.status}, ${d.chat.count} messages, last ${when(d.chat.lastAt)}` : ""}</p>
      <div className="mb-3 flex flex-wrap gap-1.5">{[["orders", `Orders (${d.orders.length})`], ["money", `Refunds (${d.refunds.length})`], ["cases", `Complaints (${d.cases.length})`], ["notes", `Notes (${d.notes.length})`], ["privacy", "Consents"]].map(([k, t]) => <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full px-3 py-1 text-sm font-semibold ${tab === k ? "bg-forest text-white" : "bg-surface-2"}`}>{t}</button>)}</div>
      <Err e={e} />
      {tab === "orders" && (d.orders.length === 0 ? <p className="t-caption text-muted">No orders yet.</p> : <Table head={["Order", "When", "Pharmacy", "Items", "Total", "Paid by", "Status", "Rider", "Rating", "Return"]} rows={d.orders.map((o: Any) => [`#${o.id}`, when(o.at), o.pharmacy, o.items, inr(o.total), o.pay === "cod" ? "Cash" : o.pay?.toUpperCase(), o.status, o.rider ?? "–", o.stars ? `${o.stars}★` : "–", o.ret ?? "–"])} />)}
      {tab === "money" && <div className="space-y-3">
        {d.refunds.length === 0 ? <p className="t-caption text-muted">No refunds.</p> : <Table head={["When", "Order", "Amount", "To", "Status", "How"]} rows={d.refunds.map((r: Any) => [when(r.at), r.orderId ? `#${r.orderId}` : "–", inr(r.amount), r.method === "wallet" ? "MedMate Money" : r.method.toUpperCase(), r.status === "to_pay" ? <Chip key="s" tone="amber">To pay</Chip> : r.status === "paid" ? <Chip key="s" tone="green">Paid</Chip> : <Chip key="s" tone="red">Failed</Chip>, r.rule ? "By rule" : "Approved by staff"])} />}
        {can && <div className="flex flex-wrap items-end gap-2 rounded-xl border border-line p-3">
          <span className="t-caption w-full text-ink-2">Goodwill MedMate Money (your limit {inr(d.creditLimit)}). The customer gets a message. For a refund on an order, open a complaint in Cases.</span>
          <input className={`${field} h-9 w-24`} inputMode="numeric" placeholder="₹" value={cr.amount} onChange={(ev) => setCr({ ...cr, amount: ev.target.value.replace(/\D/g, "").slice(0, 4) })} aria-label="Amount" />
          <input className={`${field} h-9 min-w-64 flex-1`} placeholder="Why (the customer sees this)" value={cr.reason} onChange={(ev) => setCr({ ...cr, reason: ev.target.value })} aria-label="Reason" />
          <Button small disabled={!Number(cr.amount) || cr.reason.trim().length < 5} onClick={async () => { const r = await peopleAct({ action: "wallet_credit", key: custKey, amount: Number(cr.amount), reason: cr.reason }); setE(r.error ?? ""); if (!r.error) { setCr({ amount: "", reason: "" }); reload(); } }}>Add MedMate Money</Button>
        </div>}
      </div>}
      {tab === "cases" && (d.cases.length === 0 ? <p className="t-caption text-muted">No complaints. Open one in the Cases tab.</p> : <Table head={["When", "About", "Order", "What they said", "Status"]} rows={d.cases.map((c: Any) => [when(c.at), c.kind, c.orderId ? `#${c.orderId}` : "–", c.text, c.status === "open" ? <Chip key="s" tone="amber">Open</Chip> : <Chip key="s" tone="green">Resolved</Chip>])} />)}
      {tab === "notes" && <div className="space-y-2">
        {can && <div className="flex gap-2"><input className={`${field} flex-1`} placeholder="Note for colleagues (the customer doesn't see this)" value={note} onChange={(ev) => setNote(ev.target.value)} aria-label="Note" /><Button small tone="secondary" disabled={note.trim().length < 2} onClick={async () => { const r = await peopleAct({ action: "customer_note", key: custKey, text: note }); setE(r.error ?? ""); if (!r.error) { setNote(""); reload(); } }}>Add note</Button></div>}
        {d.notes.length === 0 ? <p className="t-caption text-muted">No notes.</p> : <ul className="space-y-1">{d.notes.map((n: Any, i: number) => <li key={i} className="text-sm"><span className="t-caption text-muted">{n.by}, {when(n.at)}:</span> {n.text}</li>)}</ul>}
      </div>}
      {tab === "privacy" && <p className="text-sm">{Object.keys(d.consent).length ? Object.entries(d.consent).map(([k, v]) => `${k}: ${v ? "yes" : "no"}`).join(" · ") : "No consent choices recorded."} <span className="t-caption block text-muted">Privacy requests are in Compliance → Privacy.</span></p>}
    </Box>
  );
}

// ------------------------------------------------------------------ support chat
type ChatStatus = "all" | "waiting" | "answered" | "closed";
const NOCHAT = { late: false, mine: false, nobody: false, hasCase: false, order: false, unseen: false, lastCustomer: false };
const mins = (m: number) => (m < 1 ? "under 1 min" : `${m} min`);
const SORTS: [string, string][] = [["urgent", "Waiting longest first"], ["newest", "Newest message first"], ["oldest", "Oldest message first"], ["started", "Started most recently"], ["most", "Most messages"], ["reply", "Slowest first reply"], ["name", "Name A–Z"]];
export function SupportChat({ role, me, toCustomer }: { role: string; me: string; toCustomer: (key: string) => void }) {
  const { d, err } = usePeople("view=inbox", 5000);
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  const [status, setStatus] = useState<ChatStatus>("all");
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [period, setPeriod] = useState("");
  const [sort, setSort] = useState("urgent");
  const [f, setF] = useState(NOCHAT);
  const items: Any[] = d?.items ?? [];
  const replyMin: number = d?.replyMin ?? 5;
  const waitMin = (t: Any) => (t.waitingSince ? Math.round((now - t.waitingSince) / 60000) : null);
  const test: Record<keyof typeof NOCHAT, (t: Any) => boolean> = {
    late: (t) => (waitMin(t) ?? -1) >= replyMin, mine: (t) => t.assigned === me || t.staff.includes(me), nobody: (t) => !t.assigned && t.status !== "closed",
    hasCase: (t) => !!t.caseId, order: (t) => t.orders.length > 0, unseen: (t) => t.unseenReply && t.status !== "closed", lastCustomer: (t) => t.lastFrom === "customer",
  };
  const startOfDay = new Date(new Date(now).toDateString()).getTime();
  const inPeriod = (t: Any) => !period || t.lastAt >= (period === "today" ? startOfDay : now - Number(period) * 864e5);
  const base = items.filter((t) => inPeriod(t) && (!who || (who === "-" ? !t.assigned : t.assigned === who)) && (Object.keys(f) as (keyof typeof NOCHAT)[]).every((k) => !f[k] || test[k](t)) && textMatch(q, t.name, t.last4, t.text, t.assigned, ...t.orders));
  const cmp: Record<string, (a: Any, b: Any) => number> = {
    urgent: (a, b) => (a.status === "waiting" ? 0 : 1) - (b.status === "waiting" ? 0 : 1) || (a.status === "waiting" ? a.waitingSince - b.waitingSince : b.lastAt - a.lastAt),
    newest: (a, b) => b.lastAt - a.lastAt, oldest: (a, b) => a.lastAt - b.lastAt, started: (a, b) => b.startedAt - a.startedAt, most: (a, b) => b.count - a.count,
    reply: (a, b) => (b.firstReplyMin ?? -1) - (a.firstReplyMin ?? -1), name: (a, b) => a.name.localeCompare(b.name),
  };
  const shown = base.filter((t) => status === "all" || t.status === status).sort(cmp[sort]);
  const n = (k: keyof typeof NOCHAT) => items.filter(test[k]).length;
  const active = status !== "all" || !!q || !!who || !!period || Object.values(f).some(Boolean);
  const waiting = items.filter((t) => t.status === "waiting");
  const longest = Math.max(0, ...waiting.map((t) => waitMin(t) ?? 0));
  const today = items.filter((t) => t.lastAt >= startOfDay);
  const replies = items.filter((t) => t.firstReplyMin !== null && t.startedAt >= now - 7 * 864e5).map((t) => t.firstReplyMin as number);
  const tiles: [string, string | number, boolean?][] = [
    ["Waiting for us", waiting.length, waiting.length > 0],
    [`Waiting ${replyMin}+ min`, n("late"), n("late") > 0],
    ["Longest wait", waiting.length ? `${longest} min` : "–", longest >= replyMin],
    ["Nobody has taken", n("nobody"), n("nobody") > 0],
    ["Active today", today.length],
    ["Closed today", items.filter((t) => t.closedAt && t.closedAt >= startOfDay).length],
    ["First reply (7 days, avg)", replies.length ? mins(Math.round(replies.reduce((a, b) => a + b, 0) / replies.length)) : "–"],
    ["Became a case", n("hasCase")],
  ];
  const people = countBy(items, (t) => t.assigned);
  const download = () => {
    const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ["Customer", "Mobile", "Status", "With", "Started", "Last message", "Waiting (min)", "Messages", "From customer", "From staff", "First reply (min)", "Orders", "Case", "Last said"];
    const body = shown.map((t) => [t.name, t.phoneMasked, t.status, t.assigned ?? "", when(t.startedAt), when(t.lastAt), waitMin(t) ?? "", t.count, t.fromCustomer, t.fromStaff, t.firstReplyMin ?? "", t.orders.join(" "), t.caseId ? "yes" : "", t.last].map(cell).join(","));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + [head.join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `support-chats-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="space-y-4">
      {d && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {tiles.map(([k, v, warn]) => <div key={k} className={`rounded-xl px-3 py-2 ${warn ? "bg-gold-100 ring-1 ring-gold" : "bg-surface ring-1 ring-line"}`}><dt className="t-caption text-muted">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}
      </dl>}
      <div className="grid gap-4 lg:grid-cols-[420px_1fr]">
        <Box title={`Conversations${d ? ` · ${shown.length} of ${items.length}` : ""}`}
          note={d ? `Conversations appear here once the customer app's chat is connected; that part is not built yet. Waiting ${replyMin}+ minutes turns red. Search looks in names, the last 4 digits, order numbers and what was written.` : undefined}>
          <div className="mb-3 space-y-2">
            <Pills<ChatStatus> label="Status" value={status} set={setStatus} options={[["all", "All", base.length], ["waiting", "Waiting", base.filter((t) => t.status === "waiting").length], ["answered", "Answered", base.filter((t) => t.status === "answered").length], ["closed", "Closed", base.filter((t) => t.status === "closed").length]]} />
            <FilterBar active={active} clear={() => { setStatus("all"); setQ(""); setWho(""); setPeriod(""); setF(NOCHAT); }}>
              <Search value={q} set={setQ} placeholder="Name, last 4 digits, order, words" width="w-full" />
              <Sel label="With" all="Anyone" value={who} set={setWho} options={[["-", "Nobody yet", items.filter((t) => !t.assigned).length], ...people]} />
              <Sel label="Last message" all="Any time" value={period} set={setPeriod} options={[["today", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"]]} />
              <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">{SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
            </FilterBar>
            <div className="flex flex-wrap gap-1.5">
              {([["late", `Waiting ${replyMin}+ min`], ["mine", "Mine"], ["nobody", "Nobody has taken"], ["lastCustomer", "Customer wrote last"], ["unseen", "Reply not seen yet"], ["order", "About an order"], ["hasCase", "Became a case"]] as [keyof typeof NOCHAT, string][]).map(([k, t]) => <Toggle key={k} on={f[k]} set={(v) => setF({ ...f, [k]: v })}>{t} ({n(k)})</Toggle>)}
            </div>
            {shown.length > 0 && <button type="button" className="t-caption font-semibold text-green-700 underline" onClick={download}>Download CSV of these {shown.length}</button>}
          </div>
          <Err e={err} />
          {d && (shown.length === 0 ? <p className="t-caption text-muted">{items.length ? "No conversation matches these filters." : "No conversations."}</p> : <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto">{shown.map((t: Any) => {
            const wait = waitMin(t);
            return <li key={t.key}><button type="button" onClick={() => setOpen(t.key)} className={`w-full px-1 py-2 text-left text-sm hover:bg-surface-2 ${open === t.key ? "bg-surface-2" : ""}`}>
              <span className="flex items-center gap-2"><b className="flex-1 truncate">{t.name}</b>{t.status === "waiting" ? <Chip tone={wait !== null && wait >= replyMin ? "red" : "amber"}>Waiting {wait} min</Chip> : <Chip tone={t.status === "closed" ? "plain" : "green"}>{t.status === "closed" ? "Closed" : "Answered"}</Chip>}</span>
              <span className="t-caption block truncate text-ink-2">{t.lastFrom === "staff" ? "MedMate: " : t.lastFrom === "auto" ? "Automatic: " : ""}{t.last}</span>
              <span className="t-caption flex flex-wrap gap-x-2 text-muted">
                <span>{t.phoneMasked}</span><span>{when(t.lastAt)}</span><span>{t.assigned ? `with ${t.assigned}` : "nobody yet"}</span><span>{t.count} messages</span>
                {t.firstReplyMin !== null && <span>first reply {mins(t.firstReplyMin)}</span>}
                {t.orders.length > 0 && <span>#{t.orders.join(", #")}</span>}
                {t.caseId && <span className="font-semibold text-gold-ink">case opened</span>}
                {t.unseenReply && t.status !== "closed" && <span>reply not seen</span>}
              </span>
            </button></li>;
          })}</ul>)}
        </Box>
        {open ? <Thread key={open} k={open} role={role} quick={d?.quick ?? []} toCustomer={toCustomer} /> : <Box title="Choose a conversation"><p className="t-caption text-muted">Pick a conversation on the left.</p></Box>}
      </div>
    </div>
  );
}
function Thread({ k, role, quick, toCustomer }: { k: string; role: string; quick: string[]; toCustomer: (key: string) => void }) {
  const { d, err, reload } = usePeople(`view=thread&key=${k}`, 4000);
  const [text, setText] = useState("");
  const [kind, setKind] = useState("");
  const [e, setE] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [d?.msgs?.length]);
  if (!d) return <Err e={err} />;
  const can = role !== "support";
  const send = async (t: string) => { const r = await peopleAct({ action: "chat_reply", key: k, text: t }); setE(r.error ?? ""); if (!r.error) { setText(""); reload(); } };
  return (
    <Box title={d.name} note={`${d.phoneMasked} · started ${when(d.startedAt)}${d.assigned ? ` · with ${d.assigned}` : ""}${d.caseId ? " · case opened" : ""}`}
      right={<span className="flex flex-wrap gap-1"><Button small tone="ghost" onClick={() => toCustomer(d.customerKey)}>Customer profile</Button>{can && !d.assigned && <Button small tone="ghost" onClick={async () => { await peopleAct({ action: "chat_set", key: k, assign: true }); reload(); }}>Take it</Button>}{can && d.status !== "closed" && <Button small tone="secondary" onClick={async () => { await peopleAct({ action: "chat_set", key: k, close: true }); reload(); }}>Close chat</Button>}</span>}>
      <div className="mb-3 max-h-[50vh] space-y-2 overflow-y-auto rounded-xl bg-surface-2 p-3">
        {d.msgs.map((m: Any) => (
          <div key={m.id} className={`flex ${m.from === "customer" ? "justify-start" : "justify-end"}`}>
            <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${m.from === "customer" ? "bg-surface" : m.from === "auto" ? "bg-mint-50 italic text-ink-2" : "bg-forest text-white"}`}>
              <p className="whitespace-pre-wrap">{m.text}</p>
              <p className={`t-micro mt-0.5 ${m.from === "staff" ? "text-mint-200" : "text-muted"}`}>{m.from === "customer" ? d.name : m.from === "auto" ? "Automatic" : m.by} · {clock(m.at)}{m.orderId ? ` · about #${m.orderId}` : ""}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <Err e={e} />
      {can && d.status !== "closed" && <>
        <div className="mb-2 flex flex-wrap gap-1.5">{quick.map((q) => <button key={q} type="button" className="rounded-lg bg-surface-2 px-2 py-1 text-xs hover:bg-mint-50" onClick={() => setText(q)}>{q.slice(0, 48)}{q.length > 48 ? "…" : ""}</button>)}</div>
        <form className="flex gap-2" onSubmit={(ev) => { ev.preventDefault(); if (text.trim()) void send(text); }}><textarea className={`${field} h-16 flex-1 py-2`} placeholder="Reply" value={text} onChange={(ev) => setText(ev.target.value.slice(0, 1000))} aria-label="Reply" /><Button type="submit" disabled={!text.trim()}>Send</Button></form>
        {!d.caseId && <div className="mt-3 flex flex-wrap items-center gap-2"><span className="t-caption text-ink-2">A complaint about an order?</span><select className={`${field} h-8`} value={kind} onChange={(ev) => setKind(ev.target.value)} aria-label="Complaint kind"><option value="">Choose…</option>{[["wrong", "Wrong item"], ["missing", "Missing item"], ["damaged", "Damaged or opened pack"], ["overcharged", "Charged too much"], ["late", "Very late"], ["rude", "Rude rider or pharmacy"], ["other", "Something else"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <Button small tone="secondary" disabled={!kind} onClick={async () => { const orderId = [...d.msgs].reverse().find((m: Any) => m.orderId)?.orderId; const r = await peopleAct({ action: "chat_case", key: k, kind, orderId }); setE(r.error ?? ""); if (!r.error) reload(); }}>Open a case from this chat</Button></div>}
      </>}
    </Box>
  );
}
