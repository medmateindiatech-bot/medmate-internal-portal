"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn, Icon } from "@/components/ui";
import { etaLabel, inr, pharmacy, product } from "@/lib/data";
import { STAGES, useApp, type Order } from "@/lib/store";
import { cancelParcelPatch, itemChoices, pharmacyChoices } from "@/lib/order-change";

/** Minutes the customer has to answer before the item is left out, so the rest of the order isn't held up. */
const ANSWER_MINUTES = 5;

/** A pharmacy can't supply an item, or didn't respond: the customer sees what changes and decides. */
export function OrderIssue({ o }: { o: Order }) {
  const app = useApp();
  const [pick, setPick] = useState(0);
  const item = useMemo(() => (o.issue?.kind === "item" ? itemChoices(o) : null), [o]);
  const others = useMemo(() => (o.issue?.kind === "pharmacy" ? pharmacyChoices(o) : []), [o]);
  const auto = item?.remove;
  const at = o.issue?.at;
  useEffect(() => {
    if (!auto || !at) return;
    const t = setTimeout(() => { app.patchOrder(o.id, auto); app.notify("The item was left out, so the rest of your order isn’t delayed"); }, Math.max(0, at + ANSWER_MINUTES * 60000 - Date.now()));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, o.id]);
  if (!o.issue) return null;
  const opt = (i: number, title: string, sub: string, total: number) => (
    <button key={i} type="button" role="radio" aria-checked={pick === i} onClick={() => setPick(i)} className={`press flex items-center gap-3 rounded-xl bg-surface p-3 text-left ${pick === i ? "border-[1.5px] border-green" : "border border-line"}`}>
      <span className="min-w-0 flex-1"><span className="t-title block">{title}</span><span className="t-caption block text-muted">{sub}</span></span>
      <span className="t-title shrink-0">{inr(total)}</span>
    </button>
  );
  if (o.issue.kind === "pharmacy") {
    return (
      <section className="flex flex-col gap-2 rounded-2xl border border-gold bg-gold-50 p-4" aria-label="Your order needs your answer">
        <p className="t-title">{pharmacy(o.issue.ph).name} couldn’t confirm your order</p>
        <p className="t-caption text-ink-2">They didn’t respond in time. Nothing changes until you choose.</p>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Another pharmacy">
          {others.map((x, i) => opt(i, x.plan.parcels ? `${x.plan.stops.length} pharmacies · 2 partners` : x.plan.stops.map((s) => s.name).join(" + "), `${etaLabel(x.plan.eta)}${x.total !== o.total ? ` · ${inr(Math.abs(x.total - o.total))} ${x.total > o.total ? "more" : "less"}` : ""}`, x.total))}
        </div>
        {others.length > 0 ? <Btn block onClick={() => { app.patchOrder(o.id, others[pick].patch); app.notify("Your order moved to the new pharmacy"); }}>Confirm · {inr(others[pick].total)}</Btn> : <p className="t-caption text-ink-2">No other nearby pharmacy has everything. You can cancel below at no charge.</p>}
      </section>
    );
  }
  if (!item) return null;
  const choices = [item.sub ? { patch: item.sub.patch, label: `Switch to ${item.sub.name}`, sub: `Same medicine and strength${item.sub.brand ? ` by ${item.sub.brand}` : ""}, offered by the pharmacist · ${inr(item.sub.price)} each${item.sub.price < item.sub.was ? ` (${inr(item.sub.was - item.sub.price)} less)` : item.sub.price > item.sub.was ? ` (${inr(item.sub.price - item.sub.was)} more)` : ""}` } : null, item.move ? { patch: item.move, label: `Get it from ${item.alt!.name}`, sub: `${inr(item.price)} · ${item.added ? "Adds a ₹15 pickup. About 8 min longer." : "No extra stop."}` } : null, item.remove ? { patch: item.remove, label: "Remove it from this order", sub: "Your offers are worked out again." } : null].filter((x): x is NonNullable<typeof x> => !!x);
  const chosen = choices[Math.min(pick, choices.length - 1)];
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-gold bg-gold-50 p-4" aria-label="Your order needs your answer">
      <p className="t-title">{item.shop} can’t supply {item.name}</p>
      <p className="t-caption text-ink-2">Your other items are still on track.{item.rx && !item.sub ? " A prescription medicine can’t move to another pharmacy without a new pharmacist check, so contact MedMate if you still need it." : ""}{item.sub ? " Ask your doctor if you’re unsure about switching brands." : ""}</p>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="What to do">{choices.map((c, i) => opt(i, c.label, c.sub, c.patch.total ?? o.total))}</div>
      {chosen ? <Btn block onClick={() => { app.patchOrder(o.id, chosen.patch); app.notify("Your order is updated"); }}>Confirm · {inr(chosen.patch.total ?? o.total)}</Btn> : <p className="t-caption text-ink-2">This is your only item, so you can cancel below at no charge.</p>}
      <p className="t-caption text-ink-2">If you don’t answer in about {ANSWER_MINUTES} minutes, the item is left out, or our team calls you.</p>
    </section>
  );
}

