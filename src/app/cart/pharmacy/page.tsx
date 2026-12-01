"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PlanCard } from "@/components/plan";
import { BrandHeader, Btn, EmptyState, Guard, Header, Icon } from "@/components/ui";
import { CLOSE_KM, EXPRESS_FEE, FAR_EXTRA_MIN, FAR_FEE, HANDLING, MAX_KM, MAX_STOPS, NEAR_KM, PHARMACIES, SECOND_PICKUP_FEE, inr, plural, type Pharmacy } from "@/lib/data";
import { useApp, useCart } from "@/lib/store";
import { usePricedPlans } from "../plans";

const SORTS = [["best", "Recommended"], ["time", "Fastest"], ["total", "Lowest total"], ["stock", "Most in stock"], ["fee", "Lowest delivery charge"]] as const;
const HOW = [
  ["bag", "Total", `Items at that pharmacy’s price, delivery, and the ${inr(HANDLING)} handling charge, less any coupon or MedMate Money you applied. It is the amount on your bill.`],
  ["box", "Stock", "Whether every item in your cart is in stock there. Missing items are not charged and stay in your cart."],
  ["scooter", "Time", `The pharmacy’s own estimate for Standard delivery. Express is ${inr(EXPRESS_FEE)} more and leaves straight away.`],
  ["store", "More than one pharmacy", `When no single pharmacy has everything, one rider can collect from up to ${MAX_STOPS}. Each extra pickup is ${inr(SECOND_PICKUP_FEE)}.`],
  ["clock", "Distance", `Pharmacies within ${NEAR_KM} km are near. From ${NEAR_KM} to ${MAX_KM} km is far: ${inr(FAR_FEE)} more, about ${FAR_EXTRA_MIN} min slower, no Express. Two far pharmacies are combined only within ${CLOSE_KM} km of each other.`],
] as const;

function Seller({ ph }: { ph: Pharmacy }) {
  return (
    <Link href={`/pharmacy/${ph.id}`} className="press flex items-start gap-3 py-3">
      <span className={`t-btn-s flex size-10 shrink-0 items-center justify-center rounded-xl ${ph.open ? "bg-forest text-gold" : "bg-surface-3 text-muted"}`}>{ph.initials}</span>
      <span className="min-w-0 flex-1">
        <span className="t-title flex items-center gap-1"><span className="truncate">{ph.name}</span>{ph.open && <Icon name="shield" size={14} className="shrink-0 text-green" />}</span>
        <span className="t-caption block text-muted">{ph.area} · {ph.km} km · {ph.hours}</span>
        <span className="t-caption block text-ink-2">Drug licence {ph.licence}</span>
        <span className="t-caption block text-ink-2">Pharmacist {ph.pharmacist.name} · {ph.pharmacist.reg}</span>
      </span>
      <Icon name="chev-r" size={16} className="mt-3 shrink-0 text-faint" />
    </Link>
  );
}

