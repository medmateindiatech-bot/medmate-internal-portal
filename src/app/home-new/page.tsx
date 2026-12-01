"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CareBlock, CareCorners, CareGrid, OfferTickets, SeasonBlock } from "@/components/care";
import { MainFooter } from "@/components/footer";
import { HealthBackdrop, HealthDayChip } from "@/components/health-day";
import { CARE } from "@/lib/care";
import { AddControl, Btn, clearNext, Guard, Icon, IconTile, PharmacyCard, ProductArt, ProductCard, ProductRow, SectionHeader, Wordmark } from "@/components/ui";
import { CATEGORIES, HOME_PICKS, PHARMACIES, PRODUCTS, etaLabel, inr, offAt, plural, priceAt, product, sellers, type Product } from "@/lib/data";
import { LOW_DAYS, daysLeft, initials } from "@/lib/family";
import { maxQty, useAddress, useApp } from "@/lib/store";
import { useUnread } from "@/lib/notices";

// Promotional rails carry over-the-counter items only: prescription-only medicines are never advertised or discounted on the surface.
const pick = (...ids: string[]) => ids.map((id) => product(id)!).filter((p) => p && !p.rx);


/**
 * Proposed Home (2026-11-05), from a review of Blinkit, Zepto, Instamart, BB Now, PharmEasy, Tata 1mg and Apollo 24/7:
 * rotating search hints, a row of service tabs under search, a swipeable hero, categories grouped by need, and the
 * real delivery time on each product. Today's /home is unchanged until the founder picks this one.
 */
const HINTS = ["Dolo 650", "Vicks VapoRub", "Glucometer", "Baby diapers", "Vitamin D3", "ORS", "Hand sanitiser", "Knee support"];
const TABS: [string, string][] = [["All", "/home"], ["Fever & pain", "/category/fever"], ["Devices", "/category/devices"], ["Baby", "/care/baby"], ["Women", "/care/women"], ["Ayurveda", "/category/ayush"], ["Elderly", "/care/elderly"]];
const GROUPS: [string, string[]][] = [
  ["Medicines and first aid", ["fever", "cold", "stomach", "diabetes", "heart", "respiratory", "eye", "firstaid"]],
  ["Health and wellness", ["vitamins", "immunity", "devices", "sports", "ayush", "homeopathy", "elderly", "health"]],
  ["Personal and family care", ["skin", "hair", "oral", "personal", "baby", "women", "wellness", "pet"]],
];
/** A category keeps its chosen picture unless that is a prescription-only pack; then another health product, or an icon. */
/** Categories whose own range is all prescription-only borrow a matching health device for the picture. */
const TILE_STANDIN: Record<string, string> = { heart: "DR204285", respiratory: "DR301422" };
const tileOf = (cat: string) => (TILE_STANDIN[cat] ? product(TILE_STANDIN[cat]) : undefined) ?? PRODUCTS.find((x) => x.cat === cat && !x.rx && x.img);
/** Deal of the day: one over-the-counter product given the full width, photo left, details right. */
function DealHero({ p }: { p: Product }) {
  const s = sellers(p.id)[0];
  const pct = offAt(p, null);
  return (
    <div className="mr-4 flex gap-3 rounded-3xl border border-line bg-surface p-2.5">
      <Link href={`/product/${p.id}`} aria-label={p.name} className="art-bg relative flex size-[136px] shrink-0 items-center justify-center overflow-hidden rounded-2xl">
        <ProductArt p={p} className="size-full p-2" />
        {pct > 0 && <span className="t-tag absolute left-0 top-0 rounded-br-lg bg-gold px-[7px] py-px text-forest">{pct}% OFF</span>}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col py-1">
        <span className="t-eyebrow text-gold-ink">Deal of the day</span>
        <Link href={`/product/${p.id}`} className="t-title mt-1 line-clamp-2">{p.name}</Link>
        <span className="t-micro mt-0.5 truncate text-muted first-letter:uppercase">{p.size ?? p.sub}</span>
        {s && <span className="t-micro mt-1 flex items-center gap-1 text-green-700"><Icon name="scooter" size={12} />{etaLabel(s.eta)}</span>}
        <span className="mt-auto flex items-baseline gap-1.5 pb-2 pt-1"><span className="t-amount">{inr(priceAt(p, null))}</span>{pct > 0 && <span className="t-caption text-muted line-through">{inr(p.mrp)}</span>}</span>
        <AddControl p={p} block />
      </div>
    </div>
  );
}


