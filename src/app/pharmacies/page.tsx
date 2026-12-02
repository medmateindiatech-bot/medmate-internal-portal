"use client";

import Link from "next/link";
import { MainFooter } from "@/components/footer";
import { useState } from "react";
import { EmptyState, Guard, Icon, ProductArt, Radio, SectionHeader, Sheet } from "@/components/ui";
import { CATEGORIES, FAR_EXTRA_MIN, FAR_FEE, HANDLING, MAX_KM, PHARMACIES, etaLabel, inr, isFar, product, stocks, type Pharmacy } from "@/lib/data";
import { useAddress, useApp, useCart } from "@/lib/store";

/** Sort choices, one compact list. Open pharmacies always stay above closed ones. */
const SORTS: { label: string; by?: (a: Pharmacy, b: Pharmacy) => number }[] = [
  { label: "Recommended" },
  { label: "Delivery time: fastest first", by: (a, b) => a.eta - b.eta || a.km - b.km },
  { label: "Delivery time: slowest first", by: (a, b) => b.eta - a.eta || b.km - a.km },
  { label: "Distance: near to far", by: (a, b) => a.km - b.km },
  { label: "Distance: far to near", by: (a, b) => b.km - a.km },
  { label: "Delivery fee: low to high", by: (a, b) => a.fee - b.fee || a.km - b.km },
  { label: "Delivery fee: high to low", by: (a, b) => b.fee - a.fee || a.km - b.km },
];
const FILTERS: { id: string; label: string; icon?: string; test: (p: Pharmacy) => boolean }[] = [
  { id: "open", label: "Open now", test: (p) => p.open },
  { id: "fast", label: "Under 20 min", icon: "bolt", test: (p) => p.open && p.eta < 20 },
  { id: "t30", label: "Under 30 min", icon: "clock", test: (p) => p.open && p.eta < 30 },
  { id: "near1", label: "Within 1 km", icon: "pin", test: (p) => p.km <= 1 },
  { id: "near", label: "Within 2 km", icon: "pin", test: (p) => p.km <= 2 },
  { id: "near3", label: "Within 3 km", icon: "pin", test: (p) => p.km <= 3 },
  { id: "free", label: "No delivery fee", test: (p) => p.fee === 0 },
  { id: "24", label: "24×7", icon: "clock", test: (p) => /24×7/.test(p.hours) },
  { id: "generic", label: "Generics", test: (p) => p.tags.some((t) => /generic/i.test(t)) || p.perks.some((t) => /generic/i.test(t)) },
];
// Factual store highlights only: no discount banners (they would cover prescription medicines too), no ratings.
const HIGHLIGHTS = [
  { ph: "hf", eyebrow: "Nearest to you", title: "No delivery fee", sub: "HealthFirst Chemist · no minimum order", tone: "bg-forest text-white", accent: "text-gold", art: "ab73" },
  { ph: "ss", eyebrow: "Open all night", title: "24×7 pharmacy", sub: "Sri Sai Medicals · Jayanagar 4th Block", tone: "bg-gold-50 text-ink border border-gold-100", accent: "text-gold-ink", art: "ab1" },
  { ph: "jm", eyebrow: "Generics available", title: "Ask for generics", sub: "Janata Medical Store · Koramangala", tone: "tint-mint text-ink", accent: "text-green-700", art: "DRS003256" },
];
/** The store's own delivery rule in plain words. Never "free": a handling fee applies to every order. */
const feeRule = (ph: Pharmacy) => (ph.fee === 0 ? "No delivery fee" : ph.freeAbove != null ? `${inr(ph.fee)} delivery · no fee above ${inr(ph.freeAbove)}` : `${inr(ph.fee)} delivery`);
const HIT = "relative after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']";

function Cover({ ph, className = "" }: { ph: Pharmacy; className?: string }) {
  const [a, b, c] = ph.cover.map((id) => product(id)).filter(Boolean) as NonNullable<ReturnType<typeof product>>[];
  return (
    <div className={`art-bg relative overflow-hidden ${ph.open ? "" : "grayscale"} ${className}`}>
      <div className="absolute inset-0 flex items-end justify-center gap-1 px-6 pb-3 pt-5">
        {b && <ProductArt p={b} className="h-[68%] w-[30%] -rotate-6" />}
        {a && <ProductArt p={a} className="h-full w-[40%]" />}
        {c && <ProductArt p={c} className="h-[68%] w-[30%] rotate-6" />}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-forest/45 to-transparent" />
    </div>
  );
}

