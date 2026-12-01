"use client";

import { useState } from "react";
import { Btn, Icon, ProductArt, Sheet } from "@/components/ui";
import { inr, product } from "@/lib/data";
import { useApp, type Order, type OrderReturn } from "@/lib/store";

const RETURN_DAYS = 2;
const REASONS: [OrderReturn["reason"], string, string][] = [
  ["wrong", "alert", "Wrong item"],
  ["damaged", "shield", "Damaged or seal broken"],
  ["missing", "box", "Item missing"],
  ["expired", "clock", "Expired or near expiry"],
];
const REASON_TEXT = Object.fromEntries(REASONS.map(([k, , t]) => [k, t])) as Record<OrderReturn["reason"], string>;

/** After delivery: report a problem (wrong, damaged, missing, expired) and follow what MedMate decides. */
export function ReturnCard({ o }: { o: Order }) {
  const [open, setOpen] = useState(false);
  if (o.ret && o.ret.status !== "declined") return <ReturnStatus o={o} r={o.ret} />;
  const deliveredAt = o.stageAt?.[3] ?? o.at;
  const inWindow = Date.now() - deliveredAt < RETURN_DAYS * 864e5;
  return (
    <>
      {o.ret?.status === "declined" && <ReturnStatus o={o} r={o.ret} />}
      {inWindow && !o.ret && (
        <button type="button" onClick={() => setOpen(true)} className="press flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-bg text-red"><Icon name="alert" size={20} /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">Report a problem with this order</span><span className="t-caption block text-muted">Wrong, damaged, missing or expired item · within {RETURN_DAYS} days</span></span>
          <Icon name="chev-r" size={16} className="text-faint" />
        </button>
      )}
      {open && <ReturnSheet o={o} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReturnStatus({ o, r }: { o: Order; r: OrderReturn }) {
  const n = r.items.reduce((a, x) => a + x.qty, 0);
  const head: Record<OrderReturn["status"], [string, string, string]> = {
    reported: ["clock", "Problem reported", "The pharmacist is reviewing it. We’ll update you here."],
    refunded: ["check", `${inr(r.amount ?? 0)} refunded`, r.refundTo === "wallet" ? "Added to your MedMate Money. Use it on your next order." : `Back to your ${o.pay === "upi" ? "UPI" : "card"}${o.paid?.sample ? " (sample payment)" : ""}.`],
    replacing: ["refill", "Replacement on the way", "The pharmacy is arranging a replacement."],
    replaced: ["check", "Replaced", "Your replacement has been handed over."],
    declined: ["x", "Not accepted", r.decision ?? "The pharmacist could not accept this return."],
  };
  const [ic, title, sub] = head[r.status];
  const ok = r.status === "refunded" || r.status === "replaced";
  return (
    <section className="anim-rise flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3.5" aria-label="Problem reported">
      <div className="flex items-start gap-3">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${ok ? "bg-mint-100 text-green-700" : r.status === "declined" ? "bg-red-bg text-red" : "bg-gold-50 text-gold-ink"}`}><Icon name={ic} size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="t-title">{title}</p>
          <p className="t-caption text-muted">{sub}</p>
          <p className="t-caption mt-1 text-ink-2">{REASON_TEXT[r.reason]} · {n} {n === 1 ? "item" : "items"} · you asked for a {r.want === "refund" ? "refund" : "replacement"} · #{r.id}</p>
          {r.decision && r.status !== "declined" && <p className="t-caption text-ink-2">Note: {r.decision}</p>}
        </div>
      </div>
      {r.pickup && !r.pickedAt && r.status !== "declined" && <p className="t-caption flex items-start gap-2 rounded-xl bg-mint-50 px-3 py-2 text-ink-2"><Icon name="scooter" size={16} className="shrink-0 text-green-700" /><span className="min-w-0">A rider will collect the item. Please keep it ready in its pack.</span></p>}
      {r.pickedAt && <p className="t-caption text-green-700">Item collected by the rider.</p>}
    </section>
  );
}

function ReturnSheet({ o, onClose }: { o: Order; onClose: () => void }) {
  const app = useApp();
  const [items, setItems] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<OrderReturn["reason"] | null>(null);
  const [want, setWant] = useState<"refund" | "replace">("refund");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const chosen = Object.entries(items).filter(([, q]) => q > 0);
  const send = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/orders/return", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: o.id, items: chosen.map(([id, qty]) => ({ id, qty })), reason, want, note: note.trim() || undefined }) }).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) { setErr(r ? (((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Could not send") : "Check your connection and try again."); return; }
    await app.reload();
    app.notify("Problem reported. The pharmacist will review it.");
    onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <div className="flex items-center"><h3 className="t-h3 flex-1">Report a problem</h3><button type="button" aria-label="Close" onClick={onClose} className="-mr-2 flex size-11 items-center justify-center"><Icon name="x" /></button></div>
      <p className="t-caption text-muted">Medicines can be returned only if they are wrong, damaged, missing or expired, within {RETURN_DAYS} days of delivery. A pharmacist reviews every request.</p>

      <p className="t-title">Which item?</p>
      <div className="flex flex-col divide-y divide-line rounded-2xl border border-line">
        {o.lines.map((l) => {
          const p = product(l.id);
          if (!p) return null;
          const q = items[l.id] ?? 0;
          return (
            <div key={l.id} className="flex items-center gap-3 p-2.5">
              <span className="art-bg flex size-11 shrink-0 overflow-hidden rounded-xl p-1"><ProductArt p={p} className="size-full" /></span>
              <span className="min-w-0 flex-1"><span className="t-title block truncate">{p.name}</span><span className="t-caption text-muted">Qty {l.qty}</span></span>
              {q === 0 ? (
                <button type="button" onClick={() => setItems({ ...items, [l.id]: 1 })} className="press t-btn-s h-9 rounded-lg border-[1.5px] border-green px-3 text-green">Choose</button>
              ) : (
                <span className="flex h-9 items-center rounded-lg bg-green px-1 text-white">
                  <button type="button" aria-label="One less" onClick={() => setItems({ ...items, [l.id]: q - 1 })} className="flex size-8 items-center justify-center"><Icon name="minus" size={14} /></button>
                  <span className="t-btn-s w-5 text-center">{q}</span>
                  <button type="button" aria-label="One more" disabled={q >= l.qty} onClick={() => setItems({ ...items, [l.id]: Math.min(l.qty, q + 1) })} className="flex size-8 items-center justify-center disabled:opacity-40"><Icon name="plus" size={14} /></button>
                </span>
              )}
            </div>
          );
        })}
      </div>

      <p className="t-title">What went wrong?</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What went wrong">
        {REASONS.map(([k, ic, t]) => (
          <button key={k} type="button" role="radio" aria-checked={reason === k} onClick={() => setReason(k)} className={`press flex min-h-12 items-center gap-2 rounded-xl px-3 text-left ${reason === k ? "bg-forest text-white" : "border border-line text-ink-2"}`}>
            <Icon name={ic} size={16} className={reason === k ? "text-gold" : "text-green-700"} /><span className="t-btn-s">{t}</span>
          </button>
        ))}
      </div>

      <p className="t-title">What would you like?</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Refund or replacement">
        {([["refund", "Refund"], ["replace", "Replacement"]] as const).map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={want === k} onClick={() => setWant(k)} className={`press t-btn-s min-h-11 rounded-xl ${want === k ? "bg-forest text-white" : "border border-line text-ink-2"}`}>{t}</button>
        ))}
      </div>
      <p className="t-caption text-muted">{want === "refund" ? (o.pay === "cod" ? "Cash orders are refunded as MedMate Money, which you can use on any order." : "Refunded to the same UPI or card.") : "The pharmacy sends the same item again, if it is in stock."}</p>

      <label className="flex flex-col gap-1">
        <span className="t-caption text-ink-2">Anything else? (optional)</span>
        <textarea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="For example: the strip inside was a different strength" className="t-body rounded-xl border border-line-2 bg-surface p-3 outline-none placeholder:text-muted focus:border-green" />
      </label>
      {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
      <Btn block size={52} disabled={!chosen.length || !reason || busy} onClick={send}>{busy ? "Sending…" : "Send to the pharmacist"}</Btn>
    </Sheet>
  );
}
