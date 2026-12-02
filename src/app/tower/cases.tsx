"use client";

import { useEffect, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";
import { Box, Err, iso, opsAct, useOps } from "./ops";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Toggle, textMatch, type Col } from "./grid";

/**
 * Customer support cases (Tier 2): complaints from calls, WhatsApp, email and low ratings, each with a deadline,
 * notes and a resolution. Refunds within the rule are approved at once; others need a shift lead or city manager.
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const when = (t: number) => `${new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${clock(t)}`;
const left = (due: number, now: number) => {
  const m = Math.round((due - now) / 60000);
  const h = Math.floor(Math.abs(m) / 60), mm = Math.abs(m) % 60;
  const t = h ? `${h} h ${mm} min` : `${mm} min`;
  return m >= 0 ? { text: `${t} left`, tone: m < 120 ? "amber" as const : "plain" as const } : { text: `${t} overdue`, tone: "red" as const };
};

type CaseStatus = "open" | "overdue" | "soon" | "resolved" | "all";
const NOCASE = { mine: false, nobody: false, order: false, toPay: false, rule: false, late: false, noNotes: false, money: false };
const RES: Record<string, string> = { refund: "Refund", credit: "MedMate Money", replace: "Replacement", none: "No action" };
const dur = (m: number) => (m < 1 ? "under 1 min" : m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 1440)} days`);

export function Cases({ role, me }: { role: string; me: string }) {
  const [period, setPeriod] = useState("30");
  const [now, setNow] = useState(() => Date.now());
  const { d, err, reload } = useOps(`view=cases&from=${iso(now - Number(period) * 864e5)}&to=${iso(now)}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState<CaseStatus>("open");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState({ kind: "", source: "", owner: "", pharmacy: "", rider: "", res: "" });
  const [f, setF] = useState(NOCASE);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { const t = setInterval(reload, 30000); return () => clearInterval(t); }, [reload]);
  const can = role !== "support";
  const items: Any[] = d?.items ?? [];
  const c = items.find((x) => x.id === openId);
  const isOver = (x: Any) => x.status === "open" && x.dueAt < now;
  const test: Record<keyof typeof NOCASE, (x: Any) => boolean> = {
    mine: (x) => x.owner === me, nobody: (x) => !x.owner, order: (x) => !!x.orderId, toPay: (x) => x.refundStatus === "to_pay", rule: (x) => !!x.resolution?.rule,
    late: (x) => !!x.resolution && x.resolution.at > x.dueAt, noNotes: (x) => x.notes.length === 0, money: (x) => !!x.resolution?.amount,
  };
  const inStatus = (x: Any, st: CaseStatus) => st === "all" || (st === "open" ? x.status === "open" : st === "overdue" ? isOver(x) : st === "soon" ? x.status === "open" && x.dueAt >= now && x.dueAt - now < 2 * 3600e3 : x.status === "resolved");
  const base = items.filter((x) => (!sel.kind || x.kind === sel.kind) && (!sel.source || x.source === sel.source) && (!sel.owner || (sel.owner === "-" ? !x.owner : x.owner === sel.owner))
    && (!sel.pharmacy || x.pharmacy === sel.pharmacy) && (!sel.rider || x.rider === sel.rider) && (!sel.res || (sel.res === "-" ? !x.resolution : x.resolution?.kind === sel.res))
    && (Object.keys(f) as (keyof typeof NOCASE)[]).every((k) => !f[k] || test[k](x))
    && textMatch(q, x.text, x.orderId, x.last4, x.customer, x.id.slice(-6), x.kindName, x.pharmacy, x.rider, x.owner, ...x.notes.map((n: Any) => n.text), x.resolution?.note));
  const shown = base.filter((x) => inStatus(x, status));
  const n = (k: keyof typeof NOCASE) => items.filter(test[k]).length;
  const active = status !== "open" || !!q || Object.values(sel).some(Boolean) || Object.values(f).some(Boolean);
  const inPeriod = items.filter((x) => x.at >= now - Number(period) * 864e5);
  const resolved = inPeriod.filter((x) => x.resolution);
  const onTime = resolved.filter((x) => x.resolution.at <= x.dueAt).length;
  const avgMin = resolved.length ? Math.round(resolved.reduce((t, x) => t + (x.resolution.at - x.at), 0) / resolved.length / 60000) : null;
  const sumOf = (k: string) => resolved.filter((x) => x.resolution.kind === k).reduce((t, x) => t + (x.resolution.amount ?? 0), 0);
  const label = `${period} days`;
  const tiles: [string, string | number, boolean?][] = [
    ["Open now", items.filter((x) => x.status === "open").length],
    ["Overdue", items.filter(isOver).length, items.some(isOver)],
    ["Due in 2 hours", items.filter((x) => inStatus(x, "soon")).length, items.some((x) => inStatus(x, "soon"))],
    [`Opened (${label})`, inPeriod.length],
    [`Resolved (${label})`, resolved.length],
    ["Resolved in time", resolved.length ? `${Math.round((onTime / resolved.length) * 100)}%` : "–", resolved.length > 0 && onTime / resolved.length < 0.9],
    ["Average time to resolve", avgMin === null ? "–" : dur(avgMin)],
    [`Refunded (${label})`, inr(sumOf("refund"))],
    [`MedMate Money given (${label})`, inr(sumOf("credit"))],
    ["Refunds still to pay", n("toPay"), n("toPay") > 0],
    [`From low ratings (${label})`, inPeriod.filter((x) => x.source === "rating").length],
  ];
  const cols: Col<Any>[] = [
    { key: "due", label: "Due", sort: (x) => (x.status === "open" ? x.dueAt : null), csv: (x) => (x.status === "open" ? left(x.dueAt, now).text : "Resolved"), render: (x) => { const l = left(x.dueAt, now); return <Chip tone={x.status === "resolved" ? "green" : l.tone}>{x.status === "resolved" ? "Resolved" : l.text}</Chip>; } },
    { key: "at", label: "Opened", sort: (x) => x.at, csv: (x) => when(x.at), render: (x) => <span className="whitespace-nowrap">{when(x.at)}</span> },
    { key: "kind", label: "About", sort: (x) => x.kindName, render: (x) => <b>{x.kindName}</b> },
    { key: "source", label: "Came by", sort: (x) => x.sourceName, render: (x) => x.sourceName },
    { key: "order", label: "Order", sort: (x) => x.orderId ?? null, csv: (x) => x.orderId ?? "", render: (x) => x.orderId ? <span className="whitespace-nowrap">#{x.orderId}{x.orderTotal !== null && <span className="t-micro block text-muted">{inr(x.orderTotal)}{x.orderPay === "cod" ? " · cash" : x.orderPay ? ` · ${String(x.orderPay).toUpperCase()}` : ""}</span>}</span> : "–" },
    { key: "customer", label: "Customer", sort: (x) => x.customer ?? x.last4, csv: (x) => `${x.customer ?? ""} ${x.phone}`, render: (x) => <span className="whitespace-nowrap">{x.customer ?? ""}<span className="t-micro block text-muted">{x.phone}</span></span> },
    { key: "pharmacy", label: "Pharmacy", sort: (x) => x.pharmacy ?? null, csv: (x) => x.pharmacy ?? "", render: (x) => x.pharmacy ?? "–" },
    { key: "rider", label: "Rider", sort: (x) => x.rider ?? null, csv: (x) => x.rider ?? "", render: (x) => x.rider ?? "–" },
    { key: "text", label: "What they said", csv: (x) => x.text, render: (x) => <span className="line-clamp-2 block max-w-[22rem] text-ink-2" title={x.text}>{x.text}</span> },
    { key: "owner", label: "With", sort: (x) => x.owner ?? null, csv: (x) => x.owner ?? "", render: (x) => x.owner ?? <span className="text-muted">Nobody</span> },
    { key: "notes", label: "Notes", sort: (x) => x.notes.length, csv: (x) => x.notes.length, render: (x) => x.notes.length ? <span>{x.notes.length}<span className="t-micro block text-muted">last {when(x.lastNoteAt)}</span></span> : <span className="text-muted">0</span> },
    { key: "res", label: "Resolved with", sort: (x) => (x.resolution ? RES[x.resolution.kind] : null), csv: (x) => (x.resolution ? `${RES[x.resolution.kind]}${x.resolution.rule ? " (by rule)" : ""}` : ""), render: (x) => x.resolution ? <span>{RES[x.resolution.kind]}{x.resolution.amount ? ` ${inr(x.resolution.amount)}` : ""}{x.resolution.method && x.resolution.kind === "refund" ? <span className="t-micro block text-muted">to {x.resolution.method === "wallet" ? "MedMate Money" : x.resolution.method.toUpperCase()}{x.resolution.rule ? " · by rule" : ""}</span> : x.resolution.rule ? <span className="t-micro block text-muted">by rule</span> : null}</span> : "–" },
    { key: "amount", label: "Amount", sort: (x) => x.resolution?.amount ?? null, csv: (x) => x.resolution?.amount ?? "", render: (x) => (x.resolution?.amount ? inr(x.resolution.amount) : "–") },
    { key: "refund", label: "Refund paid", sort: (x) => x.refundStatus, csv: (x) => x.refundStatus ?? "", render: (x) => x.refundStatus === "to_pay" ? <Chip tone="amber">To pay</Chip> : x.refundStatus === "paid" ? <Chip tone="green">Paid</Chip> : x.refundStatus === "failed" ? <Chip tone="red">Failed</Chip> : "–" },
    { key: "took", label: "Took", sort: (x) => (x.resolution ? x.resolution.at - x.at : null), csv: (x) => (x.resolution ? Math.round((x.resolution.at - x.at) / 60000) : ""), render: (x) => x.resolution ? <span className={x.resolution.at > x.dueAt ? "font-semibold text-red" : ""}>{dur(Math.round((x.resolution.at - x.at) / 60000))}{x.resolution.at > x.dueAt ? " · late" : ""}<span className="t-micro block font-normal text-muted">by {x.resolution.by}</span></span> : "–" },
    { key: "ref", label: "Ref", sort: (x) => x.id.slice(-6).toUpperCase(), render: (x) => <span className="font-mono text-xs">{x.id.slice(-6).toUpperCase()}</span> },
    { key: "open", label: "", render: (x) => <Button small tone="ghost" onClick={() => setOpenId(openId === x.id ? null : x.id)}>{openId === x.id ? "Close" : "Open"}</Button> },
  ];
  const S = (k: keyof typeof sel) => (v: string) => setSel({ ...sel, [k]: v });
  return (
    <div className="space-y-4">
      {d && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {tiles.map(([k, v, warn]) => <div key={k} className={`rounded-xl px-3 py-2 ${warn ? "bg-gold-100 ring-1 ring-gold" : "bg-surface ring-1 ring-line"}`}><dt className="t-caption text-muted">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}
      </dl>}
      <Box title={`Customer cases${d ? ` · ${shown.length} shown` : ""}`} right={<>
        <Pills label="Opened in" value={period} set={setPeriod} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "1 year"]]} />
        {can && <Button small onClick={() => setAdding(!adding)}>{adding ? "Close" : "New case"}</Button>}
      </>} note={d ? `Every complaint gets a case, answered within ${d.caseHours} hours (Settings). A 1 or 2 star rating opens one by itself. Refunds up to ${inr(d.autoRefundUpTo)} for a wrong, missing, damaged, overcharged or very late order are approved by rule if it's the customer's first refund in 30 days; anything else needs a shift lead or city manager. Open cases are always shown, whenever they were opened. Payments to customers are in Operations → Refunds and cash.` : undefined}>
        <Err e={err} />
        {adding && d && <NewCase kinds={d.kinds} sources={d.sources} done={(id) => { setAdding(false); setStatus("open"); setOpenId(id); reload(); }} />}
        {d && <div className="mb-3 space-y-2">
          <Pills<CaseStatus> label="Status" value={status} set={setStatus} options={[["open", "Open", base.filter((x) => inStatus(x, "open")).length], ["overdue", "Overdue", base.filter(isOver).length], ["soon", "Due in 2 hours", base.filter((x) => inStatus(x, "soon")).length], ["resolved", "Resolved", base.filter((x) => x.status === "resolved").length], ["all", "All", base.length]]} />
          <FilterBar active={active} clear={() => { setStatus("open"); setQ(""); setSel({ kind: "", source: "", owner: "", pharmacy: "", rider: "", res: "" }); setF(NOCASE); }}>
            <Search value={q} set={setQ} placeholder="Words, order, last 4 digits, ref, notes" width="w-64" />
            <Sel label="About" all="Any complaint" value={sel.kind} set={S("kind")} options={countBy(items, (x) => x.kind, (k) => d.kinds[k])} />
            <Sel label="Came by" all="Any way in" value={sel.source} set={S("source")} options={countBy(items, (x) => x.source, (k) => d.sources[k])} />
            <Sel label="With" all="Anyone" value={sel.owner} set={S("owner")} options={[["-", "Nobody", items.filter((x) => !x.owner).length], ...countBy(items, (x) => x.owner)]} />
            <Sel label="Pharmacy" all="Any pharmacy" value={sel.pharmacy} set={S("pharmacy")} options={countBy(items, (x) => x.pharmacy)} />
            <Sel label="Rider" all="Any rider" value={sel.rider} set={S("rider")} options={countBy(items, (x) => x.rider)} />
            <Sel label="Resolved with" all="Any outcome" value={sel.res} set={S("res")} options={[["-", "Not resolved yet", items.filter((x) => !x.resolution).length], ...countBy(items, (x) => x.resolution?.kind, (k) => RES[k])]} />
          </FilterBar>
          <div className="flex flex-wrap gap-1.5">
            {([["mine", "Mine"], ["nobody", "Nobody has it"], ["order", "About an order"], ["noNotes", "No notes yet"], ["money", "Money given"], ["toPay", "Refund still to pay"], ["rule", "Approved by rule"], ["late", "Resolved late"]] as [keyof typeof NOCASE, string][]).map(([k, t]) => <Toggle key={k} on={f[k]} set={(v) => setF({ ...f, [k]: v })}>{t} ({n(k)})</Toggle>)}
          </div>
        </div>}
        {d && <DataTable rows={shown} cols={cols} rowKey={(x) => x.id} initialSort={["due", "asc"]} csvName="complaints" empty={items.length ? "No case matches these filters." : "No cases."}
          rowClass={(x) => (openId === x.id ? "bg-surface-2" : isOver(x) ? "bg-red/5" : "")} />}
      </Box>
      {c && <CaseView key={c.id} c={c} role={role} done={reload} />}
    </div>
  );
}

function NewCase({ kinds, sources, done }: { kinds: Record<string, string>; sources: Record<string, string>; done: (id: string) => void }) {
  const [f, setF] = useState({ orderId: "", phone: "", kind: "", source: "call", text: "" });
  const [e, setE] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mb-4 grid gap-3 rounded-xl bg-surface-2 p-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Order number</span><input className={field} placeholder="e.g. NM-AB1234" value={f.orderId} onChange={(ev) => setF({ ...f, orderId: ev.target.value.toUpperCase().slice(0, 24) })} /></label>
      <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">or customer mobile</span><input className={field} inputMode="numeric" value={f.phone} onChange={(ev) => setF({ ...f, phone: ev.target.value.replace(/\D/g, "").slice(0, 10) })} /></label>
      <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">What it's about</span><select className={field} value={f.kind} onChange={(ev) => setF({ ...f, kind: ev.target.value })}><option value="">Choose…</option>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">How they got in touch</span><select className={field} value={f.source} onChange={(ev) => setF({ ...f, source: ev.target.value })}>{Object.entries(sources).filter(([k]) => k !== "rating").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="text-ink-2">What the customer said</span><textarea className={`${field} h-20 py-2`} value={f.text} onChange={(ev) => setF({ ...f, text: ev.target.value.slice(0, 1000) })} /></label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button disabled={busy || !f.kind || f.text.trim().length < 5 || (!f.orderId && f.phone.length !== 10)} onClick={async () => { setBusy(true); const r = await opsAct({ action: "case_open", ...f }); setBusy(false); setE(r.error ?? ""); if (!r.error) done(r.data.id); }}>Open case</Button>
        <span className="t-caption text-muted">The customer gets a message with the case reference.</span>
      </div>
      <Err e={e} />
    </div>
  );
}

function CaseView({ c, role, done }: { c: Any; role: string; done: () => void }) {
  const can = role !== "support";
  const [note, setNote] = useState("");
  const [r, setR] = useState({ kind: "", amount: "", method: "upi", note: "" });
  const [rule, setRule] = useState<{ ok: boolean; why: string } | null>(null);
  const [e, setE] = useState("");
  const money = r.kind === "refund" || r.kind === "credit";
  useEffect(() => {
    setRule(null);
    const amt = Number(r.amount);
    if (!money || !amt) return;
    const t = setTimeout(() => { fetch(`/api/tower/ops?view=case_rule&id=${c.id}&amount=${amt}`, { cache: "no-store" }).then((x) => x.json()).then(setRule).catch(() => {}); }, 300);
    return () => clearTimeout(t);
  }, [r.amount, money, c.id]);
  const needsLead = money && rule && !rule.ok && role === "agent";
  return (
    <Box title={`${c.kindName}${c.orderId ? ` · #${c.orderId}` : ""}`} note={`${c.sourceName} · opened ${when(c.at)} · customer ${c.phone} · ref ${c.id.slice(-6).toUpperCase()}`}>
      <p className="mb-3 whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm">{c.text}</p>
      {c.notes.length > 0 && <ul className="mb-3 space-y-1.5">{c.notes.map((n: Any, i: number) => <li key={i} className="text-sm"><span className="t-caption text-muted">{n.by}, {when(n.at)}:</span> {n.text}</li>)}</ul>}
      {can && c.status === "open" && (
        <div className="mb-4 flex gap-2"><input className={`${field} flex-1`} placeholder="Add a note (what you checked, who you called)" value={note} onChange={(ev) => setNote(ev.target.value)} aria-label="Note" />
          <Button tone="secondary" disabled={note.trim().length < 2} onClick={async () => { const x = await opsAct({ action: "case_note", id: c.id, text: note }); setE(x.error ?? ""); if (!x.error) { setNote(""); done(); } }}>Add note</Button></div>
      )}
      {c.resolution ? (
        <p className="rounded-lg bg-mint-50 p-3 text-sm"><b>{({ refund: "Refunded", credit: "MedMate Money credit", replace: "Replacement sent", none: "No action" } as Record<string, string>)[c.resolution.kind]}{c.resolution.amount ? ` ${inr(c.resolution.amount)}` : ""}</b>{c.resolution.rule ? " (approved by rule)" : ""} · {c.resolution.by}, {when(c.resolution.at)}<span className="block text-ink-2">Told the customer: {c.resolution.note}</span></p>
      ) : can && (
        <div className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Resolve with</span><select className={field} value={r.kind} onChange={(ev) => setR({ ...r, kind: ev.target.value })}><option value="">Choose…</option><option value="refund">Refund</option><option value="credit">MedMate Money credit</option><option value="replace">Send a replacement</option><option value="none">No action needed</option></select></label>
          {money && <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Amount (₹)</span><input className={field} inputMode="numeric" value={r.amount} onChange={(ev) => setR({ ...r, amount: ev.target.value.replace(/\D/g, "").slice(0, 4) })} /></label>}
          {r.kind === "refund" && <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Refund to</span><select className={field} value={r.method} onChange={(ev) => setR({ ...r, method: ev.target.value })}><option value="upi">UPI (Finance pays)</option><option value="bank">Bank account (Finance pays)</option><option value="wallet">MedMate Money (at once)</option></select></label>}
          {money && rule && <p className={`t-caption sm:col-span-3 ${rule.ok ? "text-green-700" : "text-gold-ink"}`}>{rule.ok ? "Within the refund rule: approved at once." : `Not within the rule: ${rule.why}.${role === "agent" ? " Above your credit limit, a shift lead or city manager must resolve this." : " You're approving it yourself."}`}</p>}
          <label className="flex flex-col gap-1 text-sm sm:col-span-3"><span className="text-ink-2">What you told the customer (they get this as a message)</span><input className={field} value={r.note} onChange={(ev) => setR({ ...r, note: ev.target.value.slice(0, 500) })} /></label>
          <div className="sm:col-span-3"><Button tone={needsLead ? "secondary" : "primary"} disabled={!r.kind || r.note.trim().length < 5 || (money && !Number(r.amount))} onClick={async () => { const x = await opsAct({ action: "case_resolve", id: c.id, kind: r.kind, amount: Number(r.amount) || undefined, method: r.method, note: r.note }); setE(x.error ?? ""); if (!x.error) done(); }}>Resolve case</Button></div>
        </div>
      )}
      <Err e={e} />
    </Box>
  );
}
