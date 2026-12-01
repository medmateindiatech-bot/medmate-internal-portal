"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { COMMON_TERMS, COUPON_TERMS, useCouponChecks } from "@/app/cart/coupons";
import { Btn, Guard, Icon } from "@/components/ui";
import { COUPONS, HANDLING, PHARMACIES, etaLabel, inr, plural } from "@/lib/data";
import { ORDER_REWARD, useApp, useCart } from "@/lib/store";

/** Referral codes look like MM + 5 letters or digits (see the refer page). They are not coupons. */
const REFERRAL = /^MM[0-9A-Z]{5}$/;

function OffersScreen() {
  const app = useApp();
  const cart = useCart();
  const router = useRouter();
  const { checks, best, hasItems } = useCouponChecks();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  // Guests can read every offer; signing in is asked for only when they use one.
  const guest = !app.authed;
  const toLogin = () => { app.notify("Log in to apply a coupon"); router.push("/login"); };
  const apply = (c: string) => {
    if (guest) return toLogin();
    app.set({ coupon: c });
    app.notify(`${c} applied`, { label: "Undo", run: () => app.set({ coupon: null }) });
    if (cart.basketCount > 0) router.push("/cart");
  };
  const submit = () => {
    const c = code.trim().toUpperCase().replace(/\s+/g, "");
    if (!c) return;
    if (guest) return toLogin();
    if (REFERRAL.test(c)) return setErr("That’s a referral code, not a coupon. Referral rewards are added to MedMate Money by our team.");
    if (!COUPONS[c]) return setErr("That code isn’t valid. Check the spelling and try again.");
    if (app.coupon === c) return setErr(`${c} is already applied to your cart.`);
    const chk = checks.find((x) => x.code === c);
    if (chk && !chk.ok) return setErr(`${c} can’t be used right now. ${chk.why}`);
    setErr(""); setCode(""); apply(c);
  };
  const delivery = PHARMACIES.filter((p) => p.open);
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-20 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">Offers and coupons</h1>
        </div>
        <p className="t-hero mt-5">Save on <span className="text-gold">health products</span></p>
        <p className="t-body-s mt-1 text-mint-200">{plural(Object.keys(COUPONS).length, "coupon")} · one coupon per order · never on prescription medicines</p>
      </section>

      <section className="-mt-16 px-4">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-gold to-gold-200 p-4 text-forest shadow-sh2">
          <Icon name="wallet" size={120} className="absolute -right-6 -top-4 opacity-10" />
          <p className="t-eyebrow">MedMate Money</p>
          {!guest && <p className="t-display">{inr(app.wallet)}</p>}
          <p className="t-caption">{guest ? "Rewards for MedMate customers" : "Rewards balance"} · earn {inr(ORDER_REWARD)} on every order you place</p>
          <p className="t-caption mt-1 max-w-[260px]">Use it at checkout for part or all of an order. It goes back to your wallet if you cancel.</p>
          <div className="mt-3 flex gap-2">
            {guest ? <Link href="/login" className="press t-btn-s flex h-11 items-center gap-1.5 rounded-xl bg-forest px-3.5 text-white"><Icon name="user" size={16} className="text-gold" />Log in to see your balance</Link> : <>
            <Link href="/refer" className="press t-btn-s flex h-11 items-center gap-1.5 rounded-xl bg-forest px-3.5 text-white"><Icon name="gift" size={16} className="text-gold" />Refer a friend</Link>
            <Link href="/orders" className="press t-btn-s flex h-11 items-center rounded-xl border border-forest/30 px-3.5">Order history</Link>
            </>}
          </div>
        </div>
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">Have a <span className="text-green">coupon code?</span></h2>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Coupon code</span>
            <input value={code} onChange={(e) => { setCode(e.target.value); setErr(""); }} placeholder="Enter code" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={20} aria-invalid={!!err} aria-describedby={err ? "code-err" : undefined} className={`t-body h-12 w-full rounded-xl border px-3.5 uppercase outline-none placeholder:normal-case placeholder:text-muted focus:ring-[3px] ${err ? "border-red focus:ring-red-bg" : "border-line-2 focus:border-green focus:ring-mint-200"}`} />
          </label>
          <Btn disabled={!code.trim()} onClick={submit}>{guest ? "Log in to apply" : "Apply"}</Btn>
        </form>
        {err && <p id="code-err" role="alert" className="t-caption text-red">{err}</p>}
        <p className="t-caption text-muted">{hasItems ? `Checked against your cart: ${plural(cart.basketCount, "item")}${cart.chosen ? ` from ${cart.ph.name}` : ""}.` : "Your cart is empty. A coupon you apply now is used when you check out."}</p>
      </section>

      <section className="flex flex-col gap-3 px-4">
        <p className="t-eyebrow px-1 text-green-700">Coupons for you</p>
        {checks.map((chk) => {
          const c = COUPONS[chk.code];
          const on = app.coupon === c.code;
          const shut = !chk.ok && !on;
          return (
            <div key={c.code} className={`relative flex overflow-hidden rounded-2xl bg-surface shadow-sh1 ${on ? "border-[1.5px] border-green" : "border border-mint-200"}`}>
              <div className={`flex w-24 shrink-0 flex-col items-center justify-center gap-0.5 border-r border-dashed py-5 ${on ? "border-green bg-forest text-gold" : shut ? "border-line-2 bg-surface-2 text-muted" : "border-gold bg-gold-50 text-gold-ink"}`}>
                <span className="t-hero">{c.big}</span><span className="t-micro">{c.code === "FREEDEL" ? "DELIVERY" : "OFF"}</span>
              </div>
              <span className="absolute -top-2 left-[88px] size-4 rounded-full bg-mint-50" /><span className="absolute -bottom-2 left-[88px] size-4 rounded-full bg-mint-50" />
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 p-3.5">
                <span className="flex items-center gap-1.5">
                  <span className="t-btn-s flex h-7 items-center rounded-lg border border-dashed border-line-2 bg-surface-2 px-2.5">{c.code}</span>
                  {best?.code === c.code && !on && <span className="t-micro rounded-md bg-forest px-1.5 py-0.5 text-gold">Best for your cart</span>}
                </span>
                <p className="t-title">{c.desc}</p>
                <p className={`t-caption flex items-start gap-1 ${shut ? "text-red" : chk.save ? "text-green-700" : "text-muted"}`}>
                  <Icon name={shut ? "info" : chk.save ? "tag" : "info"} size={14} className="mt-px shrink-0" />
                  <span>{chk.save && !shut ? `Saves ${inr(chk.save)} on your cart. ${chk.why}` : chk.why}</span>
                </p>
                <button type="button" aria-expanded={open === c.code} onClick={() => setOpen(open === c.code ? null : c.code)} className="t-btn-s -my-1.5 flex min-h-11 items-center gap-1 text-green">Terms<Icon name="chev-d" size={16} className={`transition-transform duration-200 ${open === c.code ? "rotate-180" : ""}`} /></button>
                {open === c.code && <ul className="t-caption -mt-1 flex list-disc flex-col gap-0.5 pl-4 text-ink-2">{[...(COUPON_TERMS[c.code] ?? []), ...COMMON_TERMS].map((t) => <li key={t}>{t}</li>)}</ul>}
                {on ? (
                  <span className="flex w-full items-center gap-2"><span className="t-btn-s flex flex-1 items-center gap-1 text-green-700"><Icon name="check" size={14} />Applied to your cart</span><button type="button" className="t-btn-s flex min-h-11 items-center text-red" onClick={() => app.set({ coupon: null })}>Remove</button></span>
                ) : <Btn size={36} variant="forest" chevron={!shut} disabled={shut} onClick={() => apply(c.code)} className="min-h-11">{shut ? "Not available" : guest ? "Log in to apply" : app.coupon ? "Use this instead" : "Apply"}</Btn>}
              </div>
            </div>
          );
        })}
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">How coupons <span className="text-green">work</span></h2>
        <ul className="t-caption flex flex-col gap-1.5 text-ink-2">
          {[...COMMON_TERMS, "Coupons and offers never apply to prescription medicines.", `A ${inr(HANDLING)} handling charge applies to every order.`].map((t) => <li key={t} className="flex items-start gap-2"><Icon name="check" size={14} className="mt-px shrink-0 text-green-700" /><span>{t}</span></li>)}
        </ul>
      </section>

      <section className="flex flex-col gap-3 pl-4">
        <p className="t-eyebrow px-1 text-green-700">Delivery charges near you</p>
        <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">
          {delivery.map((ph) => (
            <Link key={ph.id} href={`/pharmacy/${ph.id}`} className="press flex w-[230px] shrink-0 flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-3.5">
              <span className="flex items-center gap-2.5"><span className="t-title flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold">{ph.initials}</span><span className="min-w-0"><span className="t-title block truncate">{ph.name}</span><span className="t-caption text-muted">{etaLabel(ph.eta)} · {ph.km} km</span></span></span>
              <span className="t-btn-s flex items-center gap-1.5 rounded-lg bg-mint-50 px-2.5 py-1.5 text-green-700"><Icon name="scooter" size={14} />{ph.fee === 0 ? "No delivery fee" : ph.freeAbove != null ? `No delivery fee above ${inr(ph.freeAbove)}` : `${inr(ph.fee)} delivery`}</span>
              <span className="t-caption text-muted">{ph.fee && ph.freeAbove != null ? `${inr(ph.fee)} below that · ` : ""}{inr(HANDLING)} handling applies</span>
            </Link>
          ))}
        </div>
      </section>

      <Link href={guest ? "/login" : "/refer"} className="press mx-4 flex items-center gap-3 rounded-2xl bg-forest p-4 text-white">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name="gift" size={20} /></span>
        <span className="flex-1"><span className="t-title block">Invite a friend</span><span className="t-caption text-mint-200">They save ₹100 on health products, you earn ₹100 MedMate Money.</span></span>
        <Icon name="chev-r" size={20} className="text-gold" />
      </Link>
      <p className="t-caption px-5 text-center text-muted">One coupon per order · <Link href="/legal/terms" className="-my-3 inline-flex min-h-11 items-center font-bold text-green underline">Terms</Link></p>
    </main>
  );
}

export default function Offers() {
  return <Guard guest><OffersScreen /></Guard>;
}