function BigCard({ ph, fav, onFav, basket }: { ph: Pharmacy; fav: boolean; onFav: () => void; basket: string[] }) {
  const far = isFar(ph);
  const have = basket.filter((id) => stocks(ph, id)).length;
  return (
    <article className={`relative overflow-hidden rounded-3xl border border-line bg-surface shadow-sh2 ${ph.open ? "" : "opacity-90"}`}>
      <Link href={`/pharmacy/${ph.id}`} className="press block" aria-label={`${ph.name}, ${ph.area}, ${ph.km} km, ${ph.open ? etaLabel(ph.eta) : `closed, opens ${ph.opens}`}`}>
        <Cover ph={ph} className="h-36" />
        {ph.promoted && <span className="t-micro absolute left-3 top-3 rounded-md bg-surface/90 px-1.5 py-0.5 text-ink-2">Promoted</span>}
        <span className={`t-btn-s absolute left-0 top-[100px] flex items-center gap-1.5 rounded-r-lg py-1 pl-3 pr-2.5 shadow-sh2 ${ph.open ? "bg-gold text-forest" : "bg-surface text-red"}`}>
          <Icon name={ph.open ? "bolt" : "clock"} size={14} fill={ph.open} />{ph.open ? etaLabel(ph.eta + (far ? FAR_EXTRA_MIN : 0)) : `Closed · opens ${ph.opens}`}
        </span>
        <span className="t-micro absolute right-3 top-[104px] rounded-full bg-surface px-2.5 py-1 shadow-sh2"><b className="text-ink">{ph.km} km</b>{far && <span className="text-gold-ink"> · far</span>}</span>
        <div className="flex flex-col gap-1 px-4 pb-3.5 pt-3">
          <h3 className="t-h3 flex items-center gap-1"><span className="truncate">{ph.name}</span><Icon name="shield" size={16} className="shrink-0 text-green" /></h3>
          <p className="t-body-s truncate text-ink-2">{ph.tags.join(" · ")}</p>
          <p className="t-caption truncate text-muted">{ph.area} · <span className={ph.open ? "text-green-700" : "text-red"}>{ph.hours}</span></p>
          <p className="t-caption truncate text-muted">Lic. {ph.licence.split(" ").pop()} · Pharmacist {ph.pharmacist.name}</p>
          <div className="my-1.5 border-t border-dashed border-line-2" />
          <div className="t-caption flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
            <span className="flex items-center gap-1"><Icon name="scooter" size={14} className="text-green-700" />{feeRule(ph)}{far ? ` · +${inr(FAR_FEE)} far` : ""}</span>
            {ph.perks.filter((x) => !/delivery|top rated/i.test(x)).map((x) => <span key={x} className="flex items-center gap-1"><Icon name={/Rx/.test(x) ? "rx-doc" : /24/.test(x) ? "clock" : "check"} size={14} className="text-green-700" />{x}</span>)}
          </div>
          {basket.length > 0 && (
            <p className={`t-caption mt-1.5 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 ${have === basket.length ? "bg-mint-50 text-green-700" : "bg-red-bg text-red"}`}>
              <Icon name={have === basket.length ? "check" : "info"} size={14} />
              {have === basket.length ? `Has all ${basket.length} items in your cart` : `Has ${have} of ${basket.length} items in your cart`}
            </p>
          )}
        </div>
      </Link>
      <button type="button" aria-label={fav ? `Remove ${ph.name} from favourites` : `Add ${ph.name} to favourites`} aria-pressed={fav} onClick={onFav} className={`press absolute right-3 top-3 flex size-11 items-center justify-center rounded-full bg-surface shadow-sh2 ${fav ? "text-red" : "text-ink-2"}`}>
        <Icon name="heart" size={20} fill={fav} />
      </button>
    </article>
  );
}

