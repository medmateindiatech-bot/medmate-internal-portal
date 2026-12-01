"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CareBlock, CareCorners, CareGrid, OfferTickets, SeasonBlock } from "@/components/care";
import { MainFooter } from "@/components/footer";
import { CARE } from "@/lib/care";
import { Btn, clearNext, Guard, Icon, IconTile, PharmacyCard, ProductArt, ProductCard, SectionHeader, Wordmark } from "@/components/ui";
import { CATEGORIES, HOME_PICKS, PHARMACIES, PRODUCTS, etaLabel, inr, plural, product } from "@/lib/data";
import { LOW_DAYS, daysLeft, dueNow, initials } from "@/lib/family";
import { maxQty, useAddress, useApp } from "@/lib/store";
import { useUnread } from "@/lib/notices";

// Promotional rails carry over-the-counter items only: prescription-only medicines are never advertised or discounted on the surface.
const pick = (...ids: string[]) => ids.map((id) => product(id)!).filter((p) => p && !p.rx);


const JOBS = [
  { icon: "rx-up", label: ["Upload", "prescription"], href: "/upload-rx" },
  { icon: "pill", label: ["Medicine dosage", "reminder"], href: "/schedule", badge: "2 due", tone: "bg-forest text-white" },
  { icon: "percent", label: ["Offers &", "coupons"], href: "/offers" },
];

