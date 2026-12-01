"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PlanCard } from "@/components/plan";
import { AddControl, Btn, EmptyState, Guard, Header, Icon, IconTile, ProductArt, Radio } from "@/components/ui";
import { COUPONS, EXPRESS_FEE, FAR_EXTRA_MIN, FAR_FEE, HANDLING, MAX_KM, MAX_STOPS, NEAR_KM, PRODUCTS, SECOND_PICKUP_FEE, SPEEDS, TWO_PARTNER_FEE, deliveryFee, inDeliveryRange, inr, pharmacy, plural, priceAt, product, sellers, similarOf, speedEta, worthShowing, type Plan, type Product, type Speed } from "@/lib/data";
import { ORDER_REWARD, RX_STATUS, useAddress, useApp, useCart } from "@/lib/store";
import { COUPON_TERMS, FLAT50_MIN, useCouponChecks } from "./coupons";
import { CompareSheet, OfferWorking } from "./compare";
import { PaySheet } from "./pay-sheet";
import { BillRow, Card, Explain, HIT, Line, Step, slots } from "./parts";
import { usePricedPlans } from "./plans";
import { withNext } from "../location/next";

const SPEED_ICON: Record<Speed, string> = { express: "bolt", standard: "scooter", scheduled: "clock" };
const SPEED_SUB: Record<Speed, string> = {
  express: "A dedicated rider leaves as soon as it is packed",
  standard: "Shares a rider with nearby orders. No extra charge.",
  scheduled: "Delivered in the 2-hour window you pick. No delivery fee.",
};
const NOTES = ["Leave at the door", "Call on arrival", "Avoid ringing the bell", "Hand to security"];
/** What the pharmacy does if an item cannot be supplied as ordered. Sent with the order. */
const SUBS = [
  ["call", "phone", "Call me first", "The pharmacy calls you before making any change", "call me first", "Call me"],
  ["same", "pill", "Same medicine, another brand is fine", "Only the same salt, strength and form. Never a different medicine", "same salt OK", "Other brand"],
  ["none", "x", "Don’t substitute", "Leave the item out of this order", "don’t substitute", "Leave it out"],
] as const;
type Sub = (typeof SUBS)[number][0];
/** Only Cash on Delivery is live. UPI and cards switch on once a payment partner is connected; until then they are shown but cannot be chosen. */
const PAY = [["cod", "cash", "Cash"], ["upi", "upi", "UPI"], ["card", "card", "Card"]] as const;
/** Lines shown before "Show all" in a long basket. */
const FIRST_LINES = 3;

/** Small add-on tile for the checkout rail: photo, name, price and ADD in one 64px row. */
function MiniAdd({ p }: { p: Product }) {
  return (
    <div className="flex w-[232px] shrink-0 items-center gap-2.5 rounded-xl border border-line bg-surface p-2">
      <Link href={`/product/${p.id}`} aria-label={p.name} className="art-bg flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg"><ProductArt p={p} className="size-full p-1" /></Link>
      <Link href={`/product/${p.id}`} className="min-w-0 flex-1"><span className="t-caption line-clamp-2 text-ink">{p.name}</span><span className="t-btn-s block">{inr(priceAt(p, null))}</span></Link>
      <AddControl p={p} />
    </div>
  );
}
const MAX_NOTE = 100;
/** Checkout choices kept for this tab, so a trip to change the address or upload a prescription doesn’t lose them. */
const SAVED = "medmate-checkout";
type Saved = { chip: string | null; extra: string; sub: Sub; slot: string | null; rxChoice: "doctor" | "upload" };
const CHANGE_ADDRESS = withNext("/location", "/cart");

