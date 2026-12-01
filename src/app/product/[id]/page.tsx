"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Monograph } from "@/components/monograph";
import { Badge, Btn, EmptyState, Guard, Icon, IconTile, OptionCard, ProductArt, ProductCard, SectionHeader, Sheet } from "@/components/ui";
import { CATEGORIES, COUPONS, FAR_EXTRA_MIN, FAR_FEE, HANDLING, PHARMACIES, PRODUCTS, deliveryFee, etaLabel, inr, isFar, priceAt, product, sellers, stocks, type Details, type Pharmacy, type Product } from "@/lib/data";
import { useApp, useCart } from "@/lib/store";
import { shareLink } from "@/lib/share";
import { packUnits, perUnit } from "./units";
import { useCouponTap } from "../../cart/coupon-tap";

const TABS = [["about", "Overview"], ["usage", "How to use"], ["safety", "Safety"], ["faq", "FAQs"]];

/** "Amoxyclav 625 (10s)" and "Amoxyclav 625 (6s)" are one medicine in two packs: strip the pack suffix to group them. */
const packBase = (name: string) => name.replace(/\s*\((\d+\s*(g|gm|ml|s|tablets?|caps?)|[^)]*)\)\s*$/i, "").trim().toLowerCase();
const packLabel = (name: string) => name.match(/\(([^)]*)\)\s*$/)?.[1] ?? name;
/** Salt strings that are really pack descriptions ("strip of 10 tablets") cannot identify a substitute. */
const PACKISH = /^(strip|bottle|box|jar|tube|packet|combo|pack)\b/i;
const saltKey = (p: Product) => (p.comp && !PACKISH.test(p.comp) ? p.comp.toLowerCase().replace(/\s+/g, " ").trim() : "");
/** Composition without a trailing pack description ("Paracetamol · 15 tablets" → "Paracetamol"). */
const saltOf = (p: Product) => (p.comp && !PACKISH.test(p.comp) ? p.comp.split(" · ")[0] : "");

/**
 * Fallback usage text when the medicine master sheet has no entry yet. Kept generic and class-aware:
 * "finish the course" applies to antibiotics only, and over-the-counter items are not described as physician-directed.
 */
function usageCopy(p: Product) {
  const store = "Keep out of reach of children and store below 25 °C, away from moisture and direct sunlight.";
  if (p.cat === "antibiotic") return `Take exactly as your doctor prescribed, at evenly spaced times. Finish the full course even if you feel better, or the infection may return. Do not share it or save it for later. ${store}`;
  if (p.rx) return `Take exactly as your doctor prescribed. Do not change the dose or stop on your own; ask your doctor or pharmacist first. ${store}`;
  const form = p.form.toLowerCase();
  if (/gel|cream|ointment|spray|lotion/.test(form)) return `For external use only. Apply a thin layer to the affected area as directed on the pack. Do not use on broken skin, and wash your hands after use. ${store}`;
  if (/syrup|suspension|liquid|drops/.test(form)) return `Shake well and measure with the cup or dropper provided. Follow the dose on the pack or your pharmacist’s advice, and do not exceed it. See a doctor if symptoms last more than a few days. ${store}`;
  if (/device|monitor|meter|strip|mask/.test(form) || p.cat === "devices") return `Read the instruction leaflet before first use and follow it each time. Keep the device clean and dry. ${store}`;
  return `Follow the dose on the pack or your pharmacist’s advice, and do not exceed it. Do not take with other medicines containing the same ingredient. See a doctor if symptoms last more than a few days or get worse. ${store}`;
}

function Round({ icon, label, onClick, active }: { icon: string; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} className={`press relative flex size-10 items-center justify-center rounded-full bg-surface shadow-sh2 after:absolute after:-inset-0.5 after:content-[''] ${active ? "text-red" : "text-ink"}`}>
      <span key={String(!!active)} className={`flex ${active ? "anim-pop text-red" : ""}`}><Icon name={icon} size={20} fill={active} /></span>
    </button>
  );
}

function SectionTitle({ icon, children }: { icon: string; children: React.ReactNode }) {
  return <h2 className="t-h3 flex items-center gap-2.5"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-mint-100 text-green-700"><Icon name={icon} size={16} /></span>{children}</h2>;
}

