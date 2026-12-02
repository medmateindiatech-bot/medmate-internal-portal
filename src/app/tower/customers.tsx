"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";
import { Box, date, Err, Table, when } from "./ops";
import { peopleAct, usePeople } from "./riderhub";

/**
 * Customers (tower): search, a profile with orders, money, refunds, cases, chat and staff notes. Health details are
 * never shown here. Support chat: every conversation, longest-waiting first, with quick replies and "open a case".
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function Customers({ role, openKey }: { role: string; openKey?: string | null }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(q), 300); return () => clearTimeout(t); }, [q]);
  const { d, err } = usePeople(`view=customers&q=${encodeURIComponent(term)}`);
  const [open, setOpen] = useState<string | null>(openKey ?? null);
  useEffect(() => { if (openKey) setOpen(openKey); }, [openKey]);
  return (
    <div className="space-y-4">
      <Box title={`Customers${d ? ` · ${d.total}` : ""}`} right={<input className={`${field} h-8 w-72`} placeholder="Name, mobile (4+ digits) or order number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />} note="Most recent first. Numbers are masked; a shift lead or city manager can reveal one (logged).">
        <Err e={err} />
        {d && (d.items.length === 0 ? <p className="t-caption text-muted">No customer matches.</p> : <Table head={["Customer", "Mobile", "Area", "Orders", "Spent", "Last order", "MedMate Money", ""]} rows={d.items.map((c: Any) => [<b key="n">{c.name}</b>, c.phoneMasked, c.area || "–", c.orders, inr(c.spent), c.lastOrder ? date(c.lastOrder) : "–", inr(c.wallet), <Button key="o" small tone="ghost" onClick={() => setOpen(open === c.key ? null : c.key)}>{open === c.key ? "Close" : "Profile"}</Button>])} />)}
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
export function SupportChat({ role, toCustomer }: { role: string; toCustomer: (key: string) => void }) {
  const [status, setStatus] = useState("");
  const { d, err } = usePeople(`view=inbox${status ? `&status=${status}` : ""}`, 5000);
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <Box title="Conversations" right={<select className={`${field} h-8`} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Show"><option value="">All</option><option value="waiting">Waiting for us</option><option value="answered">Answered</option><option value="closed">Closed</option></select>}
        note={d ? `Conversations appear here once the customer app's chat is connected; that part is not built yet. Waiting longer than ${d.replyMin} minutes turns red.` : undefined}>
        <Err e={err} />
        {d && (d.items.length === 0 ? <p className="t-caption text-muted">No conversations.</p> : <ul className="divide-y divide-line">{d.items.map((t: Any) => {
          const wait = t.waitingSince ? Math.round((now - t.waitingSince) / 60000) : null;
          return <li key={t.key}><button type="button" onClick={() => setOpen(t.key)} className={`w-full px-1 py-2 text-left text-sm hover:bg-surface-2 ${open === t.key ? "bg-surface-2" : ""}`}>
            <span className="flex items-center gap-2"><b className="flex-1 truncate">{t.name}</b>{t.status === "waiting" ? <Chip tone={wait !== null && wait >= d.replyMin ? "red" : "amber"}>Waiting {wait} min</Chip> : <Chip tone={t.status === "closed" ? "plain" : "green"}>{t.status === "closed" ? "Closed" : "Answered"}</Chip>}</span>
            <span className="t-caption block truncate text-ink-2">{t.last}</span>
            <span className="t-caption text-muted">{t.phoneMasked} · {clock(t.lastAt)}{t.assigned ? ` · ${t.assigned}` : ""}</span>
          </button></li>;
        })}</ul>)}
      </Box>
      {open ? <Thread key={open} k={open} role={role} quick={d?.quick ?? []} toCustomer={toCustomer} /> : <Box title="Choose a conversation"><p className="t-caption text-muted">Pick a conversation on the left.</p></Box>}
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
