"use client";

import { useEffect, useState } from "react";
import { Button, Chip, clock, field, inr, post, type Snap } from "./kit";
import { Box, Err, iso, useOps, when } from "./ops";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Toggle, textMatch, type Col } from "./grid";

/**
 * Returns queue (spec item 15, moved here from the /review desk). Problems customers reported on delivered orders:
 * wrong, damaged, missing or expired items, within 2 days. The pharmacist's judgement decides; opened and cold-chain
 * items are not taken back for resale. Refunds above the approval amount go to a second person.
 */
const REASON: Record<string, string> = { wrong: "Wrong item", damaged: "Damaged or seal broken", missing: "Item missing", expired: "Expired or near expiry" };

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type RetStatus = "all" | "reported" | "replacing" | "refunded" | "replaced" | "declined";
const STATUS_NAME: Record<string, [string, "amber" | "green" | "red" | "plain" | "forest"]> = { reported: ["Waiting for a decision", "amber"], replacing: ["Replacement on its way", "amber"], refunded: ["Refunded", "green"], replaced: ["Replaced", "green"], declined: ["Declined", "red"] };
const NORET = { pickupDue: false, picked: false, approval: false, cash: false, note: false };
const hrs = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.round(h * 10) / 10} h`);

export function Returns({ snap, onDone, open }: { snap: Snap; onDone: (m: string) => void; open: (id: string) => void }) {
  const [period, setPeriod] = useState("30");
  const today = iso(snap.now);
  const { d, err, reload } = useOps(`view=returns&from=${iso(snap.now - (Number(period) - 1) * 864e5)}&to=${today}`);
  const waitingCount = snap.returns.length;
  useEffect(() => { reload(); }, [waitingCount, reload]);
  const [status, setStatus] = useState<RetStatus>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState({ reason: "", want: "", pharmacy: "", rider: "", refundTo: "" });
  const [f, setF] = useState(NORET);
  const [cardSort, setCardSort] = useState("oldest");
  const items: Any[] = d?.items ?? [];
  const approval = (orderId: string) => snap.approvals.some((a) => a.orderId === orderId && a.kind === "refund");
  const test: Record<keyof typeof NORET, (r: Any) => boolean> = {
    pickupDue: (r) => r.pickup && !r.pickedAt && r.status !== "declined", picked: (r) => !!r.pickedAt, approval: (r) => approval(r.orderId), cash: (r) => r.pay === "cod", note: (r) => !!r.note,
  };
  const keep = (r: Any) => (!sel.reason || r.reason === sel.reason) && (!sel.want || r.want === sel.want) && (!sel.pharmacy || r.pharmacy === sel.pharmacy) && (!sel.rider || r.rider === sel.rider)
    && (!sel.refundTo || r.refundTo === sel.refundTo) && (Object.keys(NORET) as (keyof typeof NORET)[]).every((k) => !f[k] || test[k](r))
    && textMatch(q, r.orderId, r.id, r.customer, r.last4, r.pharmacy, r.rider, r.note, r.decision, ...r.items);
  const base = items.filter(keep);
  const shown = base.filter((r) => status === "all" || r.status === status);
  const n = (k: keyof typeof NORET) => items.filter(test[k]).length;
  const active = status !== "all" || !!q || Object.values(sel).some(Boolean) || Object.values(f).some(Boolean);
  // The decision cards: returns still waiting, with the same filters; matched to this period's list by order number.
  const byOrder = new Map(items.map((r) => [r.orderId, r]));
  const cards = snap.returns.filter((r) => { const x = byOrder.get(r.orderId); return !x || keep(x); }).sort((a, b) => {
    if (cardSort === "newest") return b.ret.at - a.ret.at;
    if (cardSort === "value") return (byOrder.get(b.orderId)?.value ?? 0) - (byOrder.get(a.orderId)?.value ?? 0);
    if (cardSort === "pharmacy") return a.phName.localeCompare(b.phName);
    return a.ret.at - b.ret.at;
  });
  const inPeriod = items.filter((r) => r.at >= snap.now - Number(period) * 864e5);
  const decided = inPeriod.filter((r) => r.decidedAt);
  const avgDecide = decided.length ? decided.reduce((t, r) => t + (r.decidedAt - r.at), 0) / decided.length / 3600e3 : null;
  const oldestWait = Math.max(0, ...snap.returns.filter((r) => r.ret.status === "reported").map((r) => snap.now - r.ret.at)) / 3600e3;
  const count = (st: string) => inPeriod.filter((r) => r.status === st).length;
  const label = `${period} days`;
  const tiles: [string, string | number, boolean?][] = [
    ["Waiting for a decision", snap.returns.filter((r) => r.ret.status === "reported").length, snap.returns.some((r) => r.ret.status === "reported")],
    ["Oldest waiting", oldestWait ? hrs(oldestWait) : "–", oldestWait > 12],
    ["Waiting for a second person", snap.returns.filter((r) => approval(r.orderId)).length],
    ["Replacements on their way", snap.returns.filter((r) => r.ret.status === "replacing").length],
    ["Rider still to collect", n("pickupDue"), n("pickupDue") > 0],
    [`Reported (${label})`, inPeriod.length],
    [`Refunded (${label})`, `${count("refunded")} · ${inr(inPeriod.reduce((t, r) => t + (r.status === "refunded" ? r.amount ?? 0 : 0), 0))}`],
    [`Replaced (${label})`, count("replaced") + count("replacing")],
    [`Declined (${label})`, inPeriod.length ? `${count("declined")} · ${Math.round((count("declined") / inPeriod.length) * 100)}%` : 0],
    ["Average time to decide", avgDecide === null ? "–" : hrs(avgDecide)],
  ];
  const cols: Col<Any>[] = [
    { key: "status", label: "Status", sort: (r) => ["reported", "replacing", "refunded", "replaced", "declined"].indexOf(r.status), csv: (r) => STATUS_NAME[r.status]?.[0] ?? r.status, render: (r) => <span><Chip tone={STATUS_NAME[r.status]?.[1] ?? "plain"}>{STATUS_NAME[r.status]?.[0] ?? r.status}</Chip>{approval(r.orderId) && <span className="t-micro block text-gold-ink">waiting for a second person</span>}</span> },
    { key: "at", label: "Reported", sort: (r) => r.at, csv: (r) => when(r.at), render: (r) => <span className="whitespace-nowrap">{when(r.at)}{r.afterHours !== null && <span className="t-micro block text-muted">{hrs(r.afterHours)} after delivery</span>}</span> },
    { key: "order", label: "Order", sort: (r) => r.orderId, render: (r) => <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(r.orderId)}>#{r.orderId}</button> },
    { key: "reason", label: "Reason", sort: (r) => REASON[r.reason] ?? r.reason, render: (r) => <b>{REASON[r.reason] ?? r.reason}</b> },
    { key: "want", label: "Wants", sort: (r) => r.want, csv: (r) => (r.want === "refund" ? "Refund" : "Replacement"), render: (r) => (r.want === "refund" ? "Refund" : "Replacement") },
    { key: "items", label: "Items", sort: (r) => r.qty, csv: (r) => r.items.join("; "), render: (r) => <span className="block max-w-[16rem] text-ink-2">{r.items.join(", ")}</span> },
    { key: "value", label: "Value", sort: (r) => r.value, render: (r) => inr(r.value) },
    { key: "customer", label: "Customer", sort: (r) => r.customer || r.last4, csv: (r) => `${r.customer} ${r.phone}`, render: (r) => <span className="whitespace-nowrap">{r.customer}<span className="t-micro block text-muted">{r.phone}</span></span> },
    { key: "pharmacy", label: "Pharmacy", sort: (r) => r.pharmacy, render: (r) => r.pharmacy || "–" },
    { key: "rider", label: "Delivered by", sort: (r) => r.rider ?? null, csv: (r) => r.rider ?? "", render: (r) => r.rider ?? "–" },
    { key: "pay", label: "Paid by", sort: (r) => r.pay, csv: (r) => r.pay, render: (r) => <span>{r.pay === "cod" ? "Cash" : r.pay.toUpperCase()}<span className="t-micro block text-muted">order {inr(r.orderTotal)}</span></span> },
    { key: "amount", label: "Refund", sort: (r) => r.amount, csv: (r) => r.amount ?? "", render: (r) => r.amount !== null ? <span>{inr(r.amount)}<span className="t-micro block text-muted">to {r.refundTo === "wallet" ? "MedMate Money" : "original payment"}</span></span> : "–" },
    { key: "pickup", label: "Collect item", sort: (r) => (r.pickup ? (r.pickedAt ? 2 : 1) : 0), csv: (r) => (r.pickup ? (r.pickedAt ? `collected by ${r.pickedBy ?? ""}` : "to collect") : "no"), render: (r) => !r.pickup ? "–" : r.pickedAt ? <span className="text-green-700">Collected<span className="t-micro block text-muted">{r.pickedBy ? `${r.pickedBy}, ` : ""}{when(r.pickedAt)}</span></span> : r.status === "declined" ? "–" : <Chip tone="amber">To collect</Chip> },
    { key: "decided", label: "Decided", sort: (r) => r.decidedAt, csv: (r) => (r.decidedAt ? when(r.decidedAt) : ""), render: (r) => r.decidedAt ? <span className="whitespace-nowrap">{when(r.decidedAt)}<span className="t-micro block text-muted">after {hrs((r.decidedAt - r.at) / 3600e3)}</span></span> : "–" },
    { key: "said", label: "Customer wrote / we said", csv: (r) => [r.note, r.decision].filter(Boolean).join(" | "), render: (r) => <span className="block max-w-[18rem] text-ink-2">{r.note && <span className="block">“{r.note}”</span>}{r.decision && <span className="t-caption block text-muted">We said: {r.decision}</span>}{!r.note && !r.decision && "–"}</span> },
  ];
  const S = (k: keyof typeof sel) => (v: string) => setSel({ ...sel, [k]: v });
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        {tiles.map(([k, v, warn]) => <div key={k} className={`rounded-xl px-3 py-2 ${warn ? "bg-gold-100 ring-1 ring-gold" : "bg-surface ring-1 ring-line"}`}><dt className="t-caption text-muted">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}
      </dl>
      <div className="space-y-2 rounded-2xl border border-line bg-surface p-3">
        <FilterBar active={active} clear={() => { setStatus("all"); setQ(""); setSel({ reason: "", want: "", pharmacy: "", rider: "", refundTo: "" }); setF(NORET); }}>
          <Search value={q} set={setQ} placeholder="Order, customer, last 4 digits, medicine, words" width="w-72" />
          <Sel label="Reason" all="Any reason" value={sel.reason} set={S("reason")} options={countBy(items, (r) => r.reason, (k) => REASON[k] ?? k)} />
          <Sel label="Wants" all="Refund or replacement" value={sel.want} set={S("want")} options={countBy(items, (r) => r.want, (k) => (k === "refund" ? "Wants a refund" : "Wants a replacement"))} />
          <Sel label="Pharmacy" all="Any pharmacy" value={sel.pharmacy} set={S("pharmacy")} options={countBy(items, (r) => r.pharmacy)} />
          <Sel label="Delivered by" all="Any rider" value={sel.rider} set={S("rider")} options={countBy(items, (r) => r.rider)} />
          <Sel label="Refunded to" all="Any refund method" value={sel.refundTo} set={S("refundTo")} options={countBy(items, (r) => r.refundTo, (k) => (k === "wallet" ? "MedMate Money" : "Original payment"))} />
        </FilterBar>
        <div className="flex flex-wrap gap-1.5">
          {([["pickupDue", "Rider still to collect"], ["picked", "Item collected"], ["approval", "Waiting for a second person"], ["cash", "Cash orders"], ["note", "Customer wrote a note"]] as [keyof typeof NORET, string][]).map(([k, t]) => <Toggle key={k} on={f[k]} set={(v) => setF({ ...f, [k]: v })}>{t} ({n(k)})</Toggle>)}
        </div>
      </div>
      <Box title={`Waiting for you · ${cards.length}${cards.length !== snap.returns.length ? ` of ${snap.returns.length}` : ""}`} right={snap.returns.length > 1 ? <select className={`${field} h-8`} value={cardSort} onChange={(e) => setCardSort(e.target.value)} aria-label="Sort returns waiting"><option value="oldest">Oldest first</option><option value="newest">Newest first</option><option value="value">Highest value first</option><option value="pharmacy">By pharmacy</option></select> : undefined}
        note="Customers can report a problem up to 2 days after delivery. The pharmacist's judgement decides; opened and cold-chain items are not taken back for resale.">
        {!snap.returns.length ? <p className="t-caption text-muted">No returns waiting. New ones appear here.</p> : !cards.length ? <p className="t-caption text-muted">No waiting return matches these filters.</p> : (
          <div className="grid gap-3 lg:grid-cols-2">{cards.map((r) => <ReturnCard key={r.orderId} r={r} snap={snap} onDone={(m) => { onDone(m); reload(); }} open={open} />)}</div>
        )}
      </Box>
      <Box title="Every return" right={<Pills label="Reported in" value={period} set={setPeriod} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "1 year"]]} />} note="Returns reported in the period, plus any still open. Click an order number to open it.">
        <Err e={err} />
        {d && <>
          <div className="mb-3"><Pills<RetStatus> label="Status" value={status} set={setStatus} options={[["all", "All", base.length], ["reported", "Waiting", base.filter((r) => r.status === "reported").length], ["replacing", "Replacement on its way", base.filter((r) => r.status === "replacing").length], ["refunded", "Refunded", base.filter((r) => r.status === "refunded").length], ["replaced", "Replaced", base.filter((r) => r.status === "replaced").length], ["declined", "Declined", base.filter((r) => r.status === "declined").length]]} /></div>
          <DataTable rows={shown} cols={cols} rowKey={(r) => r.id} initialSort={["at", "desc"]} csvName="returns" empty={items.length ? "No return matches these filters." : "No returns in this period."}
            footer={shown.length ? `Value ${inr(shown.reduce((t, r) => t + r.value, 0))} · refunded ${inr(shown.reduce((t, r) => t + (r.status === "refunded" ? r.amount ?? 0 : 0), 0))}` : undefined} />
        </>}
      </Box>
    </div>
  );
}

function ReturnCard({ r, snap, onDone, open }: { r: Snap["returns"][number]; snap: Snap; onDone: (m: string) => void; open: (id: string) => void }) {
  const due = r.ret.items.reduce((s, it) => s + (r.lines.find((l) => l.id === it.id)?.price ?? 0) * it.qty, 0);
  const [amount, setAmount] = useState(String(due));
  const [pickup, setPickup] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (decision: "approve" | "decline" | "replaced") => {
    setBusy(true);
    const res = await post({ action: "return_decide", ref: r.ref, orderId: r.orderId, decision, amount: Number(amount) || 0, pickup, note });
    setBusy(false);
    onDone(res.ok ? (res.data.pending ? String(res.data.message) : decision === "decline" ? "Return declined; the customer has been told" : decision === "replaced" ? "Marked replaced" : "Done; the customer has been told") : res.error ?? "Could not save");
  };
  const refund = r.ret.want === "refund";
  const big = refund && Number(amount) > snap.refundAbove;
  return (
    <article className="space-y-2 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="t-title text-green-700 underline" onClick={() => open(r.orderId)}>#{r.orderId}</button>
        <Chip tone="red">{REASON[r.ret.reason] ?? r.ret.reason}</Chip>
        <Chip tone={r.ret.status === "replacing" ? "amber" : "plain"}>{r.ret.status === "replacing" ? "Replacement on its way" : refund ? "Wants a refund" : "Wants a replacement"}</Chip>
        <span className="t-caption ml-auto text-muted">reported {clock(r.ret.at)}</span>
      </div>
      <p className="t-caption text-ink-2">{r.phName} · {r.pay === "cod" ? "Cash order: refunds go to MedMate Money" : "Prepaid: refunds go back to the original payment"}</p>
      <ul className="rounded-lg border border-line text-sm">{r.ret.items.map((it) => { const l = r.lines.find((x) => x.id === it.id); return <li key={it.id} className="flex justify-between border-b border-line px-3 py-1.5 last:border-0"><span>{it.qty} × {l?.name ?? it.id}</span><span className="text-muted">{inr((l?.price ?? 0) * it.qty)}</span></li>; })}</ul>
      {r.ret.note && <p className="t-caption text-ink-2">Customer wrote: “{r.ret.note}”</p>}
      {!snap.me.canAct ? <p className="t-caption text-muted">View only.</p> : r.ret.status === "replacing" ? (
        <Button small disabled={busy} onClick={() => go("replaced")}>Replacement handed over</Button>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {refund && <label className="flex items-center gap-1.5 text-sm">Refund ₹<input className={`${field} w-24`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-label="Refund amount" /></label>}
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={pickup} onChange={(e) => setPickup(e.target.checked)} /> Rider collects the item</label>
          </div>
          {big && <p className="t-caption text-gold-ink">Above {inr(snap.refundAbove)}: this goes to a second person for approval.</p>}
          <input className={`${field} w-full`} placeholder="Note to the customer (needed to decline)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button small disabled={busy || (refund && !Number(amount))} onClick={() => go("approve")}>{refund ? (big ? "Ask approval to refund" : `Refund ${inr(Number(amount) || 0)}`) : "Approve replacement"}</Button>
            <Button small tone="danger" disabled={busy || !note.trim()} onClick={() => go("decline")}>Decline</Button>
          </div>
        </div>
      )}
    </article>
  );
}
