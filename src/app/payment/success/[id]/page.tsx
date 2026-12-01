"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { useParams } from "next/navigation";
import { ActionBar, Btn, EmptyState, Guard, Header, Icon, ProductArt } from "@/components/ui";
import { HANDLING, NEAR_KM, SPEEDS, inr, pharmacy, plural, product, speedEta, viaList } from "@/lib/data";
import { useAsk } from "@/components/permission";
import { InstallCard } from "@/components/pwa";
import { hasSupport, telHref, waHref } from "@/lib/contact";
import { ORDER_REWARD, ORDER_RX, STAGES, orderItems, orderRx, orderStage, rxNextStep, useAddress, useApp } from "@/lib/store";

const NEXT = [["store", "Pharmacy confirms", "Your order is checked against stock"], ["box", "Packed and checked", "The pharmacist checks every item before it leaves"], ["scooter", "On its way", "A rider brings it to your door"]];
const NEXT_RX = [["steth", "Your prescription is verified", "By a pharmacist check, or a registered doctor after a call"], ["box", "Packed and checked", "The pharmacy packs prescription medicines once that is done"], ["scooter", "On its way", "A rider brings it to your door"]];
const STAGE = STAGES.map((x) => x.short);

function SuccessScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const ask = useAsk();
  const [allLines, setAllLines] = useState(false);
  const o = app.orders.find((x) => x.id === id);
  const dest = useAddress(o?.dest);
  if (!o)
    return (
      <main className="flex flex-1 flex-col">
        <Header title="Order" back="/orders" />
        <EmptyState icon="bag" title="We could not find that order" text="It may have been placed on another phone that has not synced yet, or the link is incomplete.">
          <Btn href="/orders">See my orders</Btn>
          <Btn variant="ghost" href="/help">Get help</Btn>
        </EmptyState>
      </main>
    );
  const ph = pharmacy(o.phId);
  const extra = viaList(o.via);
  const stops = [ph, ...extra];
  const cancelled = o.status === "cancelled";
  const stage = orderStage(o, Date.now());
  const paid = o.pay === "cod" ? "Cash on Delivery" : `${o.pay === "upi" ? "Paid via UPI" : "Paid by card"}${o.paid?.sample ? " (sample)" : ""}`;
  const lines = o.lines.map((l) => ({ ...l, p: product(l.id) })).filter((l) => l.p);
  const items = lines.map((l) => l.p!);
  const rx = app.rxOf(o.rxId);
  const rxState = orderRx(o, rx);
  const reviewing = rxState === "pending";
  const rejected = rxState === "rejected" && !!rx;
  const slot = o.note?.match(/Slot: ([^·]+)/)?.[1]?.trim();
  const eta = o.speed === "scheduled" ? (slot ?? "your chosen slot") : speedEta(o.speed, o.eta ?? ph.eta);
  const placedAt = new Date(o.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const priced = lines.every((l) => l.price != null);
  const itemTotal = priced ? lines.reduce((a, l) => a + (l.price ?? 0) * l.qty, 0) : 0;
  // Orders record delivery, handling and the coupon separately; older ones only let us show what is left after the items.
  const split = o.delivery !== undefined;
  const handling = o.handling ?? HANDLING;
  const rest = o.total + (o.walletUsed ?? 0) - itemTotal - handling;
  const leftInCart = Object.values(app.cart).reduce((a, n) => a + n, 0);
  const copy = async () => { try { await navigator.clipboard.writeText(o.id); app.notify("Order number copied"); } catch { app.notify("Could not copy. The order number is " + o.id); } };
  return (
    <main className="flex flex-1 flex-col gap-3 bg-page">
      <section className="brand-zone flex flex-col items-center gap-2 rounded-b-[32px] px-4 pb-20 pt-12 text-center text-white">
        <span className="anim-rise flex size-24 items-center justify-center rounded-full bg-white/10">
          <span className={`flex size-[72px] items-center justify-center rounded-full shadow-sh3 ${cancelled ? "bg-white/20 text-white" : "anim-ripple bg-gold text-forest"}`}><Icon name={cancelled ? "x" : "check"} size={36} className={cancelled ? "" : "anim-check"} /></span>
        </span>
        <p className="t-eyebrow mt-2 text-gold" role="status">{cancelled ? "Order cancelled" : "Order placed"}</p>
        <h1 className="t-display">{inr(o.total)}</h1>
        <p className="t-body-s text-mint-200">{cancelled ? (o.pay === "cod" ? "Nothing was charged" : o.paid?.sample ? "Sample payment reversed" : "Refunded to the original method") : o.pay === "cod" ? `${paid} · pay when it arrives` : paid} · placed {placedAt}</p>
      </section>

      <section className="-mt-16 px-4">
        <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
          <div className="flex items-center gap-3">
            <span className="t-title flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold">{ph.initials}</span>
            <div className="min-w-0 flex-1">
              <button type="button" onClick={copy} aria-label={`Order number ${o.id}. Copy`} className="t-h3 -my-1.5 flex min-h-11 items-center gap-1.5">Order #{o.id}<Icon name="rx-doc" size={16} className="text-muted" /></button>
              <p className="t-caption truncate text-muted">{plural(orderItems(o), "item")} · {stops.map((x) => x.name).join(" + ")}</p>
            </div>
            <span className={`t-micro shrink-0 rounded-md px-2 py-0.5 ${cancelled ? "bg-red-bg text-red" : "bg-mint-100 text-green-700"}`}>{cancelled ? "Cancelled" : STAGE[stage]}</span>
          </div>
          <div className="flex items-center gap-2">
            {items.slice(0, 4).map((p) => <span key={p.id} className="art-bg flex size-12 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p} scale={0.45} className="size-full" /></span>)}
            {items.length > 4 && <span className="t-btn-s flex size-12 items-center justify-center rounded-xl bg-surface-2 text-ink-2">+{items.length - 4}</span>}
          </div>
          {!cancelled && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-forest p-3 text-white">
              <Icon name={o.speed === "scheduled" ? "clock" : "bolt"} size={20} fill={o.speed !== "scheduled"} className="shrink-0 text-gold" />
              <span className="min-w-0 flex-1"><span className="t-title block">{o.speed === "scheduled" ? `Arriving ${eta}` : `Arriving in ${eta}`}</span><span className="t-caption text-mint-200">{SPEEDS[o.speed].label} delivery{o.rxPending ? " · starts once your prescription is verified" : ""}</span></span>
              <Link href={`/track/${o.id}`} className="t-btn-s flex min-h-11 shrink-0 items-center gap-0.5 text-gold">Track<Icon name="chev-r" size={16} /></Link>
            </div>
          )}
          {o.rxPending && !cancelled && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name={reviewing ? "clock" : rejected ? ORDER_RX.rejected.icon : "steth"} size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="t-title">{reviewing ? "Your prescription is being checked" : rejected ? (rx!.kind === "e" ? "No prescription was issued" : "Your prescription was not accepted") : "One more step: verify your prescription"}</p>
                  <p className="t-caption text-ink-2">{reviewing ? "The pharmacy packs your prescription medicines the moment it is verified. We will notify you." : rejected ? `${rx!.note ? `Reason: ${rx!.note} ` : ""}${rxNextStep(rx!)}` : "Need a consultation? Talk to a registered doctor, or upload a prescription you already have. The doctor decides independently whether a prescription is right for you."}</p>
                </div>
              </div>
              {rejected ? (
                <div className="flex flex-wrap gap-2">
                  <Btn size={48} icon="rx-up" href={`/upload-rx?order=${o.id}`}>{rx!.kind === "e" ? "Upload a prescription" : "Upload a clearer copy"}</Btn>
                  <Btn size={48} variant="secondary" href={`/track/${o.id}`}>{stage < 1 ? "Cancel or track" : "Track order"}</Btn>
                </div>
              ) : !reviewing && <Link href={`/upload-rx?order=${o.id}`} className="t-btn-s flex min-h-11 items-center self-start text-green">Or upload a prescription instead</Link>}
            </div>
          )}
          {o.rxId && !o.rxPending && <p className="t-caption flex items-start gap-2 text-ink-2"><Icon name="rx-doc" size={16} className="text-green-700 shrink-0" /><span className="min-w-0">Dispensed against prescription #{o.rxId}</span></p>}
        </div>
      </section>

      {!cancelled && <InstallCard />}

      {!cancelled && (
        <section className="mx-4 flex flex-col gap-3.5 rounded-2xl border border-mint-200 bg-surface p-4">
          <h2 className="t-h3">What happens <span className="text-green">next</span></h2>
          <ol className="flex flex-col gap-3.5">
            {(o.rxPending ? NEXT_RX : NEXT).map(([ic, t, s], i) => (
              <li key={t} className="flex items-center gap-3">
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${i === 0 ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={ic} /></span>
                <div><p className="t-title">{t}</p><p className="t-caption text-muted">{s}</p></div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mx-4 flex flex-col gap-3 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">Order <span className="text-green">details</span></h2>
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {(allLines || lines.length <= 4 ? lines : lines.slice(0, 3)).map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2.5">
              <span className="art-bg flex size-10 shrink-0 overflow-hidden rounded-lg border border-mint-200 p-0.5"><ProductArt p={l.p!} scale={0.36} className="size-full" /></span>
              <span className="min-w-0 flex-1">
                <span className="t-title flex items-center gap-1.5"><span className="truncate">{l.p!.name}</span>{l.p!.rx && <span className="t-micro shrink-0 rounded-md bg-red-bg px-1.5 text-red">Rx</span>}</span>
                <span className="t-caption block truncate text-muted">Qty {l.qty}{extra.length && l.ph ? ` · from ${pharmacy(l.ph).name}` : ""}</span>
              </span>
              {l.price != null && <span className="t-title shrink-0">{inr(l.price * l.qty)}</span>}
            </li>
          ))}
        </ul>
        {lines.length > 4 && (
          <button type="button" aria-expanded={allLines} onClick={() => setAllLines(!allLines)} className="t-btn-s -mt-1 flex min-h-11 items-center justify-center gap-1 rounded-xl bg-mint-50 text-green">
            {allLines ? "Show fewer" : `Show all ${lines.length} items`}<Icon name="chev-d" size={16} className={allLines ? "rotate-180" : ""} />
          </button>
        )}
        <div className="t-body flex flex-col gap-1.5 text-ink-2">
          {priced && <p className="flex"><span className="flex-1">Item total</span><span className="text-ink">{inr(itemTotal)}</span></p>}
          {split ? (
            <>
              <p className="flex"><span className="flex-1">Delivery · {SPEEDS[o.speed].label}{extra.length ? ` · ${stops.length} pickups` : ""}</span><span className={o.delivery ? "text-ink" : "text-green"}>{o.delivery ? inr(o.delivery) : "No delivery fee"}</span></p>
              <p className="flex"><span className="flex-1">Handling charge</span><span className="text-ink">{inr(handling)}</span></p>
              {!!o.discount && <p className="flex"><span className="flex-1">Coupon{o.coupon ? ` · ${o.coupon}` : ""}</span><span className="text-green">− {inr(o.discount)}</span></p>}
            </>
          ) : priced && (
            <>
              <p className="flex"><span className="flex-1">Handling charge</span><span className="text-ink">{inr(handling)}</span></p>
              {rest > 0 && <p className="flex"><span className="flex-1">Delivery · {SPEEDS[o.speed].label}</span><span className="text-ink">{inr(rest)}</span></p>}
              {rest === 0 && <p className="flex"><span className="flex-1">Delivery · {SPEEDS[o.speed].label}</span><span className="text-green">No delivery fee</span></p>}
              {rest < 0 && <p className="flex"><span className="flex-1">Delivery, less offers</span><span className="text-green">− {inr(-rest)}</span></p>}
            </>
          )}
          {!!o.walletUsed && <p className="flex"><span className="flex-1">MedMate Money</span><span className="text-green">− {inr(o.walletUsed)}</span></p>}
          <p className="t-total flex border-t border-dashed border-line-2 pt-2 text-ink"><span className="flex-1">{cancelled ? "Order value" : o.pay === "cod" ? "To pay on delivery" : "Paid"}</span><span className="text-forest">{inr(o.total)}</span></p>
        </div>
        {!cancelled && o.pay === "cod" && <p className="t-caption flex items-start gap-2 rounded-xl bg-mint-50 px-3 py-2 text-ink-2"><Icon name="cash" size={16} className="text-green-700 shrink-0" /><span className="min-w-0">Keep {inr(o.total)} ready for the rider.</span></p>}
        <dl className="t-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 border-t border-line pt-3">
          <dt className="text-muted">Deliver to</dt>
          <dd className="min-w-0 text-ink"><b>{dest.label}</b> · {dest.line}{dest.receiver ? ` · ${dest.receiver}` : ""}</dd>
          {o.note && <><dt className="text-muted">Instructions</dt><dd className="min-w-0 text-ink">{o.note}</dd></>}
          {stops.map((x, i) => (
            <Fragment key={x.id}>
              <dt className="text-muted">{stops.length > 1 ? `Pharmacy ${i + 1}` : "Sold by"}</dt>
              <dd className="min-w-0 text-ink"><Link href={`/pharmacy/${x.id}`} className="font-bold text-green underline">{x.name}</Link>, {x.area}{x.km > NEAR_KM ? " (far)" : ""} · Drug licence {x.licence} · Pharmacist {x.pharmacist.name} ({x.pharmacist.reg})</dd>
            </Fragment>
          ))}
          <dt className="text-muted">Payment</dt>
          <dd className="text-ink">{paid}</dd>
        </dl>
      </section>

      {leftInCart > 0 && !cancelled && (
        <Link href="/cart" className="press mx-4 flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="bag" /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">{plural(leftInCart, "item")} still in your cart</span><span className="t-caption block text-muted">Not part of this order and not charged. Order them separately.</span></span>
          <Icon name="chev-r" size={16} className="text-faint" />
        </Link>
      )}

      {!cancelled && (
        <section className="mx-4 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-gold to-gold-200 p-3.5 text-forest">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="gift" /></span>
          <div className="flex-1"><p className="t-title">You earned {inr(ORDER_REWARD)} MedMate Money</p><p className="t-caption">{o.walletUsed ? `${inr(o.walletUsed)} used on this order · ` : ""}Wallet balance {inr(app.wallet)}</p></div>
        </section>
      )}

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">Cancellation and <span className="text-green">help</span></h2>
        <p className="t-caption text-ink-2">{cancelled ? `This order was cancelled. Nothing was charged${o.walletUsed ? ` and ${inr(o.walletUsed)} went back to your MedMate Money` : ""}.` : stage === 0 ? "You can cancel free of charge until the pharmacy starts packing, from the tracking screen. Any MedMate Money used goes back to your wallet." : "The pharmacy has started packing, so this order can no longer be cancelled in the app. Contact us if something is wrong."}</p>
        <div className="flex flex-wrap gap-2">
          {telHref && <a href={telHref} className="press t-btn-s flex h-11 items-center gap-1.5 rounded-xl bg-mint-100 px-3.5 text-green-700"><Icon name="phone" size={16} />Call support</a>}
          {waHref() && <a href={waHref(`Order ${o.id}: `)} target="_blank" rel="noopener noreferrer" className="press t-btn-s flex h-11 items-center gap-1.5 rounded-xl bg-mint-100 px-3.5 text-green-700"><Icon name="chat" size={16} />WhatsApp</a>}
          <Link href="/help" className="press t-btn-s flex h-11 items-center gap-1.5 rounded-xl border border-line-2 px-3.5 text-ink-2"><Icon name="help" size={16} />{hasSupport ? "Help centre" : "Get help"}</Link>
          <Link href="/legal/payments" className="press t-btn-s flex h-11 items-center rounded-xl px-2 text-green underline">Refund policy</Link>
        </div>
      </section>

      {app.perms.notifications !== "granted" && !cancelled && (
        <button type="button" onClick={() => ask("notifications")} className="press mx-4 flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3.5 text-left">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="bell" /></span>
          <span className="flex-1"><span className="t-title block">Get live order updates</span><span className="t-caption block text-muted">Know when your order is packed and on the way</span></span>
          <span className="t-btn-s text-green">Turn on</span>
        </button>
      )}
      <ActionBar>
        {o.rxPending && !reviewing && !rejected && !cancelled ? <Btn size={52} block icon="phone" href={`/consult/${o.id}`}>Request a doctor call</Btn> : <Btn size={52} block chevron href={cancelled ? "/home" : `/track/${o.id}`}>{cancelled ? "Back to home" : "Track order"}</Btn>}
        {o.rxPending && !reviewing && !rejected && !cancelled ? <Btn variant="ghost" block href={`/track/${o.id}`}>Track order</Btn> : <Btn variant="ghost" block href={cancelled ? "/orders" : "/home"}>{cancelled ? "See my orders" : "Back to home"}</Btn>}
      </ActionBar>
    </main>
  );
}

export default function Success() {
  return <Guard><SuccessScreen /></Guard>;
}