function CartScreen() {
  const app = useApp();
  const cart = useCart();
  const router = useRouter();
  const placing = useRef(false);
  const [chip, setChip] = useState<string | null>(null);
  const [extra, setExtra] = useState("");
  const [sub, setSub] = useState<Sub>("call");
  const [slot, setSlot] = useState<string | null>(null);
  const [rxChoice, setRxChoice] = useState<"doctor" | "upload">("doctor");
  const addr = useAddress();
  const coupons = useCouponChecks();
  const slotList = useMemo(() => slots(), []);
  const priced = usePricedPlans();
  const allPriced = usePricedPlans(true);
  const [compare, setCompare] = useState(false);
  const [allLines, setAllLines] = useState(false);
  const [riderOpen, setRiderOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const restored = useRef(false);
  // Every hook runs before the empty-basket return, so removing the last item never changes the hook order.
  useEffect(() => {
    if ((!cart.far && !cart.parcels) || app.speed !== "express") return;
    app.set({ speed: "standard" });
    app.notify(cart.far ? "Express isn’t available from a far pharmacy, so delivery is now Standard" : "Express isn’t available with two parcels, so delivery is now Standard", undefined, "warn");
  }, [cart.far, cart.parcels, app.speed, app]);
  // Bring back the choices made before leaving checkout (address, prescription upload, a product page).
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(SAVED) ?? "null") as Partial<Saved> | null;
      if (v) {
        if (typeof v.chip === "string" && NOTES.includes(v.chip)) setChip(v.chip);
        if (typeof v.extra === "string") setExtra(v.extra.slice(0, MAX_NOTE));
        if (SUBS.some((x) => x[0] === v.sub)) setSub(v.sub as Sub);
        if (typeof v.slot === "string" && slotList.includes(v.slot)) setSlot(v.slot);
        if (v.rxChoice === "upload" || v.rxChoice === "doctor") setRxChoice(v.rxChoice);
      }
    } catch { /* storage blocked or bad JSON: start fresh */ }
    restored.current = true;
  }, [slotList]);
  useEffect(() => {
    if (!restored.current || placing.current) return;
    try { sessionStorage.setItem(SAVED, JSON.stringify({ chip, extra, sub, slot, rxChoice } satisfies Saved)); } catch { /* storage blocked */ }
  }, [chip, extra, sub, slot, rxChoice]);
  // Nothing chosen yet: start with the "Best choice" option. The customer can still change it.
  const bestId = priced[0]?.id;
  useEffect(() => {
    if (app.cartPh || cart.basketCount === 0 || !bestId) return;
    const best = priced.find((p) => p.id === bestId);
    if (!best) return;
    app.choose(best.ph.id, best.stops.slice(1).map((x) => x.id), best.parcels ? 2 : 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.cartPh, cart.basketCount, bestId]);
  // FLAT50 is held to health products only: prescription medicines never count towards an offer.
  const flatBlocked = app.coupon === "FLAT50" && cart.needsRx && coupons.otcTotal < FLAT50_MIN;
  useEffect(() => {
    if (!flatBlocked) return;
    app.set({ coupon: null });
    app.notify("FLAT50 removed: prescription medicines don’t count towards ₹399");
  }, [flatBlocked, app]);

  if (cart.basketCount === 0) {
    const last = app.orders.find((o) => o.status !== "cancelled");
    const again = last ? last.lines.map((l) => product(l.id)).filter((p): p is Product => !!p && !p.rx) : [];
    return (
      <main className="flex flex-1 flex-col">
        <Header title="Your cart" />
        <EmptyState icon="bag" title="Your cart is empty" text="Add medicines from a licensed pharmacy near you, or upload a prescription and the pharmacy will pack it.">
          <Btn href="/pharmacies">Browse pharmacies</Btn>
          <Btn variant="ghost" href="/upload-rx">Upload prescription</Btn>
          {again.length > 0 && (
            <button type="button" onClick={() => { again.forEach((p) => app.add(p.id)); app.notify(`${plural(again.length, "item")} from your last order added`); }} className="press mt-2 flex w-full max-w-[320px] items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3 text-left">
              <span className="flex shrink-0">{again.slice(0, 3).map((p, i) => <span key={p.id} className={`art-bg flex size-10 overflow-hidden rounded-xl border-2 border-surface p-0.5 ${i ? "-ml-3" : ""}`}><ProductArt p={p} scale={0.36} className="size-full" /></span>)}</span>
              <span className="min-w-0 flex-1"><span className="t-title block">Add from your last order</span><span className="t-caption block truncate text-muted">{again.map((p) => p.name).join(", ")}</span></span>
              <Icon name="plus" size={20} className="text-green" />
            </button>
          )}
          {last && again.length === 0 && <Link href="/orders" className={`t-btn-s text-green ${HIT} !my-0`}>See your past orders</Link>}
        </EmptyState>
      </main>
    );
  }

  const isSched = app.speed === "scheduled";
  const subLabel = SUBS.find((x) => x[0] === sub)![4];
  const note = [chip, extra.trim(), `If unavailable: ${subLabel}`, isSched && slot ? `Slot: ${slot}` : null].filter(Boolean).join(" · ");
  // One tap, one order: a double tap or a slow render must not place it twice.
  const method = app.pay === "upi" || app.pay === "card" ? app.pay : "cod";
  const place = (paidRef?: string) => {
    if (placing.current) return;
    placing.current = true;
    const o = app.placeOrder(note, paidRef);
    try { sessionStorage.removeItem(SAVED); } catch { /* storage blocked */ }
    router.replace(`/payment/success/${o.id}`);
  };
  // UPI and card go through the sample payment screen first; cash places the order straight away.
  const pay = () => (method === "cod" ? place() : setPaying(true));
  const rxLines = cart.lines.filter((l) => l.product.rx);
  const uncovered = app.rx ? rxLines.filter((l) => !app.rx!.meds.includes(l.product.id)) : rxLines;
  // Only the options worth choosing between; the full list stays on the comparison page. The current choice is never hidden.
  const activeId = cart.plan?.id ?? null;
  const options = worthShowing(allPriced, activeId);
  const choosePlan = (p: Plan) => app.choose(p.ph.id, p.stops.slice(1).map((x) => x.id), p.parcels ? 2 : 1);
  const servable = inDeliveryRange(addr);
  const twoPartners = !!cart.parcels;
  const noSingle = options.length > 0 && !options.some((p) => p.stops.length === 1 && p.missing.length === 0);
  const freeAt = cart.chosen ? cart.ph.freeAbove : null;
  const toFree = freeAt != null ? Math.max(0, freeAt - cart.subtotal) : 0;
  const ready = cart.chosen && cart.count > 0 && (!isSched || !!slot) && servable;
  const inCart = new Set(cart.lines.map((l) => l.product.id));
  // Suggestions follow what is in the basket: over-the-counter items from the same categories first, cheap everyday
  // items after, never prescription medicines and never the same item twice.
  const cartCats = new Set(cart.lines.map((l) => l.product.cat));
  const EVERYDAY = ["fever", "cold", "stomach", "vitamins", "firstaid", "personal"];
  const addOns = PRODUCTS.filter((p) => !p.rx && p.img && !inCart.has(p.id) && p.price <= 300 && (cartCats.has(p.cat) || EVERYDAY.includes(p.cat)))
    .sort((a, b) => Number(cartCats.has(b.cat)) - Number(cartCats.has(a.cat)) || a.price - b.price)
    .slice(0, 8);
  const base = cart.plan?.delivery ?? 0;
  const freeDel = app.coupon === "FREEDEL";
  const fee = (k: Speed) => (freeDel ? 0 : k === "express" ? base + EXPRESS_FEE : k === "scheduled" ? 0 : base);
  // Delivery charge, piece by piece, so the bill can say where every rupee comes from.
  const storeFee = cart.chosen ? deliveryFee(cart.ph, cart.subtotal) : 0;
  const pickups = Math.max(0, cart.stops.length - 1);
  const parts: [string, number][] = cart.chosen && cart.count > 0 && !isSched ? [
    ...(cart.parcels ? [["2 delivery partners", TWO_PARTNER_FEE] as [string, number], ...(cart.stops.length > 2 ? [[`${plural(cart.stops.length - 2, "extra pickup")} × ${inr(SECOND_PICKUP_FEE)}`, (cart.stops.length - 2) * SECOND_PICKUP_FEE] as [string, number]] : [])] : [
      [`${cart.ph.name} delivery charge${cart.ph.freeAbove != null && storeFee === 0 ? ` (waived above ${inr(cart.ph.freeAbove)})` : ""}`, storeFee] as [string, number],
      ...(pickups ? [[`${plural(pickups, "extra pickup")} × ${inr(SECOND_PICKUP_FEE)}`, pickups * SECOND_PICKUP_FEE] as [string, number]] : []),
    ]),
    ...(cart.far ? [[`Far pharmacy (over ${NEAR_KM} km)`, FAR_FEE] as [string, number]] : []),
    ...(app.speed === "express" && !cart.far ? [["Express rider", EXPRESS_FEE] as [string, number]] : []),
  ] : [];
  // Savings shown to the customer count health products only, so no prescription medicine is advertised as discounted.
  const otcMrpOff = cart.lines.filter((l) => !l.product.rx).reduce((a, l) => a + (l.product.mrp - l.price) * l.qty, 0);
  const saved = otcMrpOff + cart.offerTotal + cart.discount + cart.deliveryWas;
  const hasRx = rxLines.length > 0;
  const couponInfo = app.coupon ? coupons.checks.find((c) => c.code === app.coupon) : null;
  // A pharmacy chosen from its storefront can be closed: then there is no live ETA, only when it opens.
  const shut = cart.chosen ? cart.stops.find((x) => !x.open) : undefined;
  const opensAt = shut ? `opens ${shut.opens ?? "later"}` : "";
  const eta = cart.chosen ? (shut ? `Closed now · ${opensAt}` : isSched ? (slot ?? "Pick a slot") : speedEta(app.speed, cart.eta)) : "";
  let n = 0;
  const cta = !servable ? "We don’t deliver here yet" : !cart.chosen ? "Choose a pharmacy to continue" : cart.count === 0 ? "Nothing in stock here" : isSched && !slot ? "Pick a delivery slot" : method === "cod" ? "Place order" : `Pay ${inr(cart.toPay)}`;

  return (
    <main className="flex flex-1 flex-col gap-3 bg-page">
      <section className="brand-zone rounded-b-3xl px-4 pb-4 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
          <div className="min-w-0 flex-1">
            <h1 className="t-h3">Checkout</h1>
            <p className="t-caption truncate text-mint-200">{plural(cart.basketCount, "item")} · {cart.chosen ? cart.stops.map((x) => x.name).join(" + ") : "pharmacy not chosen yet"}</p>
          </div>
          <Link href="/help" className="t-btn-s flex h-11 items-center gap-1 rounded-xl border border-white/30 px-3"><Icon name="help" size={16} />Help</Link>
        </div>
        <ol className="mt-4 flex items-center gap-2" aria-label="Checkout steps">
          {(cart.needsRx ? ["Cart", "Pharmacy", "Rx", "Pay"] : ["Cart", "Pharmacy", "Pay"]).map((s, i, all) => {
            const done = s === "Cart" || (s === "Pharmacy" && cart.chosen) || (s === "Rx" && !!app.rx && uncovered.length === 0 && app.rx.status !== "rejected");
            return (
              <li key={s} className="flex flex-1 items-center gap-2">
                <span className={`t-micro flex size-6 shrink-0 items-center justify-center rounded-full ${done ? "bg-gold text-forest" : "border border-white/40"}`}>{done ? <Icon name="check" size={12} /> : i + 1}</span>
                <span className={`t-micro ${done ? "text-white" : "text-mint-200"}`}>{s}<span className="sr-only">{done ? ", done" : ", to do"}</span></span>
                {i < all.length - 1 && <span className="h-px flex-1 bg-white/25" />}
              </li>
            );
          })}
        </ol>
      </section>

      <Card title={<Step n={++n}>Your <span className="text-green">medicines</span></Step>} right={<Link href={cart.chosen ? `/pharmacy/${cart.ph.id}` : "/home"} className={`t-btn-s gap-0.5 text-green ${HIT}`}><Icon name="plus" size={16} />Add items</Link>}>
        <div className="-my-1 divide-y divide-line border-t border-line">
          {(allLines || cart.lines.length <= FIRST_LINES + 1 ? cart.lines : cart.lines.slice(0, FIRST_LINES)).map((l) => <Line key={l.product.id} p={l.product} qty={l.qty} price={l.price} rx={app.rx} from={cart.stops.length > 1 ? l.ph?.name : undefined} offers={cart.offers.items[l.product.id]} />)}
        </div>
        {cart.lines.length > FIRST_LINES + 1 && (
          <button type="button" aria-expanded={allLines} onClick={() => setAllLines(!allLines)} className="t-btn-s flex min-h-11 items-center justify-center gap-1 rounded-xl bg-mint-50 text-green">
            {allLines ? "Show fewer" : `Show all ${cart.lines.length} items`}<Icon name="chev-d" size={16} className={allLines ? "rotate-180" : ""} />
          </button>
        )}
        <p className="t-caption flex items-start gap-1.5 text-muted">
          <Icon name="shield" size={14} className="mt-px shrink-0 text-green-700" />
          {cart.chosen ? `Prices set by ${cart.stops.length > 1 ? "each pharmacy" : cart.ph.name}; packed by its registered pharmacist.` : "Standard prices. The final price depends on the pharmacy."}
        </p>
      </Card>

      {addOns.length > 0 && (
        <section className="flex flex-col gap-2 pl-4">
          <h2 className="t-title">Add before you <span className="text-green">check out</span></h2>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pr-4">{addOns.map((p) => <MiniAdd key={p.id} p={p} />)}</div>
        </section>
      )}

      <Card title={<Step n={++n}>Deliver <span className="text-green">to</span></Step>} right={<Link href={CHANGE_ADDRESS} className={`t-btn-s text-green ${HIT}`}>Change</Link>}>
        <div className="flex items-center gap-3">
          <IconTile name={addr.icon} />
          <div className="min-w-0 flex-1"><p className="t-title">{addr.label}</p><p className="t-caption text-muted">{addr.line}{addr.pin && !addr.line.includes(addr.pin) ? ` · ${addr.pin}` : ""}</p></div>
        </div>
        {(addr.receiver || addr.phone) && <p className="t-caption flex items-start gap-1.5 text-ink-2"><Icon name="user" size={14} className="text-green-700 shrink-0 mt-px" /><span className="min-w-0">Receiver: <b className="text-ink">{addr.receiver || "You"}</b>{addr.phone ? ` · +91 ${addr.phone.replace(/(\d{5})(\d+)/, "$1 $2")}` : ""}</span></p>}
        {!servable && <p className="t-caption flex items-start gap-1.5 rounded-xl bg-gold-50 px-3 py-2 text-gold-ink"><Icon name="info" size={14} className="mt-px shrink-0" /><span>We don’t deliver to this address yet: no partner pharmacy is within {MAX_KM} km. Your cart is saved and nothing is charged. <Link href={CHANGE_ADDRESS} className="font-bold underline">Try another address</Link></span></p>}
        <button type="button" aria-expanded={riderOpen} onClick={() => setRiderOpen(!riderOpen)} className="t-btn-s -mb-1 flex min-h-11 items-center gap-1.5 border-t border-line pt-1 text-left text-green">
          <Icon name="edit" size={14} />
          <span className="min-w-0 flex-1 truncate">{chip || extra.trim() ? <span className="text-ink-2">Rider note: <b className="text-ink">{[chip, extra.trim()].filter(Boolean).join(" · ")}</b></span> : "Add instructions for the rider"}</span>
          <Icon name="chev-d" size={16} className={riderOpen ? "rotate-180" : ""} />
        </button>
        {riderOpen && <>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {NOTES.map((n) => <button key={n} type="button" aria-pressed={chip === n} onClick={() => setChip(chip === n ? null : n)} className={`t-caption h-11 shrink-0 rounded-full px-3.5 ${chip === n ? "bg-forest text-white" : "border border-line-2 text-ink-2"}`}>{n}</button>)}
        </div>
        <label className="flex flex-col gap-1">
          <span className="sr-only">Other instructions</span>
          <input value={extra} maxLength={MAX_NOTE} onChange={(e) => setExtra(e.target.value)} placeholder="Other directions, e.g. gate 2, 3rd floor" className="t-body h-12 w-full rounded-xl border border-line-2 bg-surface px-3.5 outline-none placeholder:text-muted focus:border-green focus:ring-[3px] focus:ring-mint-200" />
          {extra.length > MAX_NOTE - 20 && <span className="t-caption text-right text-muted">{MAX_NOTE - extra.length} characters left</span>}
        </label>
        <p className="t-caption text-muted">Please don’t add health details here. The rider can see this note.</p>
        </>}
      </Card>

      <section className="flex flex-col gap-2 px-4">
        <div className="flex items-center"><h2 className="t-h3 flex-1"><Step n={++n}>Choose your <span className="text-green">pharmacy</span></Step></h2>{options.length > 1 && <Link href="/cart/pharmacy" className={`t-btn-s gap-0.5 text-green ${HIT}`}>Sort &amp; compare<Icon name="chev-r" size={16} /></Link>}</div>
        <p className="t-caption -mt-1 text-muted">{noSingle ? "No single pharmacy has every item, so more than one fills your order. " : ""}Totals include offers, delivery and the {inr(HANDLING)} handling charge. Lowest first.</p>
        {options.map((p) => <PlanCard key={p.id} compact plan={p} basket={cart.basketCount} active={p.id === activeId} base={options[0]} cheapest={options[0].total === Math.min(...options.map((x) => x.total))} onSelect={() => { if (p.id === activeId) return; choosePlan(p); app.notify(`${p.stops.length > 1 ? `${p.stops.length} pharmacies` : p.ph.name} will fulfil your order`); }} />)}
        {options.length > 1 && <button type="button" onClick={() => setCompare(true)} className="t-btn-s flex min-h-11 items-center justify-center gap-1 rounded-xl border border-green bg-surface text-green">Compare prices by shop</button>}
        {toFree > 0 && app.speed === "standard" && !freeDel && <p className="t-caption text-muted">Add {inr(toFree)} more and {cart.ph.name} waives its delivery charge.</p>}
        {shut && <p className="t-caption flex items-start gap-1.5 rounded-xl bg-gold-50 px-3 py-2 text-gold-ink"><Icon name="clock" size={14} className="mt-px shrink-0" /><span>{shut.name} is closed now · {opensAt}; your order is delivered after it opens.</span></p>}
        {options.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-mint-200 bg-surface px-4 py-8 text-center">
            <IconTile name="store" />
            <p className="t-title">No open pharmacy stocks these items right now</p>
            <p className="t-caption text-muted">Some pharmacies may be closed. Try again later, or remove an item and compare again.</p>
          </div>
        )}
      </section>

      {cart.missing.length > 0 && (
        <Card className="!border-red/40 !bg-red-bg/40">
          <div className="flex items-center gap-3">
            <IconTile name="info" tone="red" />
            <div><p className="t-title">{plural(cart.missing.length, "item")} not available at {cart.ph.name}</p><p className="t-caption text-ink-2">Not charged. They stay in your cart for a later order, or add a pickup now.</p></div>
          </div>
          {cart.missing.map(({ product: p, qty }) => {
            const alt = sellers(p.id).filter((x) => x.id !== cart.ph.id)[0];
            const same = alt ? undefined : similarOf(p);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface p-2.5">
                <span className="art-bg flex size-11 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p} scale={0.42} className="size-full" /></span>
                <div className="min-w-0 flex-1"><p className="t-title truncate">{p.name}</p><p className="t-caption text-muted">{alt ? `In stock at ${alt.name} · ${alt.km > NEAR_KM ? `far, ${alt.km} km · about ${alt.eta + FAR_EXTRA_MIN} min, +${inr(FAR_FEE + SECOND_PICKUP_FEE)}` : `about ${alt.eta} min, +${inr(SECOND_PICKUP_FEE)}`}` : "No open pharmacy nearby has it right now"}</p></div>
                {!alt && <Link href={`/request-medicine?product=${p.id}`} className="t-btn-s flex min-h-11 shrink-0 items-center text-green">Request it</Link>}
                {alt && cart.stops.length < MAX_STOPS && <button type="button" className="t-btn-s flex min-h-11 shrink-0 items-center text-green" onClick={() => { app.choose(cart.ph.id, [...cart.stops.slice(1).map((x) => x.id), alt.id]); app.notify(`${alt.name} added as a pickup`); }}>{alt.km > NEAR_KM ? "Add far pickup" : "Add pickup"}</button>}
                <button type="button" aria-label={`Remove ${p.name} from cart`} className="flex size-11 shrink-0 items-center justify-center text-red" onClick={() => app.remove(p.id)}><Icon name="trash" size={16} /></button>
                {same && (
                  <div className="flex basis-full flex-col gap-2 rounded-xl bg-gold-50 p-2.5">
                    <p className="t-title">Approve this change?</p>
                    <p className="t-caption text-ink-2">{same.name}{same.sub ? ` · ${same.sub}` : ""}. Same product in another pack. {same.price === p.price ? "Same price." : `${inr(Math.abs(same.price - p.price))} ${same.price > p.price ? "more" : "less"} at standard price.`}</p>
                    <Btn variant="secondary" block onClick={() => { app.remove(p.id); for (let i = 0; i < qty; i++) app.add(same.id); app.notify(`${same.name} added to your cart`); }}>Approve the change</Btn>
                  </div>
                )}
              </div>
            );
          })}
          <Btn variant="secondary" block href="/cart/pharmacy">Compare other pharmacies</Btn>
        </Card>
      )}

      {cart.needsRx && (app.rx && uncovered.length === 0 && app.rx.status !== "rejected" ? (
        <Card title={<Step n={++n}>Your <span className="text-green">prescription</span></Step>} className="!border-green !bg-mint-50">
          <div className="flex items-center gap-3">
            <IconTile name="rx-doc" tone="white" />
            <div className="min-w-0 flex-1"><p className="t-title flex items-center gap-1.5"><Icon name={RX_STATUS[app.rx.status].icon} size={16} className={app.rx.status === "verified" ? "text-green" : "text-gold-ink"} />{app.rx.status === "verified" ? "Prescription verified" : "Prescription under review"}</p><p className="t-caption text-muted">{app.rx.status === "verified" ? `Checked by ${app.rx.doctor?.name || app.rx.by}${app.rx.doctor?.reg ? ` (${app.rx.doctor.reg})` : ""}` : "You can order now. The pharmacy packs prescription medicines only once it is verified"} · #{app.rx.id}</p></div>
            <button type="button" className="t-btn-s flex min-h-11 items-center text-red" onClick={() => app.set({ rx: null })}>Remove</button>
          </div>
        </Card>
      ) : (
        <section id="rx" className="mx-4 flex scroll-mt-4 flex-col gap-3.5 rounded-2xl bg-surface p-4 shadow-sh1">
          <h2 className="t-h3"><Step n={++n}>Your <span className="text-green">prescription</span></Step></h2>
          <div className="flex items-center gap-3">
            <span className="t-h2 flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest font-serif italic text-gold">Rx</span>
            <div className="min-w-0 flex-1"><p className="t-h3">{app.rx?.status === "rejected" ? "Your prescription was not accepted" : "You need a prescription"}</p><p className="t-caption text-muted">for {uncovered.length && app.rx ? uncovered.map((l) => l.product.name).join(", ") : plural(rxLines.length, "medicine") + " in your cart"}{app.rx?.status === "rejected" && app.rx.note ? ` · ${app.rx.note}` : ""}</p></div>
          </div>
          {app.rx && uncovered.length > 0 && app.rx.status !== "rejected" && <p className="t-caption rounded-xl bg-gold-50 px-3 py-2 text-gold-ink">Your prescription #{app.rx.id} does not cover {uncovered.length === 1 ? "this medicine" : "these medicines"}. You can still order; {uncovered.length === 1 ? "it is" : "they are"} held until a valid prescription is checked.</p>}
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="How to verify your prescription">
            <button type="button" role="radio" aria-checked={rxChoice === "doctor"} onClick={() => setRxChoice("doctor")} className={`press relative flex flex-col items-start gap-2 rounded-2xl p-3 pt-3.5 text-left ${rxChoice === "doctor" ? "border-[1.5px] border-green bg-mint-50" : "border border-line"}`}>
              <span className="flex size-14 items-center justify-center rounded-2xl bg-forest text-gold"><Icon name="steth" size={24} /></span>
              <span className="t-body text-ink-2">Need a consultation?<br /><b className="text-ink">Talk to a registered doctor</b></span>
              <span className="t-caption text-muted">A doctor calls you after you order</span>
              <span className={`absolute right-2.5 top-2.5 flex size-6 items-center justify-center rounded-full ${rxChoice === "doctor" ? "bg-green text-white" : "border-[1.5px] border-line-2"}`}>{rxChoice === "doctor" && <Icon name="check" size={14} />}</span>
            </button>
            <button type="button" role="radio" aria-checked={rxChoice === "upload"} onClick={() => setRxChoice("upload")} className={`press relative flex flex-col items-start gap-2 rounded-2xl p-3 pt-3.5 text-left ${rxChoice === "upload" ? "border-[1.5px] border-green bg-mint-50" : "border border-line"}`}>
              <span className="flex size-14 items-center justify-center rounded-2xl bg-mint-100 text-green-700"><Icon name="rx-up" size={24} /></span>
              <span className="t-body text-ink-2">Upload your own<br /><b className="text-ink">prescription</b></span>
              <span className="t-caption text-muted">A clear photo or PDF, signed by your doctor</span>
              <span className={`absolute right-2.5 top-2.5 flex size-6 items-center justify-center rounded-full ${rxChoice === "upload" ? "bg-green text-white" : "border-[1.5px] border-line-2"}`}>{rxChoice === "upload" && <Icon name="check" size={14} />}</span>
            </button>
          </div>
          {rxChoice === "doctor" && (
            <div className="flex flex-col gap-1.5 border-t border-dashed border-line-2 pt-3">
              <p className="text-ink-2">You’ll get a call at <b className="text-ink">+91 {app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}</b></p>
              <p className="t-caption text-muted">The doctor decides independently whether a prescription is right for you. Until a prescription is verified, the pharmacy holds your prescription medicines and nothing is charged for them.</p>
            </div>
          )}
          {rxChoice === "upload" && (
            <div className="flex flex-col gap-2 border-t border-dashed border-line-2 pt-3">
              <p className="t-caption text-muted">Take a clear photo or pick a PDF. Your other choices here are kept while you upload.</p>
              <Btn variant="secondary" block href="/upload-rx">Upload now</Btn>
            </div>
          )}
        </section>
      ))}

      {cart.chosen && cart.count > 0 && (
      <Card title={<Step n={++n}>Delivery <span className="text-green">speed</span></Step>}>
        <div className="flex gap-2" role="radiogroup" aria-label="Delivery speed">
          {(Object.keys(SPEEDS) as Speed[]).map((k) => {
            const on = app.speed === k;
            const off = k === "express" && (cart.far || twoPartners);
            return (
              <button key={k} type="button" role="radio" aria-checked={on} disabled={off} onClick={() => app.set({ speed: k })} className={`press flex min-w-0 flex-1 flex-col items-start gap-1 rounded-xl p-3 text-left ${off ? "border border-line opacity-50" : on ? "bg-forest text-white" : "border border-line"}`}>
                <Icon name={SPEED_ICON[k]} size={20} fill={k === "express"} className={on ? "text-gold" : "text-green-700"} />
                <span className="t-title">{SPEEDS[k].label}</span>
                <span className={`t-caption ${on ? "text-mint-200" : "text-muted"}`}>{off ? (cart.far ? "Not for far pharmacies" : "Not with two parcels") : k === "scheduled" ? "Pick a slot" : shut ? "After it opens" : speedEta(k, cart.eta)}</span>
                <span className={`t-btn-s ${on ? "text-gold" : fee(k) ? "" : "text-green"}`}>{off ? "—" : fee(k) ? `${inr(fee(k))}` : "₹0"}</span>
              </button>
            );
          })}
        </div>
        <p className="t-caption text-muted">{SPEED_SUB[app.speed]}{app.speed === "express" ? ` Includes ${inr(EXPRESS_FEE)} for the dedicated rider.` : ""} Times are estimates.</p>
        {isSched && (
          <div className="flex flex-col gap-2 border-t border-dashed border-line-2 pt-3">
            <p className="t-title">Choose a delivery window</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Delivery window">
              {slotList.map((s) => <button key={s} type="button" role="radio" aria-checked={slot === s} onClick={() => setSlot(s)} className={`t-caption min-h-11 rounded-xl px-3 ${slot === s ? "bg-forest text-white" : "border border-line-2 text-ink-2"}`}>{s}</button>)}
            </div>
            {!slot && <p className="t-caption text-gold-ink">Pick a window to place your order.</p>}
          </div>
        )}
      </Card>
      )}

      <Card title={<>If an item is <span className="text-green">unavailable</span></>}>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="If an item is unavailable">
          {SUBS.map(([k, ic, t, , , short]) => (
            <button key={k} type="button" role="radio" aria-checked={sub === k} aria-label={t} onClick={() => setSub(k)} className={`press flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center ${sub === k ? "bg-forest text-white" : "border border-line text-ink-2"}`}>
              <Icon name={ic} size={18} className={sub === k ? "text-gold" : "text-green-700"} />
              <span className="t-btn-s">{short}</span>
            </button>
          ))}
        </div>
        <p className="t-caption text-muted"><b className="text-ink">{SUBS.find((x) => x[0] === sub)![2]}.</b> {SUBS.find((x) => x[0] === sub)![3]}. A prescription medicine is never swapped for a different one.</p>
      </Card>

      <Card title={<>Offers and <span className="text-green">coupons</span></>} right={<Link href="/offers" className={`t-btn-s gap-0.5 text-green ${HIT}`}>View all<Icon name="chev-r" size={16} /></Link>}>
        {app.coupon ? (
          <div className="flex flex-col gap-2 rounded-xl border border-dashed border-green bg-mint-50 p-3">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-green text-white"><Icon name="check" size={18} /></span>
              <div className="min-w-0 flex-1"><p className="t-title">{app.coupon} applied</p><p className="t-caption text-green-700">{cart.discount ? `You save ${inr(cart.discount)}` : freeDel ? (cart.deliveryWas ? `Delivery fee of ${inr(cart.deliveryWas)} removed` : cart.chosen ? "Delivery is already ₹0 on this order" : "Delivery fee removed once you choose a pharmacy") : (cart.couponNote ?? couponInfo?.why ?? "")}</p></div>
              <button type="button" className="t-btn-s flex min-h-11 items-center text-red" onClick={() => app.set({ coupon: null })}>Remove</button>
            </div>
            {COUPON_TERMS[app.coupon] && <ul className="t-caption flex list-disc flex-col gap-0.5 pl-12 text-ink-2">{COUPON_TERMS[app.coupon].map((t) => <li key={t}>{t}</li>)}</ul>}
          </div>
        ) : (
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4">
            {coupons.checks.map((c) => (
              <button key={c.code} type="button" aria-disabled={!c.ok} aria-label={`${COUPONS[c.code].desc}. ${c.ok ? "Apply" : "Not available"}: ${c.why}`} onClick={() => { if (!c.ok) return app.notify(c.why); app.set({ coupon: c.code }); app.notify(`${c.code} applied`, { label: "Undo", run: () => app.set({ coupon: null }) }); }} className={`press flex w-[236px] shrink-0 items-center gap-2.5 rounded-xl border border-dashed py-2 pl-2.5 pr-3 text-left ${c.ok ? "border-gold bg-gold-50" : "border-line-2 bg-surface-2"}`}>
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${c.ok ? "bg-gold text-forest" : "bg-surface-3 text-muted"}`}><Icon name="percent" size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="t-btn-s flex items-center gap-1.5">{c.code}{coupons.best?.code === c.code && <span className="t-micro rounded-md bg-forest px-1.5 text-gold">Best</span>}</span>
                  <span className={`t-caption block ${c.ok ? "text-gold-ink" : "text-muted"}`}>{c.ok && c.save ? `Save ${inr(c.save)} · tap to apply` : c.why}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        <p className="t-caption text-muted">One coupon per order. Pharmacy offers apply automatically.{hasRx ? " Coupons never apply to prescription medicines." : ""}</p>
      </Card>

      <Card title={<Step n={++n}>Check your <span className="text-green">bill</span></Step>}>
        <BillRow icon="bag" k={`Medicines (${plural(cart.count, "item")})`} v={inr(cart.subtotal)} />
        {cart.offers.shopTotal > 0 && <BillRow icon="store" k="Pharmacy offers" v={`− ${inr(cart.offers.shopTotal)}`} tone="text-green" />}
        {(cart.offers.medmateTotal > 0 || cart.discount > 0) && (
          <div className="flex flex-col gap-0.5">
            <BillRow icon="percent" k="MedMate offers" v={`− ${inr(cart.offers.medmateTotal + cart.discount)}`} tone="text-gold-ink" />
            {cart.offers.medmate.map((o) => <div key={o.label} className="t-caption flex pl-6 text-muted"><span className="flex-1">{o.label}</span><span>−{inr(o.amount)}</span></div>)}
            {cart.discount > 0 && <div className="t-caption flex pl-6 text-muted"><span className="flex-1">Coupon {app.coupon}{hasRx ? ", on health products only" : ""}</span><span>−{inr(cart.discount)}</span></div>}
          </div>
        )}
        {cart.chosen ? (
          <BillRow icon="scooter" k={twoPartners ? "Delivery · 2 partners" : `Delivery · ${SPEEDS[app.speed].label}${pickups ? ` · ${cart.stops.length} pickups` : ""}`} sub={freeDel && cart.deliveryWas ? "Removed by FREEDEL" : isSched ? "No delivery fee on scheduled slots" : undefined} v={cart.delivery ? inr(cart.delivery) : "No delivery fee"} was={cart.delivery ? undefined : cart.deliveryWas ? inr(cart.deliveryWas) : undefined} tone={cart.delivery ? undefined : "text-green"} />
        ) : <BillRow icon="scooter" k="Delivery" v="Depends on pharmacy" tone="text-muted" />}
        {parts.length > 1 && cart.delivery > 0 && (
          <div className="t-caption -mt-1 flex flex-col gap-0.5 pl-6 text-muted">{parts.map(([k, v]) => <span key={k} className="flex gap-2"><span className="flex-1">{k}</span><span>{inr(v)}</span></span>)}</div>
        )}
        <BillRow icon="box" k="Handling charge" v={inr(cart.handling)} />
        {cart.couponNote && !cart.discount && <p className="t-caption flex items-center justify-between gap-2 rounded-xl bg-gold-50 px-3 py-2 text-gold-ink"><span>{cart.couponNote}</span><button type="button" className="t-btn-s flex min-h-11 shrink-0 items-center text-red" onClick={() => app.set({ coupon: null })}>Remove</button></p>}
        {app.wallet > 0 && (
          <button type="button" role="switch" aria-checked={app.useWallet} onClick={() => app.set({ useWallet: !app.useWallet })} className={`flex items-center gap-3 rounded-xl p-3 text-left ${app.useWallet ? "border-[1.5px] border-green bg-mint-50" : "border border-line"}`}>
            <IconTile name="wallet" tone={app.useWallet ? "white" : "mint"} />
            <span className="flex-1"><span className="t-title block">Use MedMate Money</span><span className="t-caption text-muted">{inr(app.wallet)} available{app.useWallet && cart.walletUsed ? ` · ${inr(cart.walletUsed)} applied` : ""}. Goes back to your wallet if you cancel.</span></span>
            <Radio on={app.useWallet} />
          </button>
        )}
        {cart.walletUsed > 0 && <BillRow icon="wallet" k="MedMate Money" v={`− ${inr(cart.walletUsed)}`} tone="text-green" />}
        <div className="border-t border-dashed border-line-2" />
        <div className="flex items-center"><span className="t-total flex-1">{cart.chosen ? "To pay" : "Estimated total"}</span><span className="t-amount text-forest">{inr(cart.toPay)}</span></div>
        {saved > 0 && <p className="t-caption flex items-start gap-2 rounded-xl bg-mint-100 px-3 py-2 text-green-700"><Icon name="tag" size={16} className="shrink-0" /><span className="min-w-0">You save {inr(saved)} on health products{cart.offerTotal + cart.discount > 0 ? `, including ${inr(cart.offerTotal + cart.discount)} from offers` : ""}</span></p>}
        {cart.chosen && cart.count > 0 && (
          <Explain label={`Item-wise bill${cart.stops.length > 1 ? " by pharmacy" : ""} and licence`}>
        {cart.stops.map((ph) => (
          <div key={ph.id} className="flex flex-col gap-1.5">
            <p className="t-btn-s text-green-700">{cart.parcels ? `Parcel ${cart.parcels.find((g) => g.stops.includes(ph.id))?.n} · ` : ""}From {ph.name}</p>
            {cart.lines.filter((l) => l.ph?.id === ph.id).map((l) => (
              <div key={l.product.id} className="flex items-start gap-2 text-ink-2">
                <span className="min-w-0 flex-1">{l.product.name}{l.qty > 1 ? ` × ${l.qty}` : ""}{l.product.rx ? <span className="t-micro ml-1 rounded-md bg-red-bg px-1 text-red">Rx</span> : <span className="t-caption block text-muted">MRP {inr(l.product.mrp * l.qty)}</span>}</span>
                <span className="shrink-0 text-ink">{inr(l.price * l.qty)}</span>
              </div>
            ))}
            {cart.offers.shops.filter((s) => s.ph.id === ph.id).map((s) => (
              <div key={s.ph.id} className="flex flex-col gap-0.5">
                <div className="t-btn-s flex text-green-700"><span className="flex-1">{ph.name.split(" ")[0]} offers</span><span>−{inr(s.total)}</span></div>
                {s.lines.map((o) => <div key={o.label} className="t-caption flex pl-3 text-muted"><span className="flex-1">{o.label}</span><span>−{inr(o.amount)}</span></div>)}
              </div>
            ))}
            <p className="t-caption text-muted">Drug licence {ph.licence} · Pharmacist {ph.pharmacist.name} ({ph.pharmacist.reg})</p>
          </div>
        ))}
          </Explain>
        )}
        {cart.offerTotal + cart.discount > 0 && <Explain label="See how your offers were worked out"><OfferWorking /></Explain>}
        {cart.offerTotal > 0 && <p className="t-caption text-muted">Offers shown are samples until pharmacies set their own.</p>}
        <Explain label="What do these charges mean?">
          <p><b className="text-ink">Item total.</b> The pharmacy’s own price for each item. {hasRx ? "Prescription medicines are sold at the pharmacy’s price and are never discounted by an offer." : "Where it is below MRP, the difference counts as your saving."}</p>
          <p><b className="text-ink">Delivery.</b> Set by the pharmacy, and waived by some pharmacies above an order value. Each extra pickup adds {inr(SECOND_PICKUP_FEE)}, a pharmacy over {NEAR_KM} km adds {inr(FAR_FEE)}, and Express adds {inr(EXPRESS_FEE)} for a dedicated rider. Scheduled slots have no delivery fee.</p>
          <p><b className="text-ink">Handling charge.</b> A fixed {inr(HANDLING)} on every order for handling and packing it. It applies even when there is no delivery fee.</p>
          <p><b className="text-ink">MedMate Money.</b> Rewards in your wallet. You earn {inr(ORDER_REWARD)} on every order you place; it is taken back if the order is cancelled.</p>
        </Explain>
      </Card>

      <Card title={<Step n={++n}>Payment <span className="text-green">method</span></Step>}>
        {/* Cash on Delivery is live. UPI and card run a SAMPLE flow (no payment partner yet, nothing is charged). */}
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Payment method">
          {PAY.map(([k, ic, t]) => {
            const on = method === k;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} aria-label={k === "cod" ? "Cash on Delivery" : `${t}, sample payment`} onClick={() => app.set({ pay: k })} className={`press relative flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 ${on ? "bg-forest text-white" : "border border-line text-ink-2"}`}>
                <Icon name={ic} size={18} className={on ? "text-gold" : "text-green-700"} />
                <span className="t-btn-s">{k === "cod" ? "Cash on delivery" : t}</span>
                {k !== "cod" && <span className="t-micro absolute -top-2 right-1.5 rounded-md bg-gold-50 px-1.5 text-gold-ink">Sample</span>}
              </button>
            );
          })}
        </div>
        {cart.parcels && method === "cod" && (
          <div className="flex flex-col gap-1 rounded-xl border border-mint-200 p-3">
            <p className="t-title">Pay each partner when their parcel arrives</p>
            {cart.parcels.map((g) => <div key={g.n} className="flex gap-2 text-ink-2"><span className="flex-1">Parcel {g.n} · {g.stops.map((x) => pharmacy(x).name.split(" ")[0]).join(" + ")}</span><span className="text-ink">{inr(g.amount)}</span></div>)}
            <p className="t-caption text-muted">If a parcel is cancelled, you don’t pay for that parcel.</p>
          </div>
        )}
        {method !== "cod" && <p className="t-caption flex items-start gap-2 rounded-xl bg-gold-50 px-3 py-2 text-gold-ink"><Icon name="info" size={16} className="shrink-0" /><span className="min-w-0"><b>Sample payment.</b> You’ll see a test {method === "upi" ? "UPI" : "card"} screen and no money is charged. {cart.parcels ? "One payment covers both parcels. " : ""}If an item can’t be supplied, its amount is refunded.</span></p>}
        {method === "cod" && cart.chosen && cart.count > 0 && !cart.parcels && <p className="t-caption flex items-start gap-2 rounded-xl bg-mint-50 px-3 py-2 text-ink-2"><Icon name="cash" size={16} className="text-green-700 shrink-0" /><span className="min-w-0"><span>Keep <b className="text-ink">{inr(cart.toPay)}</b> ready for the rider. Nothing is charged before it reaches you.</span></span></p>}
      </Card>

      <Card>
        <p className="t-caption flex items-start gap-2 text-ink-2"><Icon name="shield" size={16} className="mt-px shrink-0 text-green-700" /><span>{cart.needsRx ? "Prescription medicines go out only after a pharmacist verifies your prescription. " : ""}The pharmacy confirms your items next, and you see any change before it applies. Cancel free until packing starts.</span></p>
        <Explain label="Cancellation, refunds and payments">
          {[
            "Cancel free of charge until the pharmacy starts packing, from the order tracking screen.",
            "Cash on Delivery: you pay nothing until your order arrives.",
            "MedMate Money used on a cancelled order goes straight back to your wallet.",
            "Items the pharmacy cannot supply are left out and not charged.",
            "Prescription medicines are dispensed only after a pharmacist checks a valid prescription.",
            "Online payments, when they launch, will be processed by an RBI-authorised partner. MedMate never stores your card number, CVV or UPI PIN.",
          ].map((t) => <p key={t}>{t}</p>)}
          <p><Link href="/legal/payments" className={`font-bold text-green underline ${HIT}`}>Payments and refunds</Link> · <Link href="/legal/terms" className={`font-bold text-green underline ${HIT}`}>Terms</Link></p>
        </Explain>
      </Card>

      {paying && method !== "cod" && <PaySheet method={method} amount={cart.toPay} onPaid={(ref) => place(ref)} onCash={() => { setPaying(false); app.set({ pay: "cod" }); app.notify("Switched to cash on delivery"); }} onClose={() => setPaying(false)} />}
      {compare && <CompareSheet options={options} activeId={activeId} onChoose={(p) => { choosePlan(p); setCompare(false); app.notify(`${p.stops.length > 1 ? `${p.stops.length} pharmacies` : p.ph.name} will fulfil your order`); }} onClose={() => setCompare(false)} />}
      <div className="h-44" />
      <div className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 rounded-t-3xl border-t border-line bg-surface shadow-sh3">
        <Link href={CHANGE_ADDRESS} className="t-caption flex min-h-11 items-center gap-2 border-b border-line px-4 py-2 text-ink-2">
          <Icon name="pin" size={14} className="shrink-0 text-green-700" />
          <span className="min-w-0 flex-1 truncate">Delivering to <b className="text-ink">{addr.label}</b> · {cart.chosen ? eta : "choose a pharmacy"}{chip ? ` · ${chip}` : ""}</span>
          <Icon name="chev-r" size={14} className="shrink-0 text-faint" />
        </Link>
        <div className="flex items-center gap-4 px-4 pb-6 pt-3">
          <div className="shrink-0">
            <p className="t-micro text-muted">{cart.chosen ? `TO PAY · ${method === "cod" ? "CASH" : method === "upi" ? "UPI (SAMPLE)" : "CARD (SAMPLE)"}` : "ESTIMATE"}</p>
            <p className="t-amount">{inr(cart.toPay)}</p>
            {saved > 0 && <p className="t-micro text-green-700">Saving {inr(saved)}</p>}
          </div>
          <Btn size={52} block disabled={!ready} chevron={ready} onClick={pay}>{cta}</Btn>
        </div>
        {ready && cart.needsRx && !(app.rx?.status === "verified" && uncovered.length === 0) && <p className="t-caption -mt-4 px-4 pb-4 text-center text-muted">{app.rx?.status === "pending" && uncovered.length === 0 ? "Prescription medicines are packed once your prescription is verified" : "A doctor calls after you order, or upload a prescription later"}</p>}
      </div>
    </main>
  );
}

export default function Cart() {
  return <Guard><CartScreen /></Guard>;
}