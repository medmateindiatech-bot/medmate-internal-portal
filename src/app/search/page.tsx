"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { VoiceSearch } from "@/components/voice";
import { BottomChrome, Btn, Guard, Icon, ProductArt, ProductCard, ProductLine, Radio, SectionHeader, Sheet } from "@/components/ui";
import { CATEGORIES, PRODUCTS, off, type Product } from "@/lib/data";
import { search } from "@/lib/search";
import { useCart } from "@/lib/store";
import { readParams, writeParams } from "./url";

// Everyday words first: people search by what is wrong, not only by brand. No prescription-only brands here.
const POPULAR = ["Fever", "Dolo 650", "Cold and cough", "Acidity", "Pain relief", "Vitamin", "Diabetes", "Allergy"];
/** Salt names people read off the pack. Over-the-counter salts only. */
const SALTS = ["Paracetamol", "Cetirizine", "Vitamin D3", "Zinc"];
const FILTERS = [["all", "All"], ["otc", "No prescription"], ["rx", "Prescription"], ["deals", "15% off and more"]] as const;
type F = (typeof FILTERS)[number][0];
/** Discounts are only ever surfaced for over-the-counter items: a prescription medicine never counts as a deal. */
const dealOff = (p: Product) => (p.rx ? 0 : off(p));
const passes = (p: Product, f: F) => f === "all" || (f === "otc" ? !p.rx : f === "rx" ? !!p.rx : dealOff(p) >= 15);
/** Pads a small chip's hit area to 44px without changing how it looks. */
const HIT = "relative after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']";
const SORTS = ["Relevance", "Price: low to high", "Price: high to low", "Biggest discount (no-prescription items)"];
const TRENDING = ["ab73", "ab78", "ab62", "DRS003256", "ab80", "ab1"];
const RECENT_KEY = "medmate-recent-searches";
const loadRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { return []; } };
const saveRecent = (list: string[]) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8))); } catch { /* storage blocked */ } };

