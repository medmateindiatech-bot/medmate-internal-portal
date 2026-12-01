"use client";

/** Pieces shared by My orders and the tracking screen: bill, help, cancel and reorder. Built only from the saved order. */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Btn, Icon, Modal, ProductArt, Sheet } from "@/components/ui";
import { HANDLING, SPEEDS, inr, pharmacy, plural, product, viaList } from "@/lib/data";
import { SUPPORT_EMAIL, SUPPORT_HOURS, hasSupport, mailHref, prettyPhone, SUPPORT_PHONE, telHref, waHref } from "@/lib/contact";
import { ORDER_REWARD, ORDER_RX, STAGES, maxQty, orderRx, useAddress, useApp, type Order, type Rx } from "@/lib/store";

export const PAY: Record<string, string> = { upi: "UPI", card: "Card", cod: "Cash on Delivery" };
/** Stage titles, from the shared map in the store. */
export const STAGE = STAGES.map((s) => s.title);

export const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const fmtTime = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
export const fmtWhen = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  const day = d.toDateString() === today.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
  return `${day}, ${fmtTime(t)}`;
};

/** The prescription attached to an order, looked up by the order's own rxId in the account's list (or a single prescription). */
export const rxFor = (o: Order, rx: Rx[] | Rx | null) => (!o.rxId ? null : Array.isArray(rx) ? rx.find((r) => r.id === o.rxId) ?? null : rx?.id === o.rxId ? rx : null);
export const hasRxItems = (o: Order) => o.lines.some((l) => product(l.id)?.rx);

/** One short prescription status for an order that has prescription items, from the order and its own prescription. */
export function rxBadge(o: Order, rx: Rx[] | Rx | null): { label: string; cls: string; icon: string } | null {
  if (o.status === "cancelled") return null;
  const st = orderRx(o, rxFor(o, rx));
  return st === "none" ? null : ORDER_RX[st];
}

/** Bill lines rebuilt from what the order recorded. Older orders did not record line prices; those use today's price and say so. */
export function orderBill(o: Order) {
  const lines = o.lines.map((l) => {
    const p = product(l.id);
    return { id: l.id, p, qty: l.qty, price: l.price ?? p?.price ?? 0, mrp: p?.mrp ?? l.price ?? 0, from: l.ph, recorded: l.price !== undefined };
  });
  const items = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const mrp = lines.reduce((a, l) => a + Math.max(l.mrp, l.price) * l.qty, 0);
  const handling = o.handling ?? (lines.length ? HANDLING : 0);
  const wallet = o.walletUsed ?? 0;
  // Orders from now on record delivery and the coupon. For older ones, what is left after items and handling is delivery less any coupon.
  const split = o.delivery !== undefined;
  const discount = o.discount ?? 0;
  const rest = split ? (o.delivery ?? 0) - discount - (o.shopOffers ?? 0) - (o.medmateOffers ?? 0) : o.total + wallet - items - handling;
  // Savings never count prescription medicines as discounted.
  const saved = lines.filter((l) => !l.p?.rx).reduce((a, l) => a + Math.max(0, l.mrp - l.price) * l.qty, 0);
  return { lines, items, mrp, handling, wallet, rest, split, delivery: o.delivery ?? 0, discount, coupon: o.coupon, exact: lines.every((l) => l.recorded), saved };
}

const Row = ({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: string }) => (
  <div className={`flex items-baseline gap-3 ${strong ? "t-total" : "t-body-s"}`}><span className={`flex-1 ${strong ? "" : "text-ink-2"}`}>{k}</span><span className={tone ?? ""}>{v}</span></div>
);