/** Hero banner packs: over-the-counter products with clean photos. Prescription medicines are never shown here. */
const BANNER_PACKS = { offer: ["DR064280", "DR077275", "DR186576"], stores: ["DR142816", "DR121198", "DR204285"] };
const BANNER_TONE = {
  gold: "bg-gradient-to-br from-[#F7E3A8] via-[#E9C26E] to-gold",
  mint: "bg-gradient-to-br from-mint-50 via-mint-100 to-mint-300",
  blush: "bg-gradient-to-br from-white via-[#FBF0F4] to-[#F3D9E3]",
};
/** One hero slide: text column on the left (eyebrow, 2-line headline, 1-line note, action), a product composition on the right. */
function Banner({ tone, eyebrow, title, sub, ids, children }: { tone: keyof typeof BANNER_TONE; eyebrow: string; title: string; sub: string; ids?: string[]; children: React.ReactNode }) {
  const packs = (ids ?? []).map((id) => product(id)).filter((p): p is Product => !!p && !p.rx && !!p.img);
  return (
    <div className="w-full shrink-0 snap-center px-4">
      <div className={`keep-light relative flex h-[172px] overflow-hidden rounded-3xl text-forest shadow-sh2 ${BANNER_TONE[tone]}`}>
        <span aria-hidden className="absolute -right-10 top-1/2 size-[190px] -translate-y-1/2 rounded-full bg-white/55" />
        <span aria-hidden className="absolute -right-2 top-1/2 size-[132px] -translate-y-1/2 rounded-full bg-white/60" />
        <div className="relative z-10 flex w-[60%] flex-col py-4 pl-4">
          <p className="t-eyebrow text-forest/70">{eyebrow}</p>
          <p className="mt-1 line-clamp-2 text-[22px] font-extrabold leading-[25px] tracking-[-0.02em]">{title}</p>
          <p className="t-caption mt-1 line-clamp-1 text-forest/75">{sub}</p>
          <div className="mt-auto flex items-center gap-2">{children}</div>
        </div>
        <div aria-hidden className="relative flex-1">
          {packs.length > 0 ? packs.slice(0, 3).map((p, i) => (
            <span key={p.id} className={`absolute flex items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-sh2 ${["right-[34px] top-[38px] z-20 size-[92px]", "right-[96px] top-[22px] z-10 size-[64px] -rotate-6", "right-2 top-[104px] z-30 size-[58px] rotate-6"][i]}`}>
              <img src={p.img} alt="" className="size-full object-contain mix-blend-multiply" />
            </span>
          )) : (
            <>
              <span className="absolute right-[40px] top-[42px] z-20 flex size-[88px] items-center justify-center rounded-full bg-forest text-gold shadow-sh2"><Icon name="search" size={40} /></span>
              <span className="absolute right-[108px] top-[26px] z-10 flex size-11 -rotate-6 items-center justify-center rounded-2xl bg-white text-green-700 shadow-sh2"><Icon name="pill" size={20} /></span>
              <span className="absolute right-3 top-[112px] z-30 flex size-11 rotate-6 items-center justify-center rounded-2xl bg-white text-green-700 shadow-sh2"><Icon name="phone" size={20} /></span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function NewHomeScreen() {
  const app = useApp();
  const addr = useAddress();
  const fastest = PHARMACIES[0];
  const [hint, setHint] = useState(0);
  const [slide, setSlide] = useState(0);
  // The rotating search hint is the only thing that moves on its own: it stays still for Reduce Motion (WCAG 2.2.2).
  useEffect(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const t = setInterval(() => setHint((h) => (h + 1) % HINTS.length), 2500); return () => clearInterval(t); }, []);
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
  const low = app.meds.map((m) => ({ m, d: daysLeft(m) })).filter((x) => x.d !== null && x.d <= LOW_DAYS).sort((a, b) => (a.d ?? 0) - (b.d ?? 0))[0];
  return (
    <main className="flex flex-1 flex-col gap-7">
      <section className="on-dark relative isolate flex flex-col gap-4 px-4 pb-6 pt-4 text-white">
        <HealthBackdrop brand />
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
        <HealthDayChip dark />
        <div className="flex h-12 items-center rounded-xl bg-surface pr-1.5 text-ink shadow-sh2">
          <Link href="/search" className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-3.5">
            <Icon name="search" />
            <span className="flex-1 truncate text-muted">Search “<span key={hint} className="anim-fade">{HINTS[hint]}</span>”</span>
          </Link>
          <Link href="/upload-rx" className="flex h-11 shrink-0 items-center"><span className="t-btn-s flex h-9 items-center gap-1.5 rounded-lg bg-mint-100 px-2.5 text-green-700"><Icon name="rx-up" size={16} />Upload Rx</span></Link>
        </div>
        <nav aria-label="Shop by need" className="no-scrollbar -mx-4 -mt-1 flex gap-2 overflow-x-auto px-4">
          {TABS.map(([l, h], i) => <Link key={l} href={h} aria-current={i === 0 ? "page" : undefined} className={`t-btn-s flex h-9 shrink-0 items-center rounded-full px-3.5 ${i === 0 ? "bg-gold text-forest" : "bg-white/10 text-white"}`}>{l}</Link>)}
        </nav>
        {(app.rx || low) && <div className="overflow-hidden rounded-2xl bg-surface text-ink shadow-sh2">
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
        </div>}
        <div className="-mx-4">
          <div className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto" onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
            {app.orders.length === 0 ? (
              <Banner tone="gold" eyebrow="First order" title="Flat 25% off health products" sub="Not on prescription medicines" ids={BANNER_PACKS.offer}>
                <Btn variant="forest" size={36} chevron href="/category/fever">Order now</Btn>
                <button type="button" onClick={() => { app.set({ coupon: "MEDMATE25" }); app.notify("MEDMATE25 will apply at checkout"); }} className="t-btn-s h-9 rounded-lg border border-dashed border-forest/60 bg-white/40 px-2.5 text-forest">MEDMATE25</button>
              </Banner>
            ) : (
              <Banner tone="gold" eyebrow="Every order" title="Up to 20% off health products" sub="Pharmacy prices at or below MRP" ids={BANNER_PACKS.offer}>
                <Btn variant="forest" size={36} chevron href="/offers">See offers</Btn>
              </Banner>
            )}
            <Banner tone="mint" eyebrow="Can’t find a medicine?" title="Tell us, we’ll try to source it" sub="We call back with price and time">
              <Btn variant="forest" size={36} chevron href="/request-medicine">Request it</Btn>
            </Banner>
            <Banner tone="blush" eyebrow="Health stores" title="Care for everyone at home" sub="Ortho · baby · women · elderly" ids={BANNER_PACKS.stores}>
              <Btn variant="forest" size={36} chevron href="/care/ortho">Explore</Btn>
            </Banner>
          </div>
          <div className="mt-3 flex justify-center gap-1.5" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className={`h-1.5 rounded-full transition-all ${slide === i ? "w-5 bg-gold" : "w-1.5 bg-white/30"}`} />)}</div>
        </div>
      </section>

      <section className="px-4">
        <div className="t-caption flex h-10 items-center justify-between rounded-xl border border-line bg-surface px-3.5 text-ink-2">
          {["100% genuine", "Licensed stores", "Rx verified"].map((l) => <span key={l} className="flex items-center gap-1"><Icon name="shield" size={14} className="text-green-700" />{l}</span>)}
        </div>
      </section>

      {GROUPS.map(([title, ids], gi) => (
        <section key={title} className="flex flex-col gap-3.5 px-4">
          <div className="flex items-center"><h2 className="t-h2 flex-1">{title}</h2>{gi === 0 && <Link href="/search" className="t-btn-s -my-3 flex min-h-11 items-center text-green">See all</Link>}</div>
          <div className="grid grid-cols-4 gap-x-3 gap-y-3.5">
            {ids.map((id) => CATEGORIES.find((c) => c.id === id)).filter((c): c is (typeof CATEGORIES)[number] => !!c).map((c) => (
              <Link key={c.id} href={`/category/${c.id}`} className="press flex flex-col items-center gap-1.5">
                {(() => { const tile = c.product.rx ? tileOf(c.id) : c.product; return <span className={`art-bg flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl text-green-700 ${tile?.img ? "p-2" : ""}`}>{tile ? <ProductArt p={tile} scale={0.7} className="size-full" /> : <Icon name="pill" size={28} />}</span>; })()}
                <span className="t-caption text-center">{c.name}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}

      {again.length > 0 && (
        <section className="flex flex-col gap-3 pl-4">
          <div className="flex items-center gap-2 pr-4">
            <SectionHeader a="Order" b="again" href="/orders" label="My orders" />
          </div>
          <div className="mr-4 flex flex-col divide-y divide-line rounded-3xl border border-line bg-surface px-3">
            {again.slice(0, 3).map((p) => <ProductRow key={p.id} p={p} />)}
          {lastOtc.length > 0 && <button type="button" onClick={reorderLast} className="press flex items-center gap-3 py-3 text-left"><IconTile name="refill" /><span className="min-w-0 flex-1"><span className="t-title block">Reorder your last order</span><span className="t-caption block truncate text-muted">Adds {plural(lastOtc.reduce((a, l) => a + l.qty, 0), "item")} to your basket{lastRx ? " · prescription medicines not included" : ""}</span></span><Icon name="chev-r" size={18} className="text-faint" /></button>}
          </div>
        </section>
      )}

      <OfferTickets />
      <CareGrid />

      <section className="flex flex-col gap-3 pl-4">
        <div className="flex items-center gap-2 pr-4">
          <span className="flex size-[26px] items-center justify-center rounded-full bg-forest text-gold"><Icon name="bolt" size={14} fill /></span>
          <h2 className="t-h1 flex-1">Today’s <span className="text-green">deals</span></h2>
        </div>
        {(() => { const [top, ...rest] = pick(...HOME_PICKS.deals); return <>{top && <DealHero p={top} />}<div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{rest.map((p) => <ProductCard key={p.id} p={p} />)}</div></>; })()}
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
        <p className="t-caption flex items-start gap-2 pr-4 text-ink-2"><Icon name="shield" size={16} className="text-green-700" /><span className="min-w-0">Have a prescription? <Link href="/upload-rx" className="whitespace-nowrap py-2.5 font-bold text-green underline">Upload it</Link> and a registered pharmacist checks it before anything is dispensed.</span></p>
      </section>

      <section className="flex flex-col gap-7 px-4">
        <div className="flex flex-col items-start gap-1.5 rounded-2xl bg-forest p-4">
          <p className="t-eyebrow text-gold">For pharmacies</p>
          <p className="t-h2 text-white">Own a pharmacy? Start selling online.</p>
          <p className="t-body-s text-mint-300">Reach customers in your locality. Zero setup cost.</p>
          <Btn variant="gold" size={36} chevron href="/partner" className="mt-2">Partner with us</Btn>
        </div>
      </section>

      <footer className="-mb-[168px] flex flex-col gap-5 px-4 pb-[180px] pt-9">
        <p className="text-[44px] font-extrabold leading-[46px] tracking-[-0.035em] text-line-2">Care,<br />delivered<br />in minutes.</p>
        <p className="t-title flex items-center gap-1.5 text-muted">Made with <Icon name="heart" size={16} fill className="text-red" /> in Bengaluru, India</p>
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

export default function NewHome() {
  return <Guard guest><NewHomeScreen /></Guard>;
}
