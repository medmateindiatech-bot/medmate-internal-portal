"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { notFound } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BottomChrome, Badge, Guard, Icon, Note, ProductArt, ProductCard, ProductLine, SectionHeader, Sheet } from "@/components/ui";
import { etaLabel, CATEGORIES, COUPONS, EXPRESS_FEE, FAR_EXTRA_MIN, FAR_FEE, HANDLING, PRODUCTS, inr, isFar, offAt, plural, priceAt, sellers, stocks, type Pharmacy, type Product, PHARMACIES } from "@/lib/data";
import { search } from "@/lib/search";
import { useApp, useCart } from "@/lib/store";
import { shareLink } from "@/lib/share";
import { useCouponTap } from "../../cart/coupon-tap";

const BEST = ["ab73", "ab78", "ab62", "ab80", "ab1", "DRS003256", "ab35", "ab63"];
const PREVIEW = 5;
const HIT = "relative after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']";
const ONLY = [["all", "All items"], ["otc", "No prescription"], ["rx", "Prescription"], ["deals", "15% off and more"]] as const;
type Only = (typeof ONLY)[number][0];
/** The store's own delivery rule in plain words. Never "free": a handling fee applies to every order. */
const feeRule = (ph: Pharmacy) => (ph.fee === 0 ? "No delivery fee" : ph.freeAbove != null ? `${inr(ph.fee)} delivery · no fee above ${inr(ph.freeAbove)}` : `${inr(ph.fee)} delivery`);
/** A prescription medicine is never a deal, whatever the store's price. */
const passOnly = (p: Product, k: Only, ph: Pharmacy) => k === "all" || (k === "otc" ? !p.rx : k === "rx" ? !!p.rx : !p.rx && offAt(p, ph) >= 15);

