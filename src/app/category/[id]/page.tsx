"use client";

import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BottomChrome, Btn, Guard, Icon, ProductArt, ProductLine, ProductTile, Radio, Sheet } from "@/components/ui";
import { etaLabel, CATEGORIES, PRODUCTS, off, type Product } from "@/lib/data";
import { useCart } from "@/lib/store";
import { readParams, writeParams } from "../../search/url";

const FILTERS = [["all", "All"], ["otc", "No prescription"], ["rx", "Prescription"], ["deals", "15% off and more"]] as const;
type F = (typeof FILTERS)[number][0];
const PRICES = [["any", "Any price"], ["u100", "Under ₹100"], ["100-300", "₹100–₹300"], ["o300", "Over ₹300"]] as const;
type P = (typeof PRICES)[number][0];
const SORTS = ["Relevance", "Price: low to high", "Price: high to low", "Biggest discount (no-prescription items)", "Name: A to Z"];
/** A prescription medicine never counts as a deal, so it never sorts or filters as one. */
const dealOff = (p: Product) => (p.rx ? 0 : off(p));
const passF = (p: Product, f: F) => f === "all" || (f === "otc" ? !p.rx : f === "rx" ? !!p.rx : dealOff(p) >= 15);
const passP = (price: number, r: P) => r === "any" || (r === "u100" ? price < 100 : r === "100-300" ? price >= 100 && price <= 300 : price > 300);
/** Pads a small chip's hit area to 44px without changing how it looks. */
const HIT = "relative after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']";
/** Grid and list layout marks, drawn in the same 24-grid line style as the app icons (the icon set has none for this). */
const LAYOUT_ICON = {
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  list: '<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
};
const LayoutIcon = ({ name }: { name: keyof typeof LAYOUT_ICON }) => (
  <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" dangerouslySetInnerHTML={{ __html: LAYOUT_ICON[name] }} />
);