function HomeScreen() {
  const app = useApp();
  const addr = useAddress();
  const fastest = PHARMACIES[0];
  const [allCats, setAllCats] = useState(false);
  const unread = useUnread();
  // No permission pop-ups on Home. Location is asked when the customer taps Detect on the address screen;
  // notifications are offered once the first order is placed.
  const guest = !app.authed;
  const router = useRouter();
  // Past orders drive the quickest path to a repeat purchase: the items, and the whole last order in one tap.
  const delivered = app.orders.filter((o) => o.status !== "cancelled");
  // Like the cart's reorder, prescription medicines are left out: they need a valid prescription and are never promoted here.
  const again = [...new Set(delivered.flatMap((o) => o.lines.map((l) => l.id)))].map((id) => product(id)).filter((p): p is NonNullable<typeof p> => !!p && !p.rx).slice(0, 8);
  const last = delivered[0];
  const lastOtc = last ? last.lines.filter((l) => { const p = product(l.id); return !!p && !p.rx; }) : [];
  const lastRx = last ? last.lines.length - lastOtc.length : 0;
  // Adds the last order's items to whatever is already in the basket instead of replacing it.
  const reorderLast = () => {
    if (!lastOtc.length) return;
    let added = 0;
    let capped = false;
    for (const l of lastOtc) {
      const room = Math.max(0, maxQty(l.id) - (app.cart[l.id] ?? 0));
      const n = Math.min(l.qty, room);
      if (n < l.qty) capped = true;
      for (let i = 0; i < n; i++) if (app.add(l.id) === "ok") added++;
    }
    if (!added) { app.notify("These items are already in your basket at the most you can order", undefined, "warn"); return; }
    const extra = [lastRx ? "prescription medicines left out" : "", capped ? "some at the most you can order" : ""].filter(Boolean).join(" · ");
    app.notify(`${plural(added, "item")} from your last order added${extra ? ` · ${extra}` : ""}`);
    router.push("/cart");
  };
  const due = dueNow(app.meds, app.medLog);
  const jobs = JOBS.map((j) => (j.icon === "pill" ? { ...j, badge: due ? `${due} due` : undefined } : j));
  const low = app.meds.map((m) => ({ m, d: daysLeft(m) })).filter((x) => x.d !== null && x.d <= LOW_DAYS).sort((a, b) => (a.d ?? 0) - (b.d ?? 0))[0];
  return (
    <main className="flex flex-1 flex-col gap-7">
      <section className="brand-zone flex flex-col gap-4 rounded-b-3xl px-4 pb-6 pt-4 text-white">
        <h1 className="sr-only">MedMate: medicines from your neighbourhood pharmacy, delivered</h1>
        <div className="flex items-center gap-2">
          <Wordmark dark />
          <span className="flex-1" />
          {guest ? (
            <Link href="/login" onClick={() => clearNext()} className="t-btn-s flex h-9 items-center gap-1.5 rounded-full bg-gold px-3.5 text-forest"><Icon name="user" size={16} />Log in</Link>
          ) : (
            <>
              <Link href="/offers" className="t-btn-s flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-white"><Icon name="wallet" size={16} className="text-gold" />{inr(app.wallet)}</Link>
              <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="relative flex size-10 items-center justify-center rounded-full bg-white/10 text-white"><Icon name="bell" size={18} />{unread > 0 && <span className="absolute right-2 top-1.5 size-2 rounded-full bg-red" />}</Link>
              <Link href="/account" aria-label="Account" className="t-btn flex size-10 items-center justify-center rounded-full bg-gold text-forest">{app.profile.name.trim() ? initials(app.profile.name)[0] : <Icon name="user" size={18} />}</Link>
            </>
          )}
        </div>
        <div>
          <p className="t-h2 flex items-center gap-2"><span className="flex size-[22px] items-center justify-center rounded-full bg-gold text-forest"><Icon name="scooter" size={12} /></span>Delivery in {etaLabel(fastest.eta)}</p>
          {guest ? (
            <Link href="/login" onClick={() => clearNext()} className="t-caption mt-0.5 flex items-center gap-1 text-mint-200"><Icon name="pin" size={14} className="text-gold" /><span className="truncate"><b className="text-white">Bengaluru</b> · log in to set your delivery address</span><Icon name="chev-r" size={14} /></Link>
          ) : (
            <Link href="/location" aria-label={`Delivery address: ${addr.label}, ${addr.line}. Change`} className="t-caption mt-0.5 flex min-h-10 items-center gap-1 text-mint-200"><Icon name="pin" size={14} className="shrink-0 text-gold" /><span className="truncate"><b className="text-white">{addr.label}</b> · {addr.line}</span><Icon name="chev-d" size={14} className="shrink-0" /></Link>
          )}
        </div>
        <div className="flex h-12 items-center rounded-xl bg-surface pr-1.5 text-ink shadow-sh2">
          <Link href="/search" className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-3.5">
            <Icon name="search" />
            <span className="flex-1 text-muted">Search “Dolo 650”</span>
          </Link>
          <Link href="/upload-rx" className="flex h-11 shrink-0 items-center"><span className="t-btn-s flex h-9 items-center gap-1.5 rounded-lg bg-mint-100 px-2.5 text-green-700"><Icon name="rx-up" size={16} />Upload Rx</span></Link>
        </div>
        <div className="overflow-hidden rounded-2xl bg-surface text-ink shadow-sh2">
          {app.rx ? (
            <div className="flex items-center gap-2.5 bg-gold-50 p-3">
              <IconTile name="rx-doc" tone="white" />
              <div className="min-w-0 flex-1"><p className="t-eyebrow text-gold-ink">{app.rx.status === "verified" ? "Prescription verified" : app.rx.status === "rejected" ? "Prescription not accepted" : "Prescription under review"}</p><p className="t-title truncate">{app.rx.status === "verified" ? `${app.rx.doctor?.name || app.rx.by} · ${plural(app.rx.meds.length, "medicine")}` : app.rx.status === "rejected" ? "Upload a clearer copy" : app.rx.kind === "e" ? "A doctor will call you soon" : "A pharmacist is checking it"}</p></div>
              <Btn variant="forest" size={36} chevron href="/e-prescription">{app.rx.status === "verified" ? "Order" : "View"}</Btn>
            </div>
          ) : low ? (
            <div className="flex items-center gap-2.5 bg-gold-50 p-3">
              <IconTile name="refill" tone="white" />
              <div className="min-w-0 flex-1"><p className="t-eyebrow text-gold-ink">Refill running low</p><p className="t-title truncate">{low.m.name} · {low.d === 0 ? "less than a day" : `${low.d} ${low.d === 1 ? "day" : "days"}`} left</p></div>
              <Btn variant="forest" size={36} chevron href="/schedule">Refill</Btn>
            </div>
          ) : null}
          <div className="flex px-2 py-3.5">
            {jobs.map((j) => (
              <Link key={j.icon} href={j.href} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="relative flex size-11 items-center justify-center rounded-xl bg-mint-100 text-green-700">
                  <Icon name={j.icon} size={24} />
                  {j.badge && <span className={`t-tag absolute -top-2 left-6 whitespace-nowrap rounded-md px-[5px] ${j.tone}`}>{j.badge}</span>}
                </span>
                <span className="t-caption text-center">{j.label[0]}<br />{j.label[1]}</span>
              </Link>
            ))}
          </div>
        </div>
        {app.orders.length === 0 ? <div className="flex items-center">
          <div className="flex flex-1 flex-col gap-1">
            <p className="t-eyebrow text-mint">First order · flat</p>
            <p className="t-display text-gold">25% OFF</p>
            <p className="t-body-s text-mint-200">On health products in your first order</p>
            <div className="mt-2 flex items-center gap-2">
              <Btn variant="gold" size={36} chevron href="/category/fever">Order now</Btn>
              <button type="button" onClick={() => { app.set({ coupon: "MEDMATE25" }); app.notify("MEDMATE25 will apply at checkout"); }} className="t-btn-s h-9 rounded-lg border border-dashed border-mint px-3 text-white">MEDMATE25</button>
            </div>
          </div>
          <div className="-mr-2 flex shrink-0 items-end">
            <img src="/products/hero-ab73.png" alt="Doliprane 650" className="h-[78px] w-auto drop-shadow-lg" />
            <img src="/products/hero-ab78.png" alt="Acigon" className="-ml-3 h-[104px] w-auto drop-shadow-lg" />
          </div>
        </div> : <div className="flex items-center">
          <div className="flex flex-1 flex-col gap-1">
            <p className="t-eyebrow text-mint">Every order</p>
            <p className="t-display text-gold">Up to 20% OFF</p>
            <p className="t-body-s text-mint-200">Pharmacy prices below MRP, delivered in minutes</p>
            <div className="mt-2 flex items-center gap-2"><Btn variant="gold" size={36} chevron href="/offers">See offers</Btn></div>
          </div>
          <div className="-mr-2 flex shrink-0 items-end">
            <img src="/products/hero-ab73.png" alt="Doliprane 650" className="h-[78px] w-auto drop-shadow-lg" />
            <img src="/products/hero-ab78.png" alt="Acigon" className="-ml-3 h-[104px] w-auto drop-shadow-lg" />
          </div>
        </div>}
      </section>

      <section className="px-4">
        <div className="t-caption flex h-10 items-center justify-between rounded-xl border border-line bg-mint-50 px-3.5 text-ink-2">
          {["100% genuine", "Licensed stores", "Rx verified"].map((l) => <span key={l} className="flex items-center gap-1"><Icon name="shield" size={14} className="text-green-700" />{l}</span>)}
        </div>
      </section>

      <section className="flex flex-col gap-3.5 px-4">
        <SectionHeader a="Shop by" b="category" />
        <div className="grid grid-cols-4 gap-x-3 gap-y-3.5">
          {(allCats ? CATEGORIES : CATEGORIES.slice(0, 8)).map((c) => (
            <Link key={c.id} href={`/category/${c.id}`} className="press flex flex-col items-center gap-1.5">
              <span className={`art-bg flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl ${c.product.img ? "p-2" : ""}`}><ProductArt p={c.product} scale={0.7} className="size-full" /></span>
              <span className="t-caption text-center">{c.name}</span>
            </Link>
          ))}
        </div>
        <button type="button" onClick={() => setAllCats(!allCats)} className="t-btn-s mx-auto flex h-9 items-center gap-1 rounded-full border border-line-2 px-3.5">
          {allCats ? "Show fewer categories" : `See all ${CATEGORIES.length} categories`}<Icon name="chev-d" size={16} className={allCats ? "rotate-180" : ""} />
        </button>
      </section>

      {again.length > 0 && (
        <section className="flex flex-col gap-3 pl-4">
          <div className="flex items-center gap-2 pr-4">
            <SectionHeader a="Order" b="again" href="/orders" />
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{again.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          {lastOtc.length > 0 && <button type="button" onClick={reorderLast} className="press mr-4 flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3 text-left"><IconTile name="refill" /><span className="min-w-0 flex-1"><span className="t-title block">Reorder your last order</span><span className="t-caption block truncate text-muted">Adds {plural(lastOtc.reduce((a, l) => a + l.qty, 0), "item")} to your basket{lastRx ? " · prescription medicines not included" : ""}</span></span><Icon name="chev-r" size={18} className="text-faint" /></button>}
        </section>
      )}

      <OfferTickets />
      <CareGrid />

      <section className="flex flex-col gap-3 bg-gold-50 py-5 pl-4">
        <div className="flex items-center gap-2 pr-4">
          <span className="flex size-[26px] items-center justify-center rounded-full bg-forest text-gold"><Icon name="bolt" size={14} fill /></span>
          <h2 className="t-h1 flex-1">Today’s <span className="text-green">deals</span></h2>
        </div>
        <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{pick(...HOME_PICKS.deals).map((p) => <ProductCard key={p.id} p={p} />)}</div>
      </section>

      <SeasonBlock />

      <section className="flex flex-col gap-3 pl-4">
        <div className="pr-4"><SectionHeader a="Pharmacies" b="near you" href="/pharmacies" /></div>
        <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{PHARMACIES.filter((p) => p.open).slice(0, 4).map((ph) => <PharmacyCard key={ph.id} ph={ph} width={268} />)}</div>
      </section>

      {CARE.slice(0, 3).map((s) => <CareBlock key={s.id} s={s} />)}

      <section className="px-4">
        <div className="tint-mint flex items-center gap-3 rounded-2xl p-4">
          <div className="flex flex-1 flex-col items-start gap-1.5">
            <p className="t-eyebrow text-green-700">Lab tests at home</p>
            <p className="t-h2">Blood tests with<br /><span className="text-green-700">home sample pickup</span></p>
            <p className="t-caption text-ink-2">We are partnering with NABL-accredited labs. Bookings open here when it is ready.</p>
            <span className="t-micro rounded-md bg-forest px-2 py-1 text-gold">Coming soon</span>
          </div>
          <span className="flex size-[76px] items-center justify-center rounded-full bg-surface text-green"><Icon name="flask" size={36} /></span>
        </div>
      </section>

      <CareCorners stores={CARE.slice(3)} />

      <section className="flex flex-col gap-3 px-4">
        <SectionHeader a="Best offers" b="near you" href="/offers" />
        <div className="grid grid-cols-3 gap-2">{pick(...HOME_PICKS.offers).map((p) => <ProductCard key={p.id} p={p} fluid />)}</div>
      </section>

      <section className="flex flex-col gap-3 pl-4">
        <div className="pr-4"><SectionHeader a="Everyday" b="essentials" href="/category/vitamins" /></div>
        <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{pick(...HOME_PICKS.essentials).map((p) => <ProductCard key={p.id} p={p} />)}</div>
        <p className="t-caption flex gap-2 pr-4 text-ink-2"><Icon name="shield" size={16} className="text-green-700" />Have a prescription? <Link href="/upload-rx" className="whitespace-nowrap py-2.5 font-bold text-green underline">Upload it</Link> and a registered pharmacist checks it before anything is dispensed.</p>
      </section>

      <section className="flex flex-col gap-7 px-4">
        <div className="flex flex-col items-start gap-1.5 rounded-2xl bg-forest p-4">
          <p className="t-eyebrow text-gold">For pharmacies</p>
          <p className="t-h2 text-white">Own a pharmacy? Start selling online.</p>
          <p className="t-body-s text-mint-300">Reach customers in your locality. Zero setup cost.</p>
          <Btn variant="gold" size={36} chevron href="/partner" className="mt-2">Partner with us</Btn>
        </div>
      </section>

      <footer className="-mb-[168px] flex flex-col gap-5 bg-surface-2 px-4 pb-[180px] pt-9">
        <p className="text-[44px] font-extrabold leading-[46px] tracking-[-0.035em] text-line-2">Care,<br />delivered<br />in minutes.</p>
        <p className="t-title flex items-center gap-1.5 text-faint">Made with <Icon name="heart" size={16} fill className="text-red" /> in Bengaluru, India</p>
        <div className="border-t border-line-2" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          {[["Partner with us", "/partner"], ["Help and support", "/help"], ["Offers and coupons", "/offers"], ["Refer and earn", "/refer"], ["My orders", "/orders"]].map(([l, h]) => (
            <Link key={h} href={h} className="t-body flex min-h-11 items-center text-ink-2">{l}</Link>
          ))}
        </div>
        <div className="border-t border-line-2" />
        <div className="flex items-end justify-between gap-4">
          <div className="opacity-60 grayscale"><Wordmark size={24} /></div>
          <p className="t-caption text-right text-muted">© 2026 Medmate India Technology<br />Private Limited · <Link href="/legal/terms" className="inline-block py-2.5 underline">Terms</Link> · <Link href="/legal/privacy" className="inline-block py-2.5 underline">Privacy</Link></p>
        </div>
      </footer>
      <MainFooter nav="home" />
    </main>
  );
}

export default function Home() {
  return <Guard guest><HomeScreen /></Guard>;
}