/** Each parcel of a two-partner order: its own items, status, time, amount and rider. */
export function ParcelCards({ o }: { o: Order }) {
  const app = useApp();
  if (!o.parcels?.length) return null;
  const live = o.parcels.filter((x) => !x.cancelled);
  const paid = live.filter((x) => x.stage === 3).reduce((a, x) => a + x.amount, 0);
  const left = live.filter((x) => x.stage < 3).reduce((a, x) => a + x.amount, 0);
  return (
    <section className="flex flex-col gap-2" aria-label="Your parcels">
      {o.parcels.map((g) => (
        <div key={g.n} className={`flex flex-col gap-1 rounded-2xl border bg-surface p-3 ${g.delayed ? "border-red" : "border-mint-200"}`}>
          <div className="flex items-center gap-2">
            <p className="t-title flex-1">Parcel {g.n} · {g.stops.map((s) => pharmacy(s).name.split(" ")[0]).join(" + ")}</p>
            <span className={`t-micro rounded-md px-2 py-0.5 ${g.cancelled ? "bg-surface-2 text-ink-2" : g.delayed ? "bg-red-bg text-red" : "bg-mint-100 text-green-700"}`}>{g.cancelled ? "Cancelled" : g.delayed ? "Delayed" : STAGES[g.stage].short}</span>
          </div>
          <p className="t-caption text-muted">{g.ids.map((id) => product(id)?.name ?? id).join(", ")}</p>
          {!g.cancelled && <p className="t-caption text-ink-2">{g.stage < 3 ? `${etaLabel(g.eta)} · Pay ${inr(g.amount)}` : `${inr(g.amount)} paid`}</p>}
          {g.delayed && !g.cancelled && <p className="t-caption text-ink-2">Your partner can’t complete this trip. We’re assigning another partner, and the new time shows once one accepts.</p>}
          {g.rider && g.stage === 2 && !g.delayed && <a href={`tel:+91${g.rider.phone}`} className="t-btn-s flex min-h-11 items-center justify-center gap-1 rounded-xl border border-green text-green"><Icon name="phone" size={14} />Call {g.rider.name}</a>}
          {g.delayed && !g.cancelled && <Btn variant="secondary" block onClick={() => { app.patchOrder(o.id, cancelParcelPatch(o, g.n)); app.notify(`Parcel ${g.n} cancelled. You don’t pay for it.`); }}>Cancel Parcel {g.n}, don’t pay {inr(g.amount)}</Btn>}
        </div>
      ))}
      {paid > 0 && left > 0 && <p className="t-caption flex gap-2 rounded-xl bg-mint-100 px-3 py-2 text-green-700"><span className="flex-1">Paid so far {inr(paid)}</span><span>Still to pay {inr(left)}</span></p>}
    </section>
  );
}