function CategoryScreen() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const cart = useCart();
  const rail = useRef<HTMLDivElement>(null);
  const [f, setF] = useState<F>("all");
  const [range, setRange] = useState<P>("any");
  const [sort, setSort] = useState(0);
  const [brand, setBrand] = useState<string | null>(null);
  const [grid, setGrid] = useState(true);
  const [limit, setLimit] = useState(20);
  const [sheet, setSheet] = useState<"sort" | "brands" | null>(null);
  const cat = CATEGORIES.find((c) => c.id === id);
  useEffect(() => { setF("all"); setRange("any"); setBrand(null); setLimit(20); rail.current?.querySelector("[data-on=true]")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [id]);
  useEffect(() => setLimit(20), [f, range, sort, brand]);
  // Back to this screen brings back the filters, sort and layout: they live in the address (replaced, not pushed).
  const fromUrl = useRef(false);
  useEffect(() => {
    const p = readParams();
    const pf = p.get("f");
    const pr = p.get("price");
    const ps = Number(p.get("sort"));
    if (FILTERS.some(([k]) => k === pf)) setF(pf as F);
    if (PRICES.some(([k]) => k === pr)) setRange(pr as P);
    if (Number.isInteger(ps) && ps > 0 && ps < SORTS.length) setSort(ps);
    if (p.get("brand")) setBrand(p.get("brand")!.slice(0, 60));
    if (p.get("view") === "list") setGrid(false);
    fromUrl.current = true;
  }, []);
  useEffect(() => {
    if (!fromUrl.current) return;
    const t = setTimeout(() => writeParams({ f, price: range, sort, brand, view: grid ? null : "list" }, { f: "all", price: "any", sort: 0 }), 50);
    return () => clearTimeout(t);
  }, [f, range, sort, brand, grid, id]);
  if (!cat) notFound();

  // Filters and sort use the price the tiles show (the standard MedMate price).
  const at = (p: Product) => p.price;
  const all = PRODUCTS.filter((p) => p.cat === cat.id);
  const byBrand = (p: Product) => !brand || p.brand === brand;
  // Every count answers "how many would I see if I tapped this", given the other filters already on.
  const fCount = (k: F) => all.filter((p) => passF(p, k) && passP(at(p), range) && byBrand(p)).length;
  const pCount = (k: P) => all.filter((p) => passF(p, f) && passP(at(p), k) && byBrand(p)).length;
  const counts: Record<string, number> = {};
  all.filter((p) => passF(p, f) && passP(at(p), range)).forEach((p) => { if (p.brand) counts[p.brand] = (counts[p.brand] ?? 0) + 1; });
  const allBrands = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([b]) => b);
  const brands = allBrands.slice(0, 6);
  if (brand && !brands.includes(brand)) brands.unshift(brand);
  let items = all.filter((p) => passF(p, f) && passP(at(p), range) && byBrand(p));
  // Relevance: photos first, then over-the-counter before prescription, so no Rx item leads the page.
  if (sort === 0) items = [...items].sort((a, b) => Number(!!b.img) - Number(!!a.img) || Number(!!a.rx) - Number(!!b.rx));
  if (sort === 1) items = [...items].sort((a, b) => at(a) - at(b));
  if (sort === 2) items = [...items].sort((a, b) => at(b) - at(a));
  if (sort === 3) items = [...items].sort((a, b) => dealOff(b) - dealOff(a));
  if (sort === 4) items = [...items].sort((a, b) => a.name.localeCompare(b.name));
  const active = (f !== "all" ? 1 : 0) + (range !== "any" ? 1 : 0) + (brand ? 1 : 0);
  const clear = () => { setF("all"); setRange("any"); setBrand(null); };
  const otc = all.filter((p) => !p.rx).length;
  const rxN = all.length - otc;
  const brandCount = new Set(all.map((p) => p.brand).filter(Boolean)).size;
  const rxShown = items.some((p) => p.rx);

  return (
    <main className="flex flex-1 flex-col bg-page">
      <section className="brand-zone relative overflow-hidden rounded-b-3xl px-4 pb-5 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
          <span className="flex-1" />
          <Link href="/search" aria-label="Search all medicines" className="press flex size-11 items-center justify-center rounded-full bg-white/10"><Icon name="search" size={20} /></Link>
        </div>
        <div className="mt-4 flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <p className="t-eyebrow text-gold">Category</p>
            <h1 className="t-display !text-[30px] !leading-9 break-words">{cat.name}</h1>
            <p className="t-body-s text-mint-200">{all.length} products · {brandCount} {brandCount === 1 ? "brand" : "brands"}</p>
            <p className="t-caption text-mint-200">{otc} without prescription{rxN ? ` · ${rxN} need a prescription` : ""}</p>
            <p className="t-caption mt-1 flex items-start gap-1 text-white"><Icon name="bolt" size={12} fill className="text-gold shrink-0 mt-0.5" /><span className="min-w-0">{cart.chosen ? `${cart.ph.name} · ${etaLabel(cart.ph.eta)}` : "Choose the pharmacy at checkout"}</span></p>
          </div>
          <span className="art-bg flex size-[84px] shrink-0 rotate-6 rounded-3xl p-2 shadow-sh3"><ProductArt p={cat.product} scale={0.75} className="size-full" /></span>
        </div>
      </section>

      <nav ref={rail} aria-label="Categories" className="no-scrollbar flex gap-3 overflow-x-auto px-4 py-4">
        {CATEGORIES.map((c) => {
          const on = c.id === cat.id;
          return (
            <Link key={c.id} href={`/category/${c.id}`} replace data-on={on} aria-current={on ? "page" : undefined} className="press flex w-16 shrink-0 flex-col items-center gap-1.5">
              <span className={`art-bg flex size-16 items-center justify-center overflow-hidden rounded-2xl p-2 ${on ? "ring-2 ring-forest ring-offset-2 ring-offset-mint-50" : "border border-mint-200"}`}><ProductArt p={c.product} scale={0.55} className="size-full" /></span>
              <span className={`t-caption text-center leading-tight ${on ? "font-bold text-forest" : "text-ink-2"}`}>{c.name}</span>
            </Link>
          );
        })}
      </nav>

      <div className="sticky top-0 z-30 flex flex-col gap-2.5 border-y border-line bg-surface py-2.5">
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filters">
          <button type="button" aria-haspopup="dialog" onClick={() => setSheet("sort")} className={`t-body ${HIT} flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 ${sort ? "bg-mint-100 text-green-700" : "border border-line-2"}`}><Icon name="refill" size={14} />{sort ? SORTS[sort].replace(" (no-prescription items)", "") : "Sort"}<Icon name="chev-d" size={14} /></button>
          {FILTERS.map(([k, l]) => {
            const n = fCount(k);
            return <button key={k} type="button" aria-pressed={f === k} disabled={n === 0 && f !== k} onClick={() => setF(k)} className={`t-body ${HIT} h-8 shrink-0 rounded-full px-3 disabled:opacity-40 ${f === k ? "bg-forest text-white" : "border border-line-2 text-ink-2"}`}>{l} <span className={f === k ? "text-mint-200" : "text-muted"}>{n}</span></button>;
          })}
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="group" aria-label="Price">
          {PRICES.map(([k, l]) => {
            const n = pCount(k);
            return <button key={k} type="button" aria-pressed={range === k} disabled={n === 0 && range !== k} onClick={() => setRange(k)} className={`t-caption ${HIT} h-8 shrink-0 rounded-full px-3 disabled:opacity-40 ${range === k ? "bg-mint-100 font-bold text-green-700" : "bg-surface-2 text-ink-2"}`}>{l}{k !== "any" && <span className="text-muted"> {n}</span>}</button>;
          })}
        </div>
        {allBrands.length > 1 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="group" aria-label="Brands">
            <span className="t-caption flex h-8 shrink-0 items-center text-muted">Brands</span>
            {brands.map((b) => <button key={b} type="button" aria-pressed={brand === b} onClick={() => setBrand(brand === b ? null : b)} className={`t-caption ${HIT} flex h-8 max-w-[180px] shrink-0 items-center gap-1 rounded-full px-3 ${brand === b ? "bg-gold text-forest" : "bg-surface-2 text-ink-2"}`}><span className="truncate">{b}</span> <span className="opacity-70">{counts[b] ?? 0}</span>{brand === b && <Icon name="x" size={12} />}</button>)}
            {allBrands.length > brands.length && <button type="button" aria-haspopup="dialog" onClick={() => setSheet("brands")} className={`t-caption ${HIT} flex h-8 shrink-0 items-center gap-1 rounded-full border border-line-2 px-3 font-bold text-green`}>All {allBrands.length}<Icon name="chev-d" size={12} /></button>}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <p className="t-caption flex-1 text-muted" aria-live="polite"><b className="text-ink">{items.length}</b> {items.length === 1 ? "product" : "products"}{brand ? ` from ${brand}` : ""}</p>
        {active > 0 && <button type="button" onClick={clear} className="t-btn-s flex min-h-11 items-center px-1 text-green">Clear {active > 1 ? `${active} filters` : "filter"}</button>}
        <div className="flex rounded-lg bg-surface-3 p-0.5" role="group" aria-label="Layout">
          {([[true, "grid", "Grid view"], [false, "list", "List view"]] as const).map(([g, ic, l]) => (
            <button key={l} type="button" aria-label={l} aria-pressed={grid === g} onClick={() => setGrid(g)} className={`relative flex size-9 items-center justify-center rounded-md after:absolute after:-inset-1 after:content-[''] ${grid === g ? "bg-surface text-forest shadow-sh1" : "text-muted"}`}><LayoutIcon name={ic} /></button>
          ))}
        </div>
      </div>
      {rxShown && (f === "rx" || items.every((p) => p.rx)) && (
        <p className="t-caption mx-4 mb-1 mt-1 flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-ink-2">
          <span className="t-micro shrink-0 rounded-md bg-red-bg px-1.5 text-red">Rx</span>
          Prescription medicines are dispensed only against a valid prescription checked by the pharmacist. Upload it at checkout, or talk to a registered doctor after you order.
        </p>
      )}

      {items.length === 0 ? (
        <div className="mx-4 mt-2 flex flex-col items-center gap-3 rounded-2xl border border-mint-200 bg-surface px-6 py-10 text-center">
          <span className="art-bg flex size-20 items-center justify-center rounded-full text-green"><Icon name="search" size={32} /></span>
          <p className="t-title">Nothing matches these filters</p>
          <p className="t-body-s text-muted">There {all.length === 1 ? "is" : "are"} {all.length} {all.length === 1 ? "product" : "products"} in {cat.name}. Remove a filter to see more.</p>
          <Btn variant="secondary" onClick={clear}>Clear filters</Btn>
          <Link href="/search" className="t-btn-s flex min-h-11 items-center gap-1 text-green">Search all medicines<Icon name="chev-r" size={16} /></Link>
        </div>
      ) : grid ? (
        <div className="grid grid-cols-2 gap-3 px-4 pt-2">{items.slice(0, limit).map((p) => <ProductTile key={p.id} p={p} />)}</div>
      ) : (
        <div className="mx-4 mt-2 divide-y divide-line rounded-2xl border border-mint-200 bg-surface px-4">{items.slice(0, limit).map((p) => <ProductLine key={p.id} p={p} />)}</div>
      )}
      {items.length > limit && <button type="button" onClick={() => setLimit(limit + 20)} className="t-btn-s mx-auto mt-4 flex h-11 items-center gap-1 rounded-full border border-line-2 bg-surface px-4 text-green">Show {Math.min(20, items.length - limit)} more of {items.length - limit}<Icon name="chev-d" size={14} /></button>}
      {items.length > 0 && <p className="t-caption px-4 pt-4 text-center text-muted">Standard prices shown; each pharmacy’s own price is confirmed at checkout. MRP is inclusive of all taxes.</p>}

      {sheet === "sort" && (
        <Sheet onClose={() => setSheet(null)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Sort {cat.name}</h3><button type="button" aria-label="Close" className="-mr-2 flex size-11 items-center justify-center" onClick={() => setSheet(null)}><Icon name="x" /></button></div>
          <div role="radiogroup" aria-label="Sort products" className="-mt-1 flex flex-col">
            {SORTS.map((l, i) => (
              <button key={l} type="button" role="radio" aria-checked={sort === i} onClick={() => { setSort(i); setSheet(null); }} className="press t-body flex min-h-12 items-center gap-3 border-b border-line text-left last:border-0">
                <span className="flex-1">{l}</span><Radio on={sort === i} />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === "brands" && (
        <Sheet onClose={() => setSheet(null)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Brands in {cat.name}</h3><button type="button" aria-label="Close" className="-mr-2 flex size-11 items-center justify-center" onClick={() => setSheet(null)}><Icon name="x" /></button></div>
          <div role="radiogroup" aria-label="Brand" className="-mx-1 -mt-1 flex max-h-[55vh] flex-col overflow-y-auto px-1">
            {[null, ...allBrands].map((b) => (
              <button key={b ?? "all"} type="button" role="radio" aria-checked={brand === b} onClick={() => { setBrand(b); setSheet(null); }} className="press t-body flex min-h-12 items-center gap-3 border-b border-line text-left last:border-0">
                <span className="min-w-0 flex-1 truncate">{b ?? "All brands"}</span>
                <span className="t-caption text-muted">{b ? counts[b] : Object.values(counts).reduce((a, n) => a + n, 0)}</span>
                <Radio on={brand === b} />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      <BottomChrome />
    </main>
  );
}

export default function Category() {
  return <Guard guest><CategoryScreen /></Guard>;
}
