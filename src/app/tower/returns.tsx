"use client";

import { useState } from "react";
import { Button, Chip, clock, field, inr, post, type Snap } from "./kit";

/**
 * Returns queue (spec item 15, moved here from the /review desk). Problems customers reported on delivered orders:
 * wrong, damaged, missing or expired items, within 2 days. The pharmacist's judgement decides; opened and cold-chain
 * items are not taken back for resale. Refunds above the approval amount go to a second person.
 */
const REASON: Record<string, string> = { wrong: "Wrong item", damaged: "Damaged or seal broken", missing: "Item missing", expired: "Expired or near expiry" };

export function Returns({ snap, onDone, open }: { snap: Snap; onDone: (m: string) => void; open: (id: string) => void }) {
  if (!snap.returns.length) return <div className="rounded-2xl border border-dashed border-line-2 bg-surface px-6 py-14 text-center"><p className="t-h3">No returns waiting</p><p className="t-caption mt-1 text-muted">Customers can report a problem up to 2 days after delivery. New ones appear here.</p></div>;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {snap.returns.map((r) => <ReturnCard key={r.orderId} r={r} snap={snap} onDone={onDone} open={open} />)}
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