/** Order summary in the style of a pharmacy bill. GST is only shown as "inclusive" because no tax break-up is stored. */
function BillBody({ o }: { o: Order }) {
  const ph = pharmacy(o.phId);
  const vias = viaList(o.via);
  const dest = useAddress(o.dest);
  const b = orderBill(o);
  const cancelled = o.status === "cancelled";
  const delLabel = `Delivery · ${SPEEDS[o.speed].label}${vias.length ? ` · ${vias.length + 1} pickups` : ""}`;
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="t-title flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold">{ph.initials}</span>
        <div className="min-w-0 flex-1">
          <h2 className="t-h3">Order bill</h2>
          <p className="t-caption text-muted">#{o.id} · {fmtWhen(o.at)}</p>
        </div>
        {cancelled && <span className="t-micro rounded-md bg-surface-2 px-2 py-0.5 text-ink-2">Cancelled</span>}
      </div>

      <div className="flex flex-col gap-1 rounded-2xl bg-mint-50 p-3">
        {[ph, ...vias].map((x) => (
          <div key={x.id}>
            <p className="t-title">{x.name}</p>
            <p className="t-caption text-muted">{x.area}, Bengaluru · Drug licence {x.licence}</p>
            <p className="t-caption text-muted">Pharmacist {x.pharmacist.name} · Reg. {x.pharmacist.reg}</p>
          </div>
        ))}
      </div>

      <div className="divide-y divide-line">
        {b.lines.map((l) => (
          <div key={l.id} className="print-row flex items-center gap-3 py-2.5">
            {l.p ? <span className="art-bg flex size-10 shrink-0 overflow-hidden rounded-lg border border-mint-200 p-1"><ProductArt p={l.p} scale={0.36} className="size-full" /></span> : <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-faint"><Icon name="pill" size={16} /></span>}
            <div className="min-w-0 flex-1">
              <p className="t-title flex items-center gap-1.5"><span className="truncate">{l.p?.name ?? "Item no longer listed"}</span>{l.p?.rx && <span className="t-micro shrink-0 rounded bg-red-bg px-1 text-red">Rx</span>}</p>
              <p className="t-caption text-muted">{l.qty} × {inr(l.price)}{l.mrp > l.price && !l.p?.rx ? <> · MRP <s>{inr(l.mrp)}</s></> : ""}{l.from && vias.length ? ` · ${pharmacy(l.from).name}` : ""}</p>
            </div>
            <span className="t-title">{inr(l.price * l.qty)}</span>
          </div>
        ))}
      </div>

      <div className="print-row flex flex-col gap-1.5 border-t border-dashed border-line-2 pt-3">
        <Row k={`Items (${plural(b.lines.reduce((a, l) => a + l.qty, 0), "item")})`} v={inr(b.items)} />
        {b.split ? (
          <>
            {b.delivery > 0 ? <Row k={delLabel} v={inr(b.delivery)} /> : <Row k={delLabel} v="No delivery fee" tone="text-green-700" />}
            <Row k="Handling charge" v={inr(b.handling)} />
            {(o.shopOffers ?? 0) > 0 && <Row k="Pharmacy offers" v={`−${inr(o.shopOffers ?? 0)}`} tone="text-green-700" />}
            {(o.medmateOffers ?? 0) > 0 && <Row k="MedMate offers" v={`−${inr(o.medmateOffers ?? 0)}`} tone="text-green-700" />}
            {b.discount > 0 && <Row k={`Coupon${b.coupon ? ` · ${b.coupon}` : ""}`} v={`−${inr(b.discount)}`} tone="text-green-700" />}
          </>
        ) : (
          <>
            <Row k="Handling charge" v={inr(b.handling)} />
            {b.rest > 0 && <Row k={delLabel} v={inr(b.rest)} />}
            {b.rest === 0 && <Row k={delLabel} v="No delivery fee" tone="text-green-700" />}
            {b.rest < 0 && <Row k="Delivery, less offers" v={`−${inr(-b.rest)}`} tone="text-green-700" />}
          </>
        )}
        {b.wallet > 0 && <Row k="MedMate Money" v={`−${inr(b.wallet)}`} tone="text-green-700" />}
        {o.parcels?.filter((x) => x.cancelled).map((x) => <Row key={x.n} k={`Parcel ${x.n} cancelled`} v={`−${inr(x.amount + x.wallet)}`} tone="text-green-700" />)}
        <div className="mt-1 border-t border-dashed border-line-2 pt-2"><Row strong k={cancelled ? "Order value (not charged)" : o.pay === "cod" ? "To pay on delivery" : "Paid"} v={inr(o.total)} tone="t-amount text-forest" /></div>
        {b.saved > 0 && <p className="t-caption rounded-lg bg-gold-50 px-2.5 py-1.5 text-gold-ink">You saved {inr(b.saved)} on MRP of health products</p>}
      </div>

      <div className="print-row t-caption flex flex-col gap-1 text-muted">
        <p>Payment: {PAY[o.pay] ?? o.pay}{o.pay === "cod" && !cancelled ? " · collected by the rider" : ""}</p>
        <p>Deliver to: {dest.label} · {dest.line}</p>
        {o.rxId && <p>Prescription #{o.rxId}</p>}
        <p>MRP inclusive of all taxes.{b.exact ? "" : " This older order did not save its prices, so today’s prices are shown."}</p>
        <p>This is an order summary from MedMate. The pharmacy gives you its own GST bill with the medicines.</p>
      </div>
    </>
  );
}

export function BillSheet({ o, onClose }: { o: Order; onClose: () => void }) {
  // A copy of the bill sits outside the app while the sheet is open; print styles show only that copy, at full length.
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  return (
    <Sheet onClose={onClose}>
      <div className="flex max-h-[78dvh] flex-col gap-3 overflow-y-auto">
        <BillBody o={o} />
        <Btn variant="secondary" block icon="share" onClick={() => window.print()}>Print or save as PDF</Btn>
      </div>
      {host && createPortal(<div className="print-root flex-col gap-3" aria-hidden><BillBody o={o} /></div>, host)}
    </Sheet>
  );
}

const ISSUES: [string, string, string][] = [
  ["box", "An item is missing or wrong", "Keep the pack and the bill, and send us a photo. We check with the pharmacy and come back to you."],
  ["shield", "Seal broken or package damaged", "Don’t accept a package with a broken seal. If you already have, don’t use the medicines and send us a photo."],
  ["clock", "My order is late", "Delivery times are the pharmacy’s estimate. If it is well past that, contact us and we check with the pharmacy and rider."],
  ["wallet", "Payment or refund", "Orders are Cash on Delivery, so nothing is charged before delivery. MedMate Money used on a cancelled order goes straight back."],
  ["rx-doc", "Prescription question", "See the status and the reason if it was not accepted on your prescription page."],
];

/** Help for one order: the common problems and the real support channels (only those that are set up). */
export function HelpSheet({ o, onClose }: { o: Order; onClose: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const topic = pick === null ? "" : ISSUES[pick][1];
  const msg = `Hi MedMate, I need help with order #${o.id}${topic ? `: ${topic}` : ""}`;
  return (
    <Sheet onClose={onClose}>
      <div className="flex max-h-[78dvh] flex-col gap-3 overflow-y-auto">
        <div><h2 className="t-h3">Help with this order</h2><p className="t-caption text-muted">#{o.id} · {pharmacy(o.phId).name}</p></div>
        <div className="flex flex-col divide-y divide-line rounded-2xl border border-line">
          {ISSUES.map(([ic, t, s], i) => (
            <div key={t}>
              <button type="button" aria-expanded={pick === i} onClick={() => setPick(pick === i ? null : i)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-left">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name={ic} size={16} /></span>
                <span className="t-title flex-1">{t}</span>
                <Icon name="chev-d" size={16} className={`text-ink-2 transition-transform duration-200 ${pick === i ? "rotate-180" : ""}`} />
              </button>
              {pick === i && (
                <div className="anim-fade flex flex-col gap-2 px-3 pb-3">
                  <p className="t-body-s text-ink-2">{s}</p>
                  {ic === "rx-doc" && <Link href="/e-prescription" className="t-btn-s flex min-h-11 items-center gap-1 text-green">Open my prescription<Icon name="chev-r" size={14} /></Link>}
                </div>
              )}
            </div>
          ))}
        </div>
        {hasSupport ? (
          <>
            <p className="t-eyebrow text-green-700">Contact us · {SUPPORT_HOURS}</p>
            <div className="flex flex-col gap-2">
              {waHref() && <Btn block icon="chat" href={waHref(msg)}>WhatsApp us about #{o.id}</Btn>}
              {telHref && <Btn block variant="secondary" icon="phone" href={telHref}>Call {prettyPhone(SUPPORT_PHONE)}</Btn>}
              {SUPPORT_EMAIL && <Btn block variant="ghost" href={mailHref(`Order #${o.id}${topic ? ` · ${topic}` : ""}`)}>Email {SUPPORT_EMAIL}</Btn>}
            </div>
          </>
        ) : (
          <Btn block variant="secondary" chevron href="/help">Go to Help centre</Btn>
        )}
        <p className="t-caption text-muted">For a medical emergency, call 112. Do not wait for a reply here.</p>
      </div>
    </Sheet>
  );
}

const REASONS = ["Ordered by mistake", "Taking too long", "Found it elsewhere", "Doctor did not prescribe", "Want to change items or address", "Other"];

/** Cancel confirmation: free before packing, says exactly what happens to MedMate Money. A reason is optional. */
export function CancelModal({ o, onClose }: { o: Order; onClose: () => void }) {
  const app = useApp();
  const [reason, setReason] = useState<string | null>(null);
  const run = () => {
    const ok = app.cancelOrder(o.id, reason ?? undefined);
    onClose();
    app.notify(ok ? "Order cancelled" + (o.walletUsed ? ` · ${inr(o.walletUsed)} back in MedMate Money` : "") : "Too late to cancel: the pharmacy has started packing. Ask for help instead.");
  };
  return (
    <Modal onClose={onClose}>
      <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="x" size={26} /></span>
      <h2 className="t-h3 text-center">Cancel order #{o.id}?</h2>
      <ul className="t-body-s flex w-full flex-col gap-1.5 text-ink-2">
        <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-green" />No cancellation charge: packing has not started.</li>
        <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-green" />{o.pay === "cod" ? "Nothing has been charged (Cash on Delivery)." : "Any amount paid is refunded to the original method."}</li>
        {o.walletUsed ? <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-green" />{inr(o.walletUsed)} goes back to your MedMate Money.</li> : null}
        <li className="flex gap-2"><Icon name="info" size={16} className="mt-0.5 text-muted" />The {inr(ORDER_REWARD)} MedMate Money earned on this order is taken back.</li>
      </ul>
      <fieldset className="flex w-full flex-col gap-1.5">
        <legend className="t-caption mb-1.5 text-muted">Why are you cancelling? (optional)</legend>
        <div className="flex flex-wrap gap-1.5">
          {REASONS.map((r) => {
            const on = reason === r;
            return <button key={r} type="button" aria-pressed={on} onClick={() => setReason(on ? null : r)} className={`t-btn-s flex min-h-11 items-center rounded-full border px-3 ${on ? "border-forest bg-forest text-white" : "border-line-2 text-ink-2"}`}>{r}</button>;
          })}
        </div>
      </fieldset>
      <div className="flex w-full gap-2 pt-1">
        <Btn block variant="secondary" onClick={onClose}>Keep order</Btn>
        <Btn block variant="danger" onClick={run}>Cancel order</Btn>
      </div>
    </Modal>
  );
}

/** Puts an order's items back in the cart (only those still listed). If the cart already has something, asks whether to add to it or replace it. */
export function useReorder() {
  const app = useApp();
  const router = useRouter();
  const [ask, setAsk] = useState<Order | null>(null);
  const go = (o: Order, merge = false) => {
    const listed = o.lines.filter((l) => product(l.id));
    const gone = o.lines.length - listed.length;
    if (!listed.length) return app.notify("These items are no longer listed");
    const cart: Record<string, number> = merge ? { ...app.cart } : {};
    let capped = false;
    listed.forEach((l) => {
      const want = (cart[l.id] ?? 0) + l.qty;
      if (want > maxQty(l.id)) capped = true;
      cart[l.id] = Math.min(maxQty(l.id), want);
    });
    // Adding keeps the pharmacy already chosen for the cart; the cart shows anything it cannot supply.
    if (merge && app.cartPh) app.set({ cart });
    else app.set({ cart, cartPh: o.phId, cartVia: o.via ?? null, coupon: merge ? app.coupon : null });
    const what = merge ? "added to your cart" : "in your cart";
    app.notify(gone ? `${plural(gone, "item")} no longer listed, the rest are ${what}` : capped ? `Items ${what}. Some quantities were capped at the per-order limit.` : merge ? "Items added to your cart" : "Items added back to cart");
    router.push("/cart");
  };
  const reorder = (o: Order) => (Object.keys(app.cart).length ? setAsk(o) : go(o));
  const modal = ask && (
    <Modal onClose={() => setAsk(null)}>
      <span className="flex size-14 items-center justify-center rounded-full bg-mint-100 text-green-700"><Icon name="refill" size={26} /></span>
      <h2 className="t-h3 text-center">Your cart has items</h2>
      <p className="t-body-s text-center text-ink-2">Add #{ask.id}’s items to what is already in your cart, or replace the cart with them.{hasRxItems(ask) ? " Prescription medicines need a valid prescription again." : ""}</p>
      <div className="flex w-full flex-col gap-2 pt-1">
        <Btn block onClick={() => { const o = ask; setAsk(null); go(o, true); }}>Add to cart</Btn>
        <Btn block variant="secondary" onClick={() => { const o = ask; setAsk(null); go(o); }}>Replace cart</Btn>
        <Btn block variant="ghost" onClick={() => setAsk(null)}>Keep cart as it is</Btn>
      </div>
    </Modal>
  );
  return { reorder, modal };
}