function SearchScreen() {
  const router = useRouter();
  const cart = useCart();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [f, setF] = useState<F>("all");
  const [sortOpen, setSortOpen] = useState(false);
  const [sort, setSort] = useState(0);
  const [limit, setLimit] = useState(20);
  const [recent, setRecent] = useState<string[]>([]);
  const fromUrl = useRef(false);
  // Links such as /search?q=dolo open with the search filled in; Back to this screen brings back the query, filter and sort.
  // The keyboard opens only on an empty search, so returning to results doesn't cover them.
  useEffect(() => {
    const p = readParams();
    const v = (p.get("q") ?? "").slice(0, 80);
    const pf = p.get("f");
    const ps = Number(p.get("sort"));
    if (v) setQ(v);
    if (FILTERS.some(([k]) => k === pf)) setF(pf as F);
    if (Number.isInteger(ps) && ps > 0 && ps < SORTS.length) setSort(ps);
    if (!v) input.current?.focus();
    setRecent(loadRecent());
    fromUrl.current = true;
  }, []);
  // Keep the address in step, replacing the entry rather than adding one per keystroke.
  useEffect(() => {
    if (!fromUrl.current) return;
    const id = setTimeout(() => writeParams({ q: q.trim() ? q : null, f, sort }, { f: "all", sort: 0 }), 250);
    return () => clearTimeout(id);
  }, [q, f, sort]);
  useEffect(() => setLimit(20), [q, f, sort]);
  // Remember a search once the customer has settled on it (a pause after typing, with results on screen).
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) return;
    const id = setTimeout(() => {
      if (!search(t).hits.length) return;
      setRecent((r) => { const next = [t, ...r.filter((x) => x.toLowerCase() !== t.toLowerCase())]; saveRecent(next); return next.slice(0, 8); });
    }, 1500);
    return () => clearTimeout(id);
  }, [q]);
  const clearRecent = () => { setRecent([]); saveRecent([]); };
  const dropRecent = (x: string) => setRecent((r) => { const next = r.filter((y) => y !== x); saveRecent(next); return next; });
  const remember = (t: string) => { if (t.length < 2) return; setRecent((r) => { const next = [t, ...r.filter((x) => x.toLowerCase() !== t.toLowerCase())]; saveRecent(next); return next.slice(0, 8); }); };

  const term = q.trim().toLowerCase();
  // Typo-tolerant, symptom-aware search with the exact brand match pinned first (see lib/search.ts).
  const found = term ? search(term) : null;
  const base = found?.hits ?? [];
  const counts = Object.fromEntries(FILTERS.map(([k]) => [k, base.filter((p) => passes(p, k)).length])) as Record<F, number>;
  let hits = base.filter((p) => passes(p, f));
  if (sort === 1) hits = [...hits].sort((a, b) => a.price - b.price);
  if (sort === 2) hits = [...hits].sort((a, b) => b.price - a.price);
  if (sort === 3) hits = [...hits].sort((a, b) => dealOff(b) - dealOff(a));
  const cats = found?.cats ?? [];
  const everyday = found?.everyday ?? false;
  // Typeahead: the names most likely meant, as one-tap chips above the results while the query is still short.
  const suggest = term.length >= 2 && term.length <= 12 && found ? [...new Set(found.hits.slice(0, 12).map((p) => p.name.replace(/\s*\([^)]*\)\s*$/, "")))].filter((n) => n.toLowerCase() !== term).slice(0, 5) : [];
  // Salt search: when the query names a salt, say how many brands carry it so the customer can compare.
  const saltHits = term.length >= 4 ? hits.filter((p) => p.comp.toLowerCase().includes(term)) : [];
  const saltName = saltHits.length > 1 ? saltHits[0].comp.split(/[ (·+&]/)[0] : null;
  const rxCount = hits.filter((p) => p.rx).length;
  const trending = TRENDING.map((id) => PRODUCTS.find((p) => p.id === id)!).filter((p) => p && !p.rx);

  return (
    <main className="flex flex-1 flex-col bg-page">
      <header className="brand-zone sticky top-0 z-30 flex flex-col gap-3 rounded-b-3xl px-4 pb-4 pt-4 text-white">
        <h1 className="sr-only">Search medicines</h1>
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press -ml-0.5 flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-surface px-3.5 text-ink shadow-sh2">
            <Icon name="search" size={18} />
            <input ref={input} type="search" enterKeyHint="search" aria-label="Search medicines, brands, salts or uses" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { remember(q.trim()); input.current?.blur(); } }} placeholder="Search medicines, salts, uses" className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" />
            {q ? <button type="button" aria-label="Clear search" className="-mr-2 flex size-11 shrink-0 items-center justify-center" onClick={() => { setQ(""); input.current?.focus(); }}><Icon name="x" size={18} className="text-muted" /></button> : <VoiceSearch onText={setQ} onDone={(t) => remember(t)} />}
          </label>
          <Link href="/upload-rx" aria-label="Upload prescription" className="press flex size-11 shrink-0 items-center justify-center rounded-xl bg-gold text-forest"><Icon name="rx-up" /></Link>
        </div>
        {term && (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={f === k} disabled={k !== "all" && counts[k] === 0} onClick={() => setF(k)} className={`t-body ${HIT} h-9 shrink-0 rounded-full px-3 disabled:opacity-50 ${f === k ? "bg-gold text-forest" : "bg-white/10 text-white"}`}>{l} <span className="opacity-70">{counts[k]}</span></button>)}
          </div>
        )}
      </header>

      {!term ? (
        <div className="flex flex-col gap-6 py-5">
          {recent.length > 0 && (
            <section className="flex flex-col gap-3 px-4">
              <div className="flex items-center"><h2 className="t-h3 flex-1">Recent <span className="text-green">searches</span></h2><button type="button" className="t-btn-s -mr-2 min-h-11 px-2 text-muted" onClick={clearRecent}>Clear all</button></div>
              <div className="flex flex-wrap gap-2">
                {recent.map((s) => (
                  <span key={s} className="flex h-9 items-center rounded-full border border-line bg-surface">
                    <button type="button" onClick={() => setQ(s)} className={`press t-body ${HIT} flex h-9 items-center gap-1.5 pl-3.5 pr-1`}><Icon name="clock" size={14} className="text-muted" />{s}</button>
                    <button type="button" aria-label={`Remove ${s} from recent searches`} onClick={() => dropRecent(s)} className={`${HIT} flex h-9 w-8 items-center justify-center text-muted`}><Icon name="x" size={14} /></button>
                  </span>
                ))}
              </div>
            </section>
          )}
          <section className="flex flex-col gap-3 px-4">
            <SectionHeader a="Popular" b="searches" />
            <div className="flex flex-wrap gap-2">
              {POPULAR.map((s) => <button key={s} type="button" onClick={() => setQ(s)} className={`press t-body ${HIT} flex h-9 items-center gap-1.5 rounded-full border border-mint-200 bg-surface px-3.5`}><Icon name="search" size={14} className="text-green-700" />{s}</button>)}
            </div>
          </section>
          <section className="flex flex-col gap-3 px-4">
            <div><h2 className="t-h3">Search by <span className="text-green">salt</span></h2><p className="t-caption text-muted">Type the ingredient printed on the pack to see every brand that has it.</p></div>
            <div className="flex flex-wrap gap-2">
              {SALTS.map((s) => <button key={s} type="button" onClick={() => setQ(s)} className={`press t-body ${HIT} flex h-9 items-center gap-1.5 rounded-full border border-mint-200 bg-surface px-3.5`}><Icon name="flask" size={14} className="text-green-700" />{s}</button>)}
            </div>
          </section>
          <section className="flex flex-col gap-3">
            <div className="px-4"><SectionHeader a="Browse by" b="category" /></div>
            <div className="no-scrollbar flex gap-3.5 overflow-x-auto px-4">
              {CATEGORIES.slice(0, 12).map((c) => (
                <Link key={c.id} href={`/category/${c.id}`} className="press flex w-[68px] shrink-0 flex-col items-center gap-1.5">
                  <span className="art-bg flex size-[68px] items-center justify-center overflow-hidden rounded-full border border-mint-200 p-2.5"><ProductArt p={c.product} scale={0.6} className="size-full" /></span>
                  <span className="t-caption text-center leading-tight">{c.name}</span>
                </Link>
              ))}
            </div>
          </section>
          <section className="flex flex-col gap-3 pl-4">
            <div className="pr-4"><SectionHeader a="Trending" b="near you" /></div>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pr-4">{trending.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          </section>
          <Link href="/upload-rx" className="press mx-4 flex items-center gap-3 rounded-2xl bg-forest p-4 text-white">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name="rx-up" size={24} /></span>
            <span className="flex-1"><span className="t-title block">Have a prescription?</span><span className="t-caption text-mint-200">Upload it and a nearby pharmacy sends a quote.</span></span>
            <Icon name="chev-r" size={18} className="text-gold" />
          </Link>
        </div>
      ) : hits.length === 0 ? (
        <div className="mx-4 mt-5 flex flex-col items-center gap-3 rounded-3xl border border-mint-200 bg-surface px-6 py-10 text-center">
          <span className="art-bg flex size-24 items-center justify-center rounded-full text-green"><Icon name="search" size={40} /></span>
          <h2 className="t-h2 break-words">No results for “{q.trim()}”</h2>
          {f !== "all" ? (
            <>
              <p className="text-muted">{base.length} {base.length === 1 ? "result matches" : "results match"} your search, but none with the “{FILTERS.find(([k]) => k === f)?.[1]}” filter on.</p>
              <Btn variant="secondary" onClick={() => setF("all")}>Show all results</Btn>
            </>
          ) : everyday || cats.length > 0 ? (
            <>
              <p className="text-muted">Try one of these, or search by the medicine or salt name.</p>
              <div className="flex flex-wrap justify-center gap-2">{(cats.length ? cats : CATEGORIES.slice(0, 6)).map((c) => <Link key={c.id} href={`/category/${c.id}`} className={`t-body ${HIT} flex h-9 items-center gap-1.5 rounded-full bg-forest px-3.5 text-white`}>{c.name}<Icon name="chev-r" size={14} className="text-gold" /></Link>)}</div>
              <button type="button" className="t-btn-s min-h-11 text-green" onClick={() => { setQ(""); setF("all"); input.current?.focus(); }}>Try a different search</button>
            </>
          ) : (
            <>
              <p className="text-muted">Check the spelling, or try the salt name on the pack. Still can’t find it? Ask MedMate to source it: the team checks with pharmacies and distributors and confirms the price and delivery time first.</p>
              <div className="flex flex-wrap justify-center gap-2">{POPULAR.slice(0, 4).map((s) => <button key={s} type="button" onClick={() => setQ(s)} className="press t-body relative flex h-9 after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] items-center gap-1.5 rounded-full border border-mint-200 bg-surface px-3.5"><Icon name="search" size={14} className="text-green-700" />{s}</button>)}</div>
              <Btn href={`/request-medicine?q=${encodeURIComponent(q.trim())}`} icon="search">Request MedMate to get it</Btn>
              <Btn variant="secondary" href="/upload-rx" icon="rx-up">Upload prescription</Btn>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 py-4">
          {cats.length > 0 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
              {cats.map((c) => <Link key={c.id} href={`/category/${c.id}`} className="t-body flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-forest px-3.5 text-white">{c.name}<Icon name="chev-r" size={14} className="text-gold" /></Link>)}
            </div>
          )}
          {found?.interpreted && <p className="t-caption px-4 text-ink-2">Showing results for <b className="text-ink">{found.interpreted}</b>. Check the spelling if this is not what you meant.</p>}
          {saltName && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-ink-2"><Icon name="flask" size={16} className="text-green-700 shrink-0" /><span className="min-w-0"><span><b className="text-ink">{saltHits.length} brands</b> contain {saltName}. Strength and pack size differ, so compare on each product page and ask your pharmacist before switching.</span></span></p>}
          {suggest.length > 0 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
              {suggest.map((s) => <button key={s} type="button" onClick={() => setQ(s)} className="press t-body flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-mint-200 bg-surface px-3.5"><Icon name="search" size={14} className="text-green-700" />{s}</button>)}
            </div>
          )}
          <div className="flex items-center gap-2 px-4">
            <p className="t-caption flex-1 text-muted" aria-live="polite"><b className="text-ink">{hits.length}</b> {hits.length === 1 ? "result" : "results"} · {cart.chosen ? `prices at ${cart.ph.name} shown on each product` : "pharmacy picked at checkout"}</p>
            <button type="button" aria-haspopup="dialog" onClick={() => setSortOpen(true)} className={`t-btn-s ${HIT} flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 ${sort ? "bg-mint-100 text-green-700" : "border border-line-2 bg-surface"}`}><Icon name="refill" size={14} />{sort ? SORTS[sort].replace(" (no-prescription items)", "") : "Sort"}<Icon name="chev-d" size={14} /></button>
          </div>
          {rxCount > 0 && f !== "otc" && <p className="t-caption mx-4 flex items-start gap-2 text-ink-2"><span className="t-micro shrink-0 rounded-md bg-red-bg px-1.5 text-red">Rx</span>{rxCount === hits.length ? "These need" : `${rxCount} of these need`} a valid prescription. Upload it at checkout or talk to a registered doctor after you order.</p>}
          <div className="mx-4 divide-y divide-line rounded-2xl border border-mint-200 bg-surface px-4">
            {hits.slice(0, limit).map((p) => <ProductLine key={p.id} p={p} />)}
          </div>
          {hits.length > limit && <button type="button" onClick={() => setLimit(limit + 20)} className="t-btn-s mx-auto flex h-11 items-center gap-1 rounded-full border border-line-2 bg-surface px-4 text-green">Show {Math.min(20, hits.length - limit)} more of {hits.length - limit}<Icon name="chev-d" size={14} /></button>}
          <p className="t-caption px-4 pt-1 text-center text-muted">Can’t find it, or not in stock nearby? <Link href={`/request-medicine?q=${encodeURIComponent(q.trim())}`} className="font-bold text-green">Request MedMate to get it</Link>, or <Link href="/upload-rx" className="font-bold text-green">upload a prescription</Link>.</p>
        </div>
      )}
      {sortOpen && (
        <Sheet onClose={() => setSortOpen(false)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Sort results</h3><button type="button" aria-label="Close" className="-mr-2 flex size-11 items-center justify-center" onClick={() => setSortOpen(false)}><Icon name="x" /></button></div>
          <div role="radiogroup" aria-label="Sort results" className="-mt-1 flex flex-col">
            {SORTS.map((l, i) => (
              <button key={l} type="button" role="radio" aria-checked={sort === i} onClick={() => { setSort(i); setSortOpen(false); }} className="press t-body flex min-h-12 items-center gap-3 border-b border-line text-left last:border-0">
                <span className="flex-1">{l}</span><Radio on={sort === i} />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      <BottomChrome />
    </main>
  );
}

export default function Search() {
  return <Guard guest><SearchScreen /></Guard>;
}