function StoreScreen() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const app = useApp();
  const cart = useCart();
  const found = PHARMACIES.find((x) => x.id === id);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<Only>("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [showGone, setShowGone] = useState(false);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const stock = useMemo(() => (found ? PRODUCTS.filter((p) => stocks(found, p.id)) : []), [found]);
  const couponTap = useCouponTap();
  // Adding from a closed store: say plainly when the order can arrive instead of the usual "added" message.
  const units = Object.values(app.cart).reduce((a, n) => a + n, 0);
  const lastUnits = useRef(units);
  useEffect(() => {
    const grew = units > lastUnits.current;
    lastUnits.current = units;
    if (grew && found && !found.open && app.cartPh === found.id) app.notify(`Added · ${found.name} is closed now · opens ${found.opens ?? "later"}; your order is delivered after it opens`, undefined, "warn");
  }, [units, found, app]);
  if (!found) notFound();
  const ph = found;
  const fav = app.favs.includes(ph.id);
  const far = isFar(ph);

  const term = q.trim().toLowerCase();
  // Same forgiving search as the main search (typos, salts, symptoms), limited to this store.
  const result = term ? search(term) : null;
  const hitIds = new Set(result?.hits.map((p) => p.id) ?? []);
  const match = (p: Product) => !term || hitIds.has(p.id);
  const inStock = stock.filter(match);
  const counts = Object.fromEntries(ONLY.map(([k]) => [k, inStock.filter((p) => passOnly(p, k, ph)).length])) as Record<Only, number>;
  const shown = inStock.filter((p) => passOnly(p, only, ph));
  const gone = PRODUCTS.filter((p) => !stocks(ph, p.id) && match(p));
  const basketGone = cart.lines.map((l) => l.product).concat(cart.missing.map((m) => m.product)).filter((p) => !stocks(ph, p.id));
  const sections = CATEGORIES.map((c) => ({ ...c, items: shown.filter((p) => p.cat === c.id) })).filter((c) => c.items.length);
  // Only over-the-counter items are promoted as bestsellers; prescription medicines stay in their category lists.
  const best = (BEST.map((x) => stock.find((p) => p.id === x)).filter(Boolean) as Product[]).filter((p) => !p.rx);
  const browsing = !term && only === "all";
  const isOpen = (cid: string, i: number) => open[cid] ?? (term ? true : i < 2);
  const jump = (cid: string) => {
    setMenu(false);
    setOpen((o) => ({ ...o, [cid]: true }));
    setTimeout(() => refs.current[cid]?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const share = () => shareLink(`${ph.name} on MedMate`, location.href, app.notify);

  return (
    <main className="flex flex-1 flex-col bg-page">
      <section className="brand-zone px-4 pb-20 pt-4 text-white">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
          <span className="flex-1" />
          <button type="button" aria-label={fav ? "Remove from favourites" : "Add to favourites"} onClick={() => { app.toggleFav(ph.id); app.notify(fav ? "Removed from favourites" : `${ph.name} saved to favourites`); }} aria-pressed={fav} className={`press flex size-11 items-center justify-center rounded-full bg-white/10 ${fav ? "text-gold" : ""}`}><Icon name="heart" size={20} fill={fav} /></button>
          <button type="button" aria-label={`Share ${ph.name}`} onClick={share} className="press flex size-11 items-center justify-center rounded-full bg-white/10"><Icon name="share" size={20} /></button>
        </div>
      </section>

      <section className="-mt-16 px-4">
        <div className="rounded-3xl bg-surface p-4 shadow-sh2">
          <div className="flex items-start gap-3">
            <span className="t-h2 flex size-14 shrink-0 items-center justify-center rounded-2xl bg-forest text-gold">{ph.initials}</span>
            <div className="min-w-0 flex-1">
              <h1 className="t-h1 line-clamp-2">{ph.name}<Icon name="shield" size={18} className="ml-1 inline-block align-[-2px] text-green" /></h1>
              <p className="t-body-s truncate text-ink-2">{ph.tags.join(" · ")}</p>
              <p className="t-caption text-muted">{ph.area} · {ph.km} km away{far ? " · far store" : ""}</p>
              <p className="t-caption flex items-start gap-1 text-green-700"><Icon name="shield" size={12} className="shrink-0 mt-0.5" /><span className="min-w-0">Lic. {ph.licence.split(" ").pop()} · Pharmacist {ph.pharmacist.name}</span></p>
            </div>
            <span className="shrink-0">{ph.open ? <Badge><span className="size-1.5 rounded-full bg-green" />Open</Badge> : <Badge tone="red">Closed</Badge>}</span>
          </div>
          <div className="my-3 border-t border-dashed border-line-2" />
          <div className="t-caption flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-ink-2">
            <span className="flex items-center gap-1.5"><Icon name="bolt" size={14} fill className="text-gold" /><b className="text-ink">{ph.open ? etaLabel(ph.eta + (far ? FAR_EXTRA_MIN : 0)) : `After it opens at ${ph.opens ?? "opening time"}`}</b></span>
            <span className="flex items-center gap-1.5"><Icon name="clock" size={14} className={ph.open ? "text-green-700" : "text-red"} /><span className={ph.open ? "" : "text-red"}>{ph.hours}</span></span>
            <span className="flex items-center gap-1.5"><Icon name="scooter" size={14} className="text-green-700" />{ph.fee ? <b className="text-ink">{feeRule(ph)}</b> : <b className="text-green-700">No delivery fee</b>}</span>
          </div>
          <p className="t-caption mt-2 text-muted">Standard delivery time{ph.open ? ` · Express ${ph.eta + (far ? FAR_EXTRA_MIN : 0)} min for +${inr(EXPRESS_FEE)} at checkout` : ""} · {inr(HANDLING)} handling per order{far ? ` · +${inr(FAR_FEE)} far-store fee` : ""}</p>
        </div>
      </section>

      {basketGone.length > 0 && (
        <div className="mx-4 mt-3 flex flex-col gap-2 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
          <p className="t-title flex items-center gap-2"><Icon name="info" size={16} className="text-gold-ink" />{plural(basketGone.length, "basket item")} not stocked here</p>
          {basketGone.map((p) => {
            const alt = sellers(p.id)[0];
            return <p key={p.id} className="t-caption text-ink-2"><b className="text-ink">{p.name}</b>{alt ? <> · in stock at <Link href={`/pharmacy/${alt.id}`} className="font-bold text-green">{alt.name}</Link> ({etaLabel(alt.eta)})</> : " · not available nearby right now"}</p>;
          })}
          <p className="t-caption text-muted">You can add a second pickup or compare pharmacies at checkout.</p>
        </div>
      )}
      {!ph.open && <div className="px-4 pt-3"><Note>Closed now · opens {ph.opens}; your order is delivered after it opens. You can still add items now.</Note></div>}

      <section className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-4" aria-label="Coupons">
        {Object.values(COUPONS).map((c) => {
          const on = app.coupon === c.code;
          const ok = on || couponTap.eligible(c.code);
          return (
            <button key={c.code} type="button" aria-pressed={on} aria-disabled={!ok} onClick={() => couponTap.tap(c.code)} className={`press flex min-h-[60px] max-w-[300px] shrink-0 items-center gap-2.5 rounded-2xl border bg-surface py-2 pl-3 pr-4 text-left ${on ? "border-green" : "border-line"} ${ok ? "" : "opacity-70"}`}>
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${on ? "bg-green text-white" : "bg-mint-100 text-green-700"}`}><Icon name={on ? "check" : "tag"} size={18} /></span>
              <span className="min-w-0"><span className="t-title block">{c.desc}</span><span className="t-caption line-clamp-2 text-muted">Use {c.code} · {couponTap.caption(c.code)}</span></span>
            </button>
          );
        })}
      </section>

      <div className="sticky top-0 z-30 mt-4 flex flex-col gap-2.5 border-b border-line bg-surface px-4 py-3">
        <label className="flex h-11 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
          <Icon name="search" size={18} className="text-muted" />
          <input type="search" enterKeyHint="search" aria-label={`Search medicines, salts or uses in ${ph.name}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search in ${ph.name}`} className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" />
          {q && <button type="button" aria-label="Clear search" className="-mr-2 flex size-11 shrink-0 items-center justify-center" onClick={() => setQ("")}><Icon name="x" size={18} className="text-muted" /></button>}
        </label>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {ONLY.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={only === k} disabled={only !== k && counts[k] === 0} onClick={() => setOnly(k)} className={`t-body ${HIT} h-8 shrink-0 rounded-full px-3 disabled:opacity-40 ${only === k ? "bg-forest text-white" : "border border-line-2 text-ink-2"}`}>{l} <span className={only === k ? "text-mint-200" : "text-muted"}>{counts[k]}</span></button>
          ))}
        </div>
        {term && <p className="t-caption text-muted" aria-live="polite"><b className="text-ink">{shown.length}</b> in stock here{result?.interpreted ? <> · showing results for <b className="text-ink">{result.interpreted}</b></> : ""}{gone.length ? ` · ${gone.length} more at other pharmacies` : ""}</p>}
      </div>

      {browsing && best.length > 0 && (
        <section className="flex flex-col gap-3 bg-surface py-4 pl-4">
          <div className="pr-4"><SectionHeader a="Everyday" b="essentials" /></div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{best.map((p) => <ProductCard key={p.id} p={p} phId={ph.id} />)}</div>
        </section>
      )}

      {sections.map((c, i) => {
        const openNow = isOpen(c.id, i);
        const all = more[c.id] || !!term;
        return (
          <section key={c.id} ref={(el) => { refs.current[c.id] = el; }} className="mt-2 scroll-mt-28 bg-surface px-4">
            <button type="button" aria-expanded={openNow} onClick={() => setOpen({ ...open, [c.id]: !openNow })} className="flex min-h-11 w-full items-center gap-2 py-4 text-left">
              <h2 className="t-h3 flex-1">{c.name} <span className="t-body text-muted">({c.items.length})</span></h2>
              <Icon name="chev-d" size={20} className={`text-ink-2 transition-transform duration-200 ${openNow ? "rotate-180" : ""}`} />
            </button>
            {openNow && (
              <div className="divide-y divide-line border-t border-line pb-2">
                {(all ? c.items : c.items.slice(0, PREVIEW)).map((p) => <ProductLine key={p.id} p={p} phId={ph.id} />)}
                {!all && c.items.length > PREVIEW && (
                  <button type="button" onClick={() => setMore({ ...more, [c.id]: true })} className="t-btn-s flex w-full items-center gap-1 py-3.5 text-green">Show all {c.items.length} in {c.name}<Icon name="chev-d" size={14} /></button>
                )}
              </div>
            )}
          </section>
        );
      })}
      {sections.length === 0 && (
        <div className="flex flex-col items-center gap-2 bg-surface px-6 py-10 text-center">
          <span className="art-bg flex size-20 items-center justify-center rounded-full text-green"><Icon name="search" size={32} /></span>
          <p className="t-title">{term ? `Nothing in stock for “${q.trim()}” here` : "Nothing in stock matches this filter"}</p>
          <p className="t-body-s text-muted">{gone.length ? "Other pharmacies nearby have it; see below." : "Try the salt name on the pack, or upload a prescription and a pharmacy will check stock."}</p>
          <div className="flex flex-wrap justify-center gap-x-4">
            {(term || only !== "all") && <button type="button" className="t-btn-s min-h-11 text-green" onClick={() => { setQ(""); setOnly("all"); }}>Clear search</button>}
            <Link href="/upload-rx" className="t-btn-s flex min-h-11 items-center gap-1 text-green">Upload prescription<Icon name="chev-r" size={16} /></Link>
          </div>
        </div>
      )}

      {gone.length > 0 && (
        <section className="mt-2 bg-surface px-4">
          <button type="button" aria-expanded={showGone || !!term} onClick={() => setShowGone(!showGone)} className="flex min-h-11 w-full items-center gap-2 py-4 text-left">
            <h2 className="t-h3 flex-1">Not at this pharmacy <span className="t-body text-muted">({gone.length})</span></h2>
            <Icon name="chev-d" size={20} className={`text-ink-2 transition-transform duration-200 ${showGone || term ? "rotate-180" : ""}`} />
          </button>
          {(showGone || !!term) && (
            <div className="divide-y divide-line border-t border-line pb-2">
              {gone.slice(0, 12).map((p) => {
                const alts = sellers(p.id).slice(0, 2);
                return (
                  <div key={p.id} className="flex items-center gap-3 py-3">
                    <span className="art-bg flex size-12 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1 grayscale"><ProductArt p={p} scale={0.45} className="size-full" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="t-title truncate">{p.name}</p>
                      {alts.length ? <p className="t-caption text-muted">Nearby: {alts.map((a, i) => <span key={a.id}>{i ? " · " : ""}<Link href={`/pharmacy/${a.id}`} className="font-bold text-green">{a.name}</Link> {etaLabel(a.eta)}, {inr(priceAt(p, a))}</span>)}</p> : <p className="t-caption text-muted">Not available nearby right now</p>}
                    </div>
                  </div>
                );
              })}
              {gone.length > 12 && <p className="t-caption py-3 text-muted">And {gone.length - 12} more. Search above to check a specific medicine.</p>}
            </div>
          )}
        </section>
      )}

      <section className="mt-2 flex flex-col gap-1.5 bg-surface px-4 py-5">
        <p className="t-title flex items-center gap-1.5"><Icon name="shield" size={16} className="text-green" />{ph.name}</p>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl border border-mint-200 bg-mint-50 p-3">
          <dt className="t-caption text-muted">Drug licence</dt><dd className="t-caption font-bold text-ink">{ph.licence}</dd>
          <dt className="t-caption text-muted">Pharmacist</dt><dd className="t-caption font-bold text-ink">{ph.pharmacist.name} <span className="font-normal text-muted">· Reg. {ph.pharmacist.reg}</span></dd>
          <dt className="t-caption text-muted">Address</dt><dd className="t-caption text-ink">{ph.area}, Bengaluru · {ph.km} km from you</dd>
          <dt className="t-caption text-muted">Hours</dt><dd className="t-caption text-ink">{ph.open ? ph.hours : `Closed now · opens ${ph.opens}`}</dd>
          <dt className="t-caption text-muted">Delivery</dt><dd className="t-caption text-ink">{feeRule(ph)} · {inr(HANDLING)} handling per order{far ? ` · +${inr(FAR_FEE)} and about ${FAR_EXTRA_MIN} min more as a far store` : ""}</dd>
          <dt className="t-caption text-muted">Stocks</dt><dd className="t-caption text-ink">{ph.tags.join(", ")} · {stock.length} items listed on MedMate</dd>
          {ph.perks.length > 0 && <><dt className="t-caption text-muted">Services</dt><dd className="t-caption text-ink">{ph.perks.filter((x) => !/top rated/i.test(x)).join(" · ")}</dd></>}
        </dl>
        <p className="t-caption text-muted">Prescription medicines are dispensed only against a valid prescription checked by the registered pharmacist named above.</p>
        <p className="t-caption text-muted">Store details, licence and pharmacist are sample listings until this pharmacy joins the MedMate network.</p>
      </section>

      <button type="button" aria-haspopup="dialog" onClick={() => setMenu(true)} className={`press t-btn-s fixed right-[max(1rem,calc(50%-199px))] z-40 flex h-11 items-center gap-1.5 rounded-full bg-forest px-4 text-white shadow-sh3 ${cart.basketCount ? "bottom-24" : "bottom-6"}`}>
        <Icon name="box" size={16} className="text-gold" />Categories
      </button>

      {menu && (
        <Sheet onClose={() => setMenu(false)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Browse {ph.name}</h3><button type="button" aria-label="Close" className="-mr-2 flex size-11 items-center justify-center" onClick={() => setMenu(false)}><Icon name="x" /></button></div>
          <div className="-mx-1 max-h-[55vh] overflow-y-auto">
            {sections.map((c) => (
              <button key={c.id} type="button" onClick={() => jump(c.id)} className="press flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left">
                <span className="art-bg flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl p-1"><ProductArt p={c.product} scale={0.4} className="size-full" /></span>
                <span className="t-title flex-1">{c.name}</span>
                <span className="t-body text-muted">{c.items.length}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      <BottomChrome />
    </main>
  );
}

export default function Store() {
  return <Guard guest><StoreScreen /></Guard>;
}