function PharmaciesScreen() {
  const app = useApp();
  const cart = useCart();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(0);
  const [sortOpen, setSortOpen] = useState(false);
  const [on, setOn] = useState<string[]>([]);
  const addr = useAddress();
  const term = q.trim().toLowerCase();
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const basket = Object.entries(app.cart).filter(([, n]) => n > 0).map(([id]) => id);

  const inRange = PHARMACIES.filter((p) => p.km <= MAX_KM);
  const matches = (p: Pharmacy) => !term || `${p.name} ${p.area} ${p.tags.join(" ")} ${p.perks.join(" ")}`.toLowerCase().includes(term);
  const pass = (p: Pharmacy, ids: string[]) => FILTERS.every((f) => !ids.includes(f.id) || f.test(p));
  let list = inRange.filter((p) => matches(p) && pass(p, on));
  const by = SORTS[sort].by;
  if (by) list = [...list].sort(by);
  // Promoted pharmacies (marked "Promoted") lead the Recommended order.
  if (sort === 0) list = [...list].sort((a, b) => Number(!!b.promoted) - Number(!!a.promoted));
  // Open stores first; with a cart, stores that have more of it come first within "Recommended".
  if (sort === 0 && basket.length) list = [...list].sort((a, b) => basket.filter((id) => stocks(b, id)).length - basket.filter((id) => stocks(a, id)).length);
  list = [...list].sort((a, b) => Number(b.open) - Number(a.open));
  const browsing = !term && on.length === 0;
  const openNow = inRange.filter((p) => p.open);
  const fastest = openNow.length ? Math.min(...openNow.map((p) => p.eta)) : null;
  const count = (id: string) => inRange.filter((p) => matches(p) && pass(p, [...on.filter((x) => x !== id), id])).length;

  return (
    <main className="flex flex-1 flex-col">
      <section className="brand-zone flex flex-col gap-3.5 rounded-b-3xl px-4 pb-5 pt-4 text-white">
        <div className="flex items-center gap-3">
          {app.authed ? (
            <Link href="/location" className="min-h-11 min-w-0 flex-1" aria-label={`Delivering to ${addr.label}. Change address`}>
              <p className="t-title flex items-center gap-1"><Icon name="pin" size={20} className="shrink-0 text-gold" /><span className="truncate">{addr.label}</span><Icon name="chev-d" size={16} className="shrink-0" /></p>
              <p className="t-caption truncate text-mint-200">{addr.line}</p>
            </Link>
          ) : (
            // Guests have no saved address yet, and the address screen needs an account: send them to log in.
            <Link href="/login" className="min-h-11 min-w-0 flex-1">
              <p className="t-title flex items-center gap-1"><Icon name="pin" size={20} className="shrink-0 text-gold" /><span className="truncate">Bengaluru</span><Icon name="chev-r" size={16} className="shrink-0" /></p>
              <p className="t-caption truncate text-mint-200">Log in to set your address</p>
            </Link>
          )}
          <Link href={app.authed ? "/account" : "/login"} aria-label={app.authed ? "Account" : "Log in"} className="t-btn flex size-11 shrink-0 items-center justify-center rounded-full bg-gold text-forest">{app.profile.name.trim() ? app.profile.name.trim()[0].toUpperCase() : <Icon name="user" size={20} />}</Link>
        </div>
        <div>
          <h1 className="t-hero">Pharmacies <span className="text-gold">near you</span></h1>
          <p className="t-body-s text-mint-200">{openNow.length ? `${openNow.length} licensed ${openNow.length === 1 ? "store" : "stores"} delivering now${fastest != null ? ` · fastest in ${etaLabel(fastest)}` : ""}` : "No store is open right now. You can still order; it is packed when the store opens."}</p>
        </div>
        <label className="flex h-12 items-center gap-2.5 rounded-xl bg-surface px-3.5 text-ink shadow-sh2">
          <Icon name="search" />
          <input type="search" enterKeyHint="search" aria-label="Search pharmacies by name, area or speciality" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pharmacy, area or speciality" className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" />
          {q && <button type="button" aria-label="Clear search" className="-mr-2 flex size-11 shrink-0 items-center justify-center" onClick={() => setQ("")}><Icon name="x" size={20} className="text-muted" /></button>}
        </label>
      </section>

      {browsing && (
        <>
          <section className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-5" aria-label="Store highlights">
            {HIGHLIGHTS.map((d) => {
              const art = product(d.art);
              return (
                <Link key={d.ph} href={`/pharmacy/${d.ph}`} className={`press relative flex h-[132px] w-[86%] shrink-0 snap-center flex-col justify-center overflow-hidden rounded-3xl p-4 pr-28 ${d.tone}`}>
                  <p className={`t-eyebrow ${d.accent}`}>{d.eyebrow}</p>
                  <p className="t-hero">{d.title}</p>
                  <p className="t-caption opacity-80">{d.sub}</p>
                  <span className="t-btn-s mt-1.5 flex items-center gap-0.5">Visit store<Icon name="chev-r" size={14} /></span>
                  {art && <span className="art-bg absolute -right-3 top-1/2 flex size-[112px] -translate-y-1/2 rotate-6 rounded-3xl p-2.5 shadow-sh2"><ProductArt p={art} className="size-full" /></span>}
                </Link>
              );
            })}
          </section>

          <section className="flex flex-col gap-3 pt-6">
            <div className="px-4"><SectionHeader a="What do you" b="need today?" /></div>
            <div className="no-scrollbar flex gap-3.5 overflow-x-auto px-4">
              {CATEGORIES.slice(0, 10).map((c) => (
                <Link key={c.id} href={`/category/${c.id}`} className="press flex w-[68px] shrink-0 flex-col items-center gap-1.5">
                  <span className="art-bg flex size-[68px] items-center justify-center overflow-hidden rounded-full border border-mint-200 p-2.5"><ProductArt p={c.product} scale={0.6} className="size-full" /></span>
                  <span className="t-caption text-center leading-tight">{c.name}</span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}

      <div className="no-scrollbar sticky top-0 z-30 mt-5 flex gap-2 overflow-x-auto border-b border-line bg-surface px-4 py-2.5" role="group" aria-label="Sort and filter">
        <button type="button" aria-haspopup="dialog" onClick={() => setSortOpen(true)} className={`t-body ${HIT} flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 ${sort ? "border-[1.5px] border-green bg-mint-50 text-green-700" : "border border-line-2"}`}>
          <Icon name="refill" size={14} />{sort ? SORTS[sort].label.replace("Delivery time", "Time").replace("Delivery fee", "Fee") : "Sort"}<Icon name="chev-d" size={14} />
        </button>
        {FILTERS.map((f) => {
          const active = on.includes(f.id);
          const n = count(f.id);
          return (
            <button key={f.id} type="button" aria-pressed={active} disabled={!active && n === 0} onClick={() => setOn(toggle(on, f.id))} className={`t-body ${HIT} flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 disabled:opacity-40 ${active ? "border-[1.5px] border-green bg-mint-50 text-green-700" : "border border-line-2"}`}>
              {f.icon && <Icon name={f.icon} size={14} fill={f.icon === "bolt"} className={active ? "" : "text-gold-ink"} />}{f.label}<span className="text-muted">{n}</span>{active && <Icon name="x" size={14} />}
            </button>
          );
        })}
      </div>

      {list.length > 0 && (
        <section className="flex flex-col gap-4 px-4 pt-4">
          <p className="t-eyebrow text-muted" aria-live="polite">{list.length} {list.length === 1 ? "pharmacy" : "pharmacies"} {browsing ? "delivering to you" : "match"}</p>
          {list.map((ph) => <BigCard key={ph.id} ph={ph} basket={basket} fav={app.favs.includes(ph.id)} onFav={() => { const was = app.favs.includes(ph.id); app.toggleFav(ph.id); app.notify(was ? "Removed from favourites" : `${ph.name} saved to favourites`); }} />)}
        </section>
      )}
      {list.length === 0 && (
        <EmptyState icon="store" title="No pharmacies found" text={term ? `No pharmacy near you matches “${q.trim()}”${on.length ? " with these filters" : ""}.` : "No pharmacy near you matches these filters."}>
          <button type="button" className="t-btn min-h-11 text-green" onClick={() => { setQ(""); setOn([]); }}>Clear search and filters</button>
          <Link href="/upload-rx" className="t-btn-s flex min-h-11 items-center gap-1 text-green">Or upload a prescription for a quote<Icon name="chev-r" size={16} /></Link>
        </EmptyState>
      )}

      <section className="mx-4 mt-6 flex flex-col gap-1.5 rounded-2xl border border-line bg-mint-50 p-3.5">
        <p className="t-title flex items-center gap-1.5"><Icon name="info" size={16} className="text-green-700" />How delivery works</p>
        <ul className="t-caption flex flex-col gap-1 text-ink-2">
          <li>Times shown are Standard delivery. Express, on a dedicated rider, is offered at checkout.</li>
          <li>Each store sets its own delivery fee. Stores over 3 km away add {inr(FAR_FEE)} and about {FAR_EXTRA_MIN} min. A {inr(HANDLING)} handling fee applies to every order.</li>
          <li>Every partner is a licensed pharmacy with a registered pharmacist{cart.chosen ? `. Your cart is with ${cart.ph.name}` : ""}.</li>
          <li className="text-muted">Store details are sample listings until each pharmacy joins MedMate.</li>
        </ul>
      </section>

      {sortOpen && (
        <Sheet onClose={() => setSortOpen(false)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Sort by</h3><button type="button" aria-label="Close" className="-mr-2 flex size-11 items-center justify-center" onClick={() => setSortOpen(false)}><Icon name="x" /></button></div>
          <div role="radiogroup" aria-label="Sort pharmacies" className="-mt-2 flex flex-col">
            {SORTS.map((o, i) => (
              <button key={o.label} type="button" role="radio" aria-checked={sort === i} onClick={() => { setSort(i); setSortOpen(false); }} className={`press t-body flex min-h-11 items-center gap-3 text-left ${sort === i ? "font-bold text-green-700" : "text-ink"}`}>
                <span className="flex-1">{o.label}</span><Radio on={sort === i} />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      <MainFooter nav="pharmacy" />
    </main>
  );
}

export default function Pharmacies() {
  return <Guard guest><PharmaciesScreen /></Guard>;
}