/** Placeholder rows while the medicine information loads, so the page does not jump. */
function Loading() {
  return (
    <section className="flex flex-col gap-3 bg-surface p-4" aria-busy="true" aria-label="Loading medicine information">
      {[70, 100, 90, 60].map((w, i) => <span key={i} className="h-3.5 animate-pulse rounded-md bg-surface-3" style={{ width: `${w}%` }} />)}
    </section>
  );
}

/** One pharmacy that stocks this item: price, per-unit price, delivery rule and status. */
function StockRow({ ph, p, units, mine, best, fastest }: { ph: Pharmacy; p: Product; units: ReturnType<typeof packUnits>; mine: boolean; best: boolean; fastest: boolean }) {
  const at = priceAt(p, ph);
  const fee = deliveryFee(ph, at);
  const unit = perUnit(at, units);
  const far = isFar(ph);
  return (
    <Link href={`/pharmacy/${ph.id}`} className="flex min-h-11 items-center gap-3 py-2.5">
      <span className={`t-btn-s flex size-9 shrink-0 items-center justify-center rounded-lg ${mine ? "bg-forest text-gold" : "bg-mint-100 text-forest"} ${ph.open ? "" : "opacity-60"}`}>{ph.initials}</span>
      <span className="min-w-0 flex-1">
        <span className="t-title flex items-center gap-1.5"><span className="truncate">{ph.name}</span>{mine && <Badge tone="forest">Your pharmacy</Badge>}</span>
        <span className="t-caption block truncate text-muted">{ph.km} km · {ph.open ? etaLabel(ph.eta + (far ? FAR_EXTRA_MIN : 0)) : <span className="text-red">Closed · opens {ph.opens}</span>}</span>
        <span className="t-caption block truncate text-ink-2">
          {fee ? `${inr(fee)} delivery${ph.freeAbove != null ? ` · no fee above ${inr(ph.freeAbove)}` : ""}` : "No delivery fee"}{far ? ` · +${inr(FAR_FEE)} far` : ""}
        </span>
        {(best || fastest) && <span className="mt-1 flex gap-1.5">{best && <Badge>Lowest price</Badge>}{fastest && <Badge tone="plain">Fastest</Badge>}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="t-title block">{inr(at)}</span>
        {unit && <span className="t-micro block text-muted">{unit.label}</span>}
      </span>
      <Icon name="chev-r" size={16} className="shrink-0 text-faint" />
    </Link>
  );
}

function ProductScreen() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const app = useApp();
  const cart = useCart();
  const [sheet, setSheet] = useState(false);
  const [rxInfo, setRxInfo] = useState(false);
  const [allShops, setAllShops] = useState(false);
  const [choice, setChoice] = useState<"upload" | "consult">("upload");
  // This product's monograph (public/details/<id>.json), fetched on open; undefined while loading, null when there is none.
  const [det, setDet] = useState<{ id: string; d: Details | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [shot, setShot] = useState(0);
  const [tab, setTab] = useState("about");
  const couponTap = useCouponTap();
  useEffect(() => { setShot(0); setTab("about"); setAllShops(false); setRxInfo(false); }, [id]);
  useEffect(() => {
    let on = true;
    setFailed(false);
    fetch(`/details/${encodeURIComponent(id)}.json`)
      .then((r) => (r.status === 404 ? null : r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Details | null) => { if (on) setDet({ id, d }); })
      .catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [id]);
  const p = product(id);
  if (!p) {
    return (
      <main className="flex flex-1 flex-col bg-page">
        <div className="px-4 pt-4"><Round icon="chev-l" label="Back" onClick={() => router.back()} /></div>
        <EmptyState icon="pill" title="Medicine not found" text="It may have been removed from our catalogue, or the link is incomplete. Search by the brand or the salt name on the pack.">
          <Btn href="/search" icon="search">Search medicines</Btn>
          <Btn variant="ghost" href="/upload-rx" icon="rx-up">Upload a prescription instead</Btn>
        </EmptyState>
      </main>
    );
  }

  const loading = det?.id !== p.id && !failed;
  const d = det?.id === p.id ? det.d : null;
  const qty = app.cart[p.id] ?? 0;
  const cat = CATEGORIES.find((c) => c.id === p.cat);
  // Next to an over-the-counter item, suggest over-the-counter items; prescription medicines are not cross-sold.
  const similar = PRODUCTS.filter((x) => x.cat === p.cat && x.id !== p.id && x.img && (p.rx || !x.rx)).slice(0, 8);
  // Other pack sizes of the same medicine, and other brands with the same salt (cheapest first).
  const variants = PRODUCTS.filter((x) => packBase(x.name) === packBase(p.name) && x.brand === p.brand).sort((a, b) => a.price - b.price);
  const salt = saltKey(p);
  const units = packUnits(p, d);
  const shots = d?.images ?? [];
  const shops = sellers(p.id);
  // Closed stores that stock it are listed after the open ones, so the customer knows it exists nearby.
  const closedShops = PHARMACIES.filter((x) => !x.open && stocks(x, p.id));
  const here = cart.chosen && stocks(cart.ph, p.id);
  const seller = here ? cart.ph : null;
  // Before a pharmacy is chosen the headline is the lowest price a nearby store offers, labelled "from", so the number
  // the customer sees here is one they will actually see at checkout.
  const prices = shops.map((ph) => priceAt(p, ph));
  const lowest = prices.length ? Math.min(...prices) : p.price;
  const price = seller ? priceAt(p, seller) : lowest;
  const ranged = !seller && prices.length > 1 && Math.min(...prices) !== Math.max(...prices);
  const cheapestShop = shops.length > 1 ? [...shops].sort((a, b) => priceAt(p, a) - priceAt(p, b))[0] : null;
  const soldBy = seller ?? cheapestShop ?? shops[0] ?? null;
  const fav = app.favs.includes(p.id);
  const pct = Math.round(((p.mrp - price) / p.mrp) * 100);
  const save = p.mrp - price;
  const unit = perUnit(price, units);
  // Same salt, other brands: compared per unit when both packs say how much is inside, otherwise per pack.
  const substitutes = salt
    ? PRODUCTS.filter((x) => x.id !== p.id && saltKey(x) === salt && packBase(x.name) !== packBase(p.name))
        .map((x) => { const u = packUnits(x, x.id === p.id ? d ?? undefined : undefined); const at = priceAt(x, seller); return { x, u, at, per: perUnit(at, u) }; })
        .sort((a, b) => (a.per && b.per ? a.per.value - b.per.value : a.at - b.at)).slice(0, 4)
    : [];
  const packText = d?.pack || units?.label || "";
  const packLine = [packText, packText.toLowerCase().includes(p.form.toLowerCase()) ? "" : p.form].filter(Boolean).join(" · ");
  const habit = d?.facts?.["Habit Forming"];
  const tiles = [["box", "Pack", d?.pack || units?.label || p.form], ["pill", "Form", p.form], ["clock", "Storage", d?.storage ?? ""], ["pin", "Made in", d?.origin ?? ""]].filter(([, , v]) => v).slice(0, 3);
  const facts = [
    ["Salt and strength", saltOf(p)],
    ["Pack size", d?.pack || units?.label || ""],
    ["Price per unit", unit ? `${unit.label}${ranged ? " (lowest nearby)" : ""}` : ""],
    ["Form", p.form],
    ["Category", cat?.name ?? ""],
    ["Prescription", p.rx ? "Required (Rx)" : "Not required"],
    ["Habit forming", habit ?? ""],
    ["Therapeutic class", d?.facts?.["Therapeutic Class"] ?? ""],
    ["Marketed by", (d?.marketer || p.brand).replace(" | ", ", ")],
    ["Country of origin", d?.origin ?? ""],
    ["Storage", d?.storage ?? ""],
    ["MRP", `${d?.mrp ? "₹" + d.mrp.toFixed(2) : inr(p.mrp)} (inclusive of all taxes)`],
  ].filter(([, v]) => v);
  // The fact box in Monograph would repeat what Product details now shows.
  const mono: Details | null = d ? { ...d, storage: undefined, origin: undefined, marketer: undefined, facts: Object.fromEntries(Object.entries(d.facts ?? {}).filter(([k]) => k !== "Habit Forming" && k !== "Therapeutic Class")) } : null;
  const tabs = TABS.filter(([k]) => d && (k === "about" || (k === "usage" && d.howToUse) || (k === "safety" && (d.safety || d.safetyInfo)) || (k === "faq" && d.faq?.length)));
  // Coupons are promotional: they never appear next to a prescription medicine.
  const coupons = p.rx ? [] : Object.values(COUPONS);
  const shopList = allShops ? [...shops, ...closedShops] : shops.length ? shops.slice(0, 3) : closedShops;
  const shopTotal = shops.length + closedShops.length;
  // No open or closed pharmacy nearby stocks it: there is nothing to add, so the bar offers the next step instead.
  const unavailable = shops.length === 0 && closedShops.length === 0;
  const add = () => {
    app.add(p.id);
    if (p.rx && !app.rx && !app.rxLater) setSheet(true);
    else app.notify(p.rx ? `${p.name} added. Prescription needed at checkout` : `${p.name} added to cart`);
  };
  const jump = (k: string) => { setTab(k); document.getElementById(k)?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  return (
    <main className="flex flex-1 flex-col bg-page">
      <section className="art-bg relative">
        <div className="absolute inset-x-4 top-4 z-10 flex items-center gap-2">
          <Round icon="chev-l" label="Back" onClick={() => router.back()} />
          <span className="flex-1" />
          <Round icon="search" label="Search" onClick={() => router.push("/search")} />
          <Round icon="heart" label={fav ? "Remove from favourites" : "Add to favourites"} active={fav} onClick={() => { app.toggleFav(p.id); app.notify(fav ? "Removed from favourites" : "Saved to favourites"); }} />
          <Round icon="share" label="Share" onClick={() => shareLink(`${p.name} on MedMate`, location.href, app.notify)} />
        </div>
        <div className="flex h-[300px] items-center justify-center px-10 pb-12 pt-16">
          <ProductArt p={shots.length ? { ...p, img: shots[shot] } : p} scale={2.4} className="size-full" />
        </div>
      </section>

      <section className="relative -mt-6 flex flex-col gap-3 rounded-t-3xl bg-surface px-4 pb-4 pt-5">
        {pct > 0 && !p.rx && <span className="t-btn-s absolute -top-4 left-4 flex items-center gap-1 rounded-lg bg-gold px-2.5 py-1.5 text-forest shadow-sh2"><Icon name="percent" size={14} />{pct}% OFF</span>}
        {shots.length > 1 && (
          <div className="absolute -top-7 right-4 flex gap-1.5" role="group" aria-label="Product photos">
            {shots.map((src, i) => (
              <button key={src} type="button" aria-label={`Photo ${i + 1} of ${shots.length}`} aria-pressed={i === shot} onClick={() => setShot(i)} className={`art-bg flex size-12 overflow-hidden rounded-xl p-1 shadow-sh2 ${i === shot ? "ring-2 ring-green" : "ring-1 ring-surface"}`}>
                <img src={src} alt="" className="size-full object-contain mix-blend-multiply" />
              </button>
            ))}
          </div>
        )}
        <div className="pt-1">
          <p className="t-eyebrow text-green-700">{[p.brand || d?.marketer?.split("|")[0].trim(), cat?.name].filter(Boolean).join(" · ")}</p>
          <h1 className="t-hero mt-1">{p.name}</h1>
          {saltOf(p) && <p className="t-body-s mt-0.5 text-ink-2"><span className="text-muted">Contains </span>{saltOf(p)}</p>}
          <p className="t-caption mt-0.5 text-muted">{packLine}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.rx ? (
            <button type="button" onClick={() => setRxInfo(!rxInfo)} aria-expanded={rxInfo} className="relative after:absolute after:-inset-y-3 after:inset-x-0 after:content-['']">
              <Badge tone="red">Rx · prescription needed<Icon name="info" size={12} /></Badge>
            </button>
          ) : <Badge>No prescription needed</Badge>}
          <Badge tone="plain"><Icon name="shield" size={12} />From a licensed pharmacy</Badge>
          {habit && /yes/i.test(habit) && <Badge tone="red">Habit forming</Badge>}
          {p.use && <Badge tone="goldSoft">{p.use}</Badge>}
        </div>
        {p.rx && rxInfo && (
          <p className="t-caption anim-fade rounded-xl border border-line bg-surface-2 p-3 text-ink-2">
            <b className="text-ink">Rx</b> means this is a prescription-only medicine. By law the pharmacist can dispense it only against a valid prescription from a registered doctor, and checks it before your order leaves the store. Use it only as your doctor directs.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
          <span className="t-display !text-[34px] !leading-9 text-forest">{ranged && <span className="t-body-s mr-1 text-muted">from</span>}{inr(price)}</span>
          {p.mrp > price && <span className="t-body pb-1 text-muted"><span className="sr-only">MRP </span><span className="line-through">{inr(p.mrp)}</span></span>}
          {save > 0 && !p.rx && <span className="t-btn-s mb-1 rounded-md bg-mint-100 px-2 py-0.5 text-green-700">You save {inr(save)}</span>}
          {unit && <span className="t-caption mb-1.5 text-muted">{unit.label}</span>}
        </div>
        <p className="t-caption -mt-2 text-muted">{seller ? `${seller.name} price · MRP ${inr(p.mrp)} inclusive of all taxes` : ranged ? `MRP ${inr(p.mrp)} inclusive of all taxes · nearby prices ${inr(Math.min(...prices))}–${inr(Math.max(...prices))}, the pharmacy is picked at checkout` : `MRP ${inr(p.mrp)} inclusive of all taxes`}</p>

        <div className="flex items-center gap-3 rounded-2xl bg-forest p-3 text-white">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name={shops.length ? "bolt" : "info"} size={20} fill={shops.length > 0} /></span>
          <span className="min-w-0 flex-1">
            <span className="t-title block">{seller ? `Delivery in ${etaLabel(seller.eta)}` : shops.length ? `Available at ${shops.length} ${shops.length === 1 ? "pharmacy" : "pharmacies"} near you` : closedShops.length ? "Stocked nearby, store closed now" : "Not in stock nearby right now"}</span>
            <span className="t-caption block text-mint-200">{seller ? `Sold by ${seller.name} · your chosen pharmacy` : shops.length ? `Fastest in ${etaLabel(shops[0].eta)} · Express in ${shops[0].eta} min at checkout` : closedShops.length ? `${closedShops[0].name} opens ${closedShops[0].opens}. You can still order.` : "Ask MedMate to source it: the team confirms price and delivery time first"}</span>
          </span>
        </div>
        {cart.chosen && !here && shops.length > 0 && <p className="t-caption flex items-start gap-2 rounded-2xl border border-gold-100 bg-gold-50 p-3 text-gold-ink"><Icon name="info" size={16} className="mt-px shrink-0" />{cart.ph.name}, your chosen pharmacy, doesn’t stock this. You can still add it and take a second pickup or switch pharmacy at checkout.</p>}
        {(shops.length > 0 || closedShops.length > 0) && (
          <div className="rounded-2xl border border-mint-200">
            <p className="t-eyebrow px-3.5 pt-3 text-green-700">Where to get it</p>
            <div className="divide-y divide-line px-3.5">
              {shopList.map((ph) => <StockRow key={ph.id} ph={ph} p={p} units={units} mine={seller?.id === ph.id} best={cheapestShop?.id === ph.id} fastest={shops.length > 1 && shops[0].id === ph.id} />)}
            </div>
            {shopList.length < shopTotal && (
              <button type="button" onClick={() => setAllShops(true)} className="t-btn-s flex min-h-11 w-full items-center gap-1 px-3.5 text-green">
                Show all {shopTotal} pharmacies<Icon name="chev-d" size={16} />
              </button>
            )}
            <p className="t-caption border-t border-line px-3.5 py-2.5 text-muted">Prices are each pharmacy’s own, at or below MRP. A {inr(HANDLING)} handling fee applies to every order.</p>
          </div>
        )}

        {variants.length > 1 && (
          <div className="flex flex-col gap-2">
            <p className="t-eyebrow text-green-700">Pack size</p>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
              {variants.map((v) => {
                const per = perUnit(priceAt(v, seller), packUnits(v, v.id === p.id ? d ?? undefined : undefined));
                return (
                  <Link key={v.id} href={`/product/${v.id}`} replace aria-current={v.id === p.id ? "page" : undefined} className={`press flex min-h-11 shrink-0 flex-col rounded-xl border px-3 py-2 ${v.id === p.id ? "border-green bg-mint-50" : "border-line-2 bg-surface"}`}>
                    <span className="t-title">{packLabel(v.name)}</span>
                    <span className="t-caption text-ink-2">{inr(priceAt(v, seller))}</span>
                    {per && <span className="t-micro text-muted">{per.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {tiles.length > 0 && (
          <div className="flex gap-2">
            {tiles.map(([ic, k, v]) => (
              <div key={k} className="flex min-w-0 flex-1 flex-col gap-1 rounded-2xl border border-mint-200 bg-mint-50 p-3">
                <Icon name={ic} size={20} className="text-green-700" />
                <span className="t-caption text-muted">{k}</span>
                <span className="t-title line-clamp-2 first-letter:uppercase">{v}</span>
              </div>
            ))}
          </div>
        )}

        {p.rx && (
          <div className="flex items-start gap-3 rounded-2xl border border-gold-100 bg-gold-50 p-3">
            <IconTile name="rx-doc" tone="white" />
            <div className="flex-1">
              <p className="t-title">{app.rx?.status === "verified" ? "Prescription on file" : app.rx ? "Prescription under review" : "Prescription required"}</p>
              <p className="t-caption text-ink-2">{app.rx ? `#${app.rx.id} will be used for this order. A pharmacist verifies it before dispatch.` : "Upload your prescription at checkout, or place the order and talk to a registered doctor. The doctor decides independently whether a prescription is right for you."}</p>
              {!app.rx && <Link href="/upload-rx" className="t-btn-s -mb-2 flex min-h-11 items-center gap-1 text-green">Upload prescription<Icon name="chev-r" size={16} /></Link>}
            </div>
          </div>
        )}
      </section>

      {coupons.length > 0 && (
        <section className="no-scrollbar mt-2 flex gap-2.5 overflow-x-auto bg-surface px-4 py-3.5" aria-label="Offers">
          {coupons.map((c) => {
            const ok = couponTap.eligible(c.code) || app.coupon === c.code;
            return (
              <button key={c.code} type="button" aria-pressed={app.coupon === c.code} aria-disabled={!ok} onClick={() => couponTap.tap(c.code)} className={`press flex max-w-[280px] shrink-0 items-center gap-2.5 rounded-2xl border border-dashed py-2 pl-2.5 pr-3.5 text-left ${ok ? "border-gold bg-gold-50" : "border-line-2 bg-surface-2"}`}>
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${app.coupon === c.code ? "bg-green text-white" : ok ? "bg-gold text-forest" : "bg-surface-3 text-muted"}`}><Icon name={app.coupon === c.code ? "check" : "tag"} size={16} /></span>
                <span className="min-w-0"><span className="t-btn-s block">{c.desc}</span><span className={`t-caption line-clamp-2 ${ok ? "text-gold-ink" : "text-muted"}`}>{c.code} · {couponTap.caption(c.code)}</span></span>
              </button>
            );
          })}
        </section>
      )}

      {tabs.length > 1 && (
        <div className="no-scrollbar sticky top-0 z-30 mt-2 flex gap-6 overflow-x-auto border-b border-line bg-surface px-4" role="tablist" aria-label="Medicine information">
          {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => jump(k)} className={`t-title min-h-11 shrink-0 border-b-2 pb-2.5 pt-3 ${tab === k ? "border-forest text-forest" : "border-transparent text-muted"}`}>{l}</button>)}
        </div>
      )}

      <div className="flex flex-col gap-2 pt-2">
        <section className="bg-surface p-4">
          <div className="mb-1"><SectionTitle icon="rx-doc">Product details</SectionTitle></div>
          <dl className="t-body-s divide-y divide-line">
            {facts.map(([k, v]) => <div key={k} className="flex gap-4 py-2.5"><dt className="w-32 shrink-0 text-muted">{k}</dt><dd className="min-w-0 flex-1 break-words text-right">{v}</dd></div>)}
            <div className="flex gap-4 py-2.5"><dt className="w-32 shrink-0 text-muted">Expiry</dt><dd className="flex-1 text-right">At least 6 months left at dispatch, or the pharmacy tells you first</dd></div>
          </dl>
        </section>

        {soldBy && (
          <section className="flex flex-col gap-2.5 bg-surface p-4">
            <SectionTitle icon="store">{seller ? "Sold by" : shops.length > 1 ? "Lowest price from" : "Sold by"}</SectionTitle>
            <Link href={`/pharmacy/${soldBy.id}`} className="press flex items-center gap-3 rounded-2xl border border-mint-200 bg-mint-50 p-3">
              <span className="t-btn-s flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold">{soldBy.initials}</span>
              <span className="min-w-0 flex-1">
                <span className="t-title flex items-center gap-1"><span className="truncate">{soldBy.name}</span><Icon name="shield" size={16} className="shrink-0 text-green" /></span>
                <span className="t-caption block text-ink-2">Drug licence {soldBy.licence}</span>
                <span className="t-caption block text-ink-2">Pharmacist {soldBy.pharmacist.name} · Reg. {soldBy.pharmacist.reg}</span>
                <span className="t-caption block text-muted">{soldBy.area} · {soldBy.hours}</span>
              </span>
              <Icon name="chev-r" size={16} className="shrink-0 text-faint" />
            </Link>
            <p className="t-caption text-muted">The registered pharmacist checks every order{p.rx ? " and your prescription" : ""} before it leaves the store. Pharmacy details are sample listings until the store joins MedMate.</p>
          </section>
        )}

        {substitutes.length > 0 && (
          <section className="flex flex-col gap-2 bg-surface p-4">
            <SectionTitle icon="refill">Same salt, other brands</SectionTitle>
            <p className="t-caption text-muted">Same composition ({saltOf(p)}). Ask your doctor or the pharmacist before switching brands.</p>
            <div className="divide-y divide-line">
              {substitutes.map(({ x, u, at, per }) => {
                // Compare per unit when both packs say how much is inside; otherwise per pack.
                const comparable = per && unit && u?.unit === units?.unit;
                const diffPct = comparable ? Math.round(((per.value - unit.value) / unit.value) * 100) : 0;
                const diff = at - price;
                return (
                  <Link key={x.id} href={`/product/${x.id}`} className="flex min-h-11 items-center gap-3 py-2.5">
                    <span className="art-bg flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={x} scale={0.42} className="size-full" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="t-title block truncate">{x.name}</span>
                      <span className="t-caption block truncate text-muted">{[x.brand, u?.label, x.rx ? "Rx" : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="t-title block">{inr(at)}</span>
                      {comparable ? (
                        <span className={`t-micro block ${diffPct < 0 ? "text-green-700" : "text-muted"}`}>{per.label}{diffPct ? ` · ${Math.abs(diffPct)}% ${diffPct < 0 ? "less" : "more"}` : " · same"}</span>
                      ) : diff !== 0 && <span className={`t-micro block ${diff < 0 ? "text-green-700" : "text-muted"}`}>{diff < 0 ? `${inr(-diff)} less a pack` : `${inr(diff)} more a pack`}</span>}
                    </span>
                    <Icon name="chev-r" size={16} className="shrink-0 text-faint" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {loading ? <Loading /> : mono ? <Monograph d={mono} name={p.name} /> : (
          <section className="flex flex-col gap-2 bg-surface p-4">
            <SectionTitle icon="pill">How to use and safety</SectionTitle>
            <p className="t-body-s text-ink-2">{usageCopy(p)}</p>
            <p className="t-caption text-muted">{failed ? "Full medicine information could not load. Check your connection and reopen this page." : `Full medicine information for ${p.name} is being added.`} Ask the pharmacist on your order or your doctor if you are unsure.</p>
          </section>
        )}

        <section className="flex flex-col gap-2.5 bg-surface p-4">
          <SectionTitle icon="shield">Returns and refunds</SectionTitle>
          <ul className="t-body-s flex flex-col gap-1.5 text-ink-2">
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-green" />Cancel at no charge until the pharmacy starts packing.</li>
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-green" />Full refund if an item is out of stock or the pharmacist cannot dispense it.</li>
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-green" />Check the seal, batch and expiry when the order reaches you. If something is wrong, tell us from Help.</li>
          </ul>
          <div className="flex flex-wrap gap-x-4">
            <Link href="/legal/payments" className="t-btn-s flex min-h-11 items-center gap-1 text-green">Payments and refunds policy<Icon name="chev-r" size={16} /></Link>
            <Link href="/help" className="t-btn-s flex min-h-11 items-center gap-1 text-green">Help<Icon name="chev-r" size={16} /></Link>
          </div>
        </section>

        {similar.length > 0 && (
          <section id="similar" className="flex scroll-mt-4 flex-col gap-3 bg-surface py-4 pl-4">
            <div className="pr-4"><SectionHeader a="Similar" b="products" href={`/category/${p.cat}`} /></div>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{similar.map((x) => <ProductCard key={x.id} p={x} />)}</div>
          </section>
        )}
        <div className="mx-4 flex items-start gap-2 rounded-xl border border-line bg-mint-50 p-3">
          <Icon name="steth" size={16} className="mt-0.5 shrink-0 text-green-700" />
          <p className="t-caption text-ink-2">Information here is for reference and does not replace your doctor’s or pharmacist’s advice. Consult your doctor before starting, stopping or switching any medicine. In an emergency call 112.</p>
        </div>
      </div>

      <div className="h-28" />
      <div className="fixed bottom-0 left-1/2 z-40 flex w-full max-w-[430px] -translate-x-1/2 items-center gap-3 rounded-t-3xl border-t border-line bg-surface px-4 pb-6 pt-3 shadow-sh3">
        {qty > 0 ? (
          <>
            <span className="flex h-[52px] w-[124px] shrink-0 items-center justify-between rounded-xl bg-mint-100 px-1 text-forest">
              <button type="button" aria-label={`Remove one ${p.name}`} className="press flex size-11 items-center justify-center rounded-lg bg-surface shadow-sh1" onClick={() => app.dec(p.id)}><Icon name="minus" size={20} /></button>
              <span className="t-amount" aria-live="polite" aria-label={`${qty} in cart`}>{qty}</span>
              <button type="button" aria-label={`Add one more ${p.name}`} className="press flex size-11 items-center justify-center rounded-lg bg-forest text-white" onClick={() => app.add(p.id)}><Icon name="plus" size={20} /></button>
            </span>
            <Btn size={52} block chevron href="/cart">View cart · {inr(cart.subtotal)}</Btn>
          </>
        ) : unavailable ? (
          <>
            <div className="shrink-0" aria-disabled="true"><p className="t-title text-muted">Not in stock</p><p className="t-caption text-muted">nearby right now</p></div>
            <Btn size={52} block href={`/request-medicine?product=${p.id}`} className="!whitespace-normal text-center">Request MedMate to get it</Btn>
          </>
        ) : (
          <>
            <div className="shrink-0"><p className="t-amount">{ranged && <span className="t-micro mr-0.5 text-muted">from</span>}{inr(price)}</p>{p.mrp > price && <p className="t-caption text-muted">MRP <span className="line-through">{inr(p.mrp)}</span></p>}</div>
            <Btn size={52} block icon="bag" onClick={add}>Add to cart</Btn>
          </>
        )}
      </div>

      {sheet && (
        <Sheet onClose={() => setSheet(false)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Prescription needed</h3><button type="button" aria-label="Close" className="-mr-2 flex size-11 items-center justify-center" onClick={() => setSheet(false)}><Icon name="x" /></button></div>
          <p className="t-body-s text-muted">{p.name} can be dispensed only against a valid prescription. It is in your cart; choose how you will provide one.</p>
          <OptionCard on={choice === "upload"} icon="rx-up" title="Upload a prescription" sub="Photo or PDF · a pharmacist checks it before dispatch" onClick={() => setChoice("upload")} />
          <OptionCard on={choice === "consult"} icon="steth" title="Need a consultation? Talk to a registered doctor" sub="Place the order first and a doctor calls you. The doctor decides independently whether a prescription is appropriate." onClick={() => setChoice("consult")} />
          <div className="mt-1 flex gap-3">
            <Btn variant="secondary" block onClick={() => { app.remove(p.id); setSheet(false); app.notify(`${p.name} removed`); }}>Remove item</Btn>
            {choice === "upload" ? <Btn block href="/upload-rx">Continue</Btn> : <Btn block onClick={() => { app.set({ rxLater: true }); setSheet(false); app.notify("A doctor will call after you order"); }}>Continue</Btn>}
          </div>
        </Sheet>
      )}
    </main>
  );
}

export default function ProductPage() {
  return <Guard guest><ProductScreen /></Guard>;
}