function CompareScreen() {
  const app = useApp();
  const cart = useCart();
  const router = useRouter();
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("best");
  const [how, setHow] = useState(false);
  const priced = usePricedPlans(true);
  if (cart.basketCount === 0)
    return (
      <main className="flex flex-1 flex-col">
        <Header title="Choose a pharmacy" back="/cart" />
        <EmptyState icon="store" title="Your cart is empty" text="Add medicines first. Then we compare nearby licensed pharmacies on stock, time and total for you.">
          <Btn href="/home">Start shopping</Btn>
          <Btn variant="ghost" href="/pharmacies">Browse pharmacies</Btn>
        </EmptyState>
      </main>
    );
  let list = priced;
  if (sort === "time") list = [...list].sort((a, b) => a.eta - b.eta);
  if (sort === "total") list = [...list].sort((a, b) => a.total - b.total);
  if (sort === "stock") list = [...list].sort((a, b) => a.missing.length - b.missing.length || a.total - b.total);
  if (sort === "fee") list = [...list].sort((a, b) => a.delivery - b.delivery || a.total - b.total);
  const activeId = cart.chosen ? (cart.plan?.id ?? null) : null;
  const full = list.filter((p) => p.missing.length === 0).length;
  const shown = new Set(list.flatMap((p) => p.stops.map((x) => x.id)));
  const sellers = PHARMACIES.filter((p) => shown.has(p.id));
  const closed = PHARMACIES.filter((p) => !p.open && p.km <= MAX_KM);
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="Choose a pharmacy" back="/cart">
        <p className="t-hero mt-5">{plural(list.length, "way")} to get <span className="text-gold">your order</span></p>
        <p className="t-body-s mt-1 text-mint-200">{plural(cart.basketCount, "item")} in your cart · {full ? `${plural(full, "option")} with everything in stock` : "no single option has everything right now"}</p>
      </BrandHeader>

      {cart.chosen && (
        <div className="mx-4 flex items-center gap-3 rounded-2xl border-[1.5px] border-green bg-surface p-3">
          <Icon name="check" size={20} className="shrink-0 text-green" />
          <p className="t-caption min-w-0 flex-1 text-ink-2">Now chosen: <b className="text-ink">{cart.stops.map((x) => x.name).join(" + ")}</b> · {inr(cart.toPay)} to pay</p>
          <Link href="/cart" className="t-btn-s flex min-h-11 shrink-0 items-center text-green">Keep</Link>
        </div>
      )}

      <div className="no-scrollbar sticky top-0 z-30 -mt-1 flex gap-2 overflow-x-auto border-b border-line bg-page px-4 py-2" role="group" aria-label="Sort options">
        {SORTS.map(([k, l]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} className={`t-body h-11 shrink-0 rounded-full px-3.5 ${sort === k ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{l}</button>)}
      </div>

      <div className="flex flex-col gap-2 px-4">
        <p className="t-caption text-muted">Tap an option to use it. Amounts are what you pay: items, delivery and the {inr(HANDLING)} handling charge{app.coupon ? `, with ${app.coupon} applied` : ""}.</p>
        {list.map((p) => <PlanCard key={p.id} plan={p} basket={cart.basketCount} active={p.id === activeId} onSelect={() => { app.choose(p.ph.id, p.stops.slice(1).map((x) => x.id), p.parcels ? 2 : 1); app.notify(`${p.stops.length > 1 ? `${p.stops.length} pharmacies` : p.ph.name} will fulfil your order`); router.push("/cart"); }} />)}
        {list.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-mint-200 bg-surface px-4 py-10 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-mint-100 text-green"><Icon name="store" size={24} /></span>
            <p className="t-title">No open pharmacy stocks these items right now</p>
            <p className="t-caption text-muted">{closed.length ? `${closed.map((x) => `${x.name} (${x.hours.toLowerCase()})`).join(", ")} may have them when open.` : "Try again in a while, or remove an item and compare again."}</p>
            <Btn variant="secondary" href="/cart">Back to cart</Btn>
          </div>
        )}
      </div>

      {cart.needsRx && list.length > 0 && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl bg-red-bg/60 p-3 text-ink-2"><Icon name="rx-doc" size={16} className="mt-px shrink-0 text-red" /><span>Your cart has prescription medicines. Whichever pharmacy you choose, its pharmacist dispenses them only against a valid prescription.</span></p>}

      <section className="mx-4 rounded-2xl border border-mint-200 bg-surface p-4">
        <button type="button" aria-expanded={how} onClick={() => setHow(!how)} className="flex min-h-11 w-full items-center gap-2 text-left">
          <h2 className="t-h3 flex-1">How we <span className="text-green">compare</span></h2>
          <Icon name="chev-d" size={20} className={`text-muted transition-transform duration-200 ${how ? "rotate-180" : ""}`} />
        </button>
        {how && (
          <ul className="mt-2 flex flex-col gap-3">
            {HOW.map(([ic, t, s]) => <li key={t} className="flex items-start gap-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-mint-100 text-green-700"><Icon name={ic} size={16} /></span><span><span className="t-title block">{t}</span><span className="t-caption text-muted">{s}</span></span></li>)}
            <li className="t-caption text-muted">“Best choice” has the fewest missing items, then the lowest total. A far pharmacy with everything ranks behind a near one that is one item short, so most of your order can leave now.</li>
          </ul>
        )}
      </section>

      {sellers.length > 0 && (
        <section className="mx-4 rounded-2xl border border-mint-200 bg-surface px-4 pt-3">
          <h2 className="t-h3 pb-1">Licensed <span className="text-green">pharmacies</span> in these options</h2>
          <div className="divide-y divide-line">{sellers.map((ph) => <Seller key={ph.id} ph={ph} />)}</div>
        </section>
      )}

      {closed.length > 0 && list.length > 0 && <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="clock" size={14} className="mt-px shrink-0" />Closed now and not compared: {closed.map((x) => `${x.name} (${x.hours.toLowerCase()})`).join(", ")}.</p>}
      <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="info" size={14} className="mt-px shrink-0" />Each pharmacy sets its own prices and delivery charge. Demo build: stock, prices, charges and licence details are sample values.</p>
    </main>
  );
}

export default function Compare() {
  return <Guard><CompareScreen /></Guard>;
}
