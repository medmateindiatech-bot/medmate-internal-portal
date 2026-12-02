"use client";

import { useEffect, useState } from "react";
import { Button, Chip, clock, field, inr } from "./kit";
import { Box, Err, opsAct, useOps } from "./ops";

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

export function Cases({ role }: { role: string }) {
  const [status, setStatus] = useState("open");
  const { d, err, reload } = useOps(`view=cases${status ? `&status=${status}` : ""}`);
  const [now, setNow] = useState(() => Date.now());
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const can = role !== "support";
  const c = d?.items.find((x: Any) => x.id === openId);
  return (
    <div className="space-y-4">
      <Box title="Customer cases" right={<>
        <select className={`${field} h-8`} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Show"><option value="open">Open</option><option value="resolved">Resolved</option><option value="">All</option></select>
        {can && <Button small onClick={() => setAdding(!adding)}>{adding ? "Close" : "New case"}</Button>}
      </>} note={d ? `Every complaint gets a case, answered within ${d.caseHours} hours (Settings). A 1 or 2 star rating opens one by itself. Refunds up to ${inr(d.autoRefundUpTo)} for a wrong, missing, damaged, overcharged or very late order are approved by rule if it's the customer's first refund in 30 days; anything else needs a shift lead or city manager.` : undefined}>
        <Err e={err} />
        {adding && d && <NewCase kinds={d.kinds} sources={d.sources} done={(id) => { setAdding(false); setStatus("open"); setOpenId(id); reload(); }} />}
        {d && (d.items.length === 0 ? <p className="t-caption text-muted">No cases.</p> : (
          <ul className="divide-y divide-line">{d.items.map((x: Any) => {
            const l = left(x.dueAt, now);
            return (
              <li key={x.id}>
                <button type="button" onClick={() => setOpenId(openId === x.id ? null : x.id)} className={`flex w-full flex-wrap items-center gap-2 px-1 py-2.5 text-left text-sm hover:bg-surface-2 ${openId === x.id ? "bg-surface-2" : ""}`}>
                  <Chip tone={x.status === "resolved" ? "green" : l.tone}>{x.status === "resolved" ? "Resolved" : l.text}</Chip>
                  <b>{x.kindName}</b>
                  <span className="text-ink-2">{x.orderId ? `#${x.orderId}` : x.phone}</span>
                  <span className="t-caption text-muted">{x.sourceName} · {when(x.at)}{x.owner ? ` · ${x.owner}` : ""}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{x.text}</span>
                </button>
              </li>
            );
          })}</ul>
        ))}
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
