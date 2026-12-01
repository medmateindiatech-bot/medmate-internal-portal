"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, ProductArt, ProductCard, ProductTile, SectionHeader } from "@/components/ui";
import { CARE, SEASON, otcPick, type CareStore } from "@/lib/care";
import { COUPONS } from "@/lib/data";

/** Coupon tickets (style A). Real codes from data.ts; never on prescription medicines. */
export function OfferTickets() {
  return (
    <section className="flex flex-col gap-3">
      <div className="px-4"><SectionHeader a="Offers &" b="coupons" href="/offers" /></div>
      <div className="no-scrollbar flex gap-3 overflow-x-auto px-4">
        {Object.values(COUPONS).map((c, i) => (
          <Link key={c.code} href="/offers" className={`relative flex w-[220px] shrink-0 items-center gap-3 overflow-hidden rounded-2xl p-3.5 ${i === 0 ? "bg-forest text-white" : "border border-gold-100 bg-gold-50 text-ink"}`}>
            <span className={`t-h2 shrink-0 ${i === 0 ? "text-gold" : "text-gold-ink"}`}>{c.big}</span>
            <span className="min-w-0"><span className="t-title block truncate">{c.code}</span><span className={`t-caption line-clamp-2 block ${i === 0 ? "text-mint-200" : "text-ink-2"}`}>{c.desc}</span></span>
            <span className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-page" />
          </Link>
        ))}
      </div>
      <p className="t-caption px-4 text-muted">One coupon per order. Prescription medicines are never discounted.</p>
    </section>
  );
}

/** All six stores as tiles with a three-photo collage (style A). */
export function CareGrid() {
  return (
    <section className="flex flex-col gap-3 px-4">
      <SectionHeader a="Health" b="stores" />
      <div className="grid grid-cols-2 gap-3">
        {CARE.map((s) => (
          <Link key={s.id} href={`/care/${s.id}`} className={`flex flex-col gap-2 rounded-2xl p-3 ${s.tint}`}>
            <span className={`t-title ${s.accent}`}>{s.name}</span>
            <span className="grid grid-cols-3 gap-1">
              {otcPick(s.ids).slice(0, 3).map((p) => <span key={p.id} className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-surface p-1"><ProductArt p={p} className="size-full" /></span>)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** The season block: tabs over a 2×2 grid of large tiles, so it reads differently from the rails around it. */
export function SeasonBlock() {
  const [t, setT] = useState(0);
  return (
    <section className="flex flex-col gap-3">
      <div className="px-4">
        <p className="t-eyebrow text-[var(--acc-blue)]">Seasonal picks</p>
        <h2 className="t-h1">{SEASON.title}</h2>
        <p className="t-caption text-ink-2">{SEASON.sub}</p>
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Seasonal picks">
        {SEASON.tabs.map((x, i) => <button key={x.name} type="button" role="tab" aria-selected={t === i} onClick={() => setT(i)} className={`t-body h-10 shrink-0 rounded-full px-3.5 ${t === i ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{x.name}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3 px-4">{otcPick(SEASON.tabs[t].ids).slice(0, 4).map((p) => <ProductTile key={p.id} p={p} />)}</div>
    </section>
  );
}

/** One store as a white card: its tint only on the header, then a 3-column grid (style C). */
export function CareBlock({ s }: { s: CareStore }) {
  return (
    <section className="mx-4 flex flex-col gap-3 overflow-hidden rounded-3xl border border-line bg-surface pb-3">
      <div className={`flex items-center gap-3 px-3 py-3 ${s.tint}`}>
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface ${s.accent}`}><Icon name={s.icon} size={20} /></span>
        <span className="min-w-0 flex-1"><span className={`t-h3 block ${s.accent}`}>{s.name}</span><span className="t-caption block text-ink-2">{s.sub}</span></span>
        <Link href={`/care/${s.id}`} className={`t-btn-s flex min-h-11 shrink-0 items-center ${s.accent}`}>See all</Link>
      </div>
      <div className="grid grid-cols-3 gap-2 px-3">{otcPick(s.ids).slice(0, 6).map((p) => <ProductCard key={p.id} p={p} fluid />)}</div>
    </section>
  );
}

/** Big "care corner" cards (style B). */
export function CareCorners({ stores, title = ["More", "care corners"] }: { stores: CareStore[]; title?: [string, string] }) {
  return (
    <section className="flex flex-col gap-3 px-4">
      <SectionHeader a={title[0]} b={title[1]} />
      {stores.map((s) => {
        const ps = otcPick(s.ids).slice(0, 2);
        return (
          <Link key={s.id} href={`/care/${s.id}`} className={`flex items-center gap-3 overflow-hidden rounded-2xl p-4 ${s.tint}`}>
            <span className="min-w-0 flex-1">
              <span className={`t-h3 block ${s.accent}`}>{s.name}</span>
              <span className="t-caption mt-0.5 block text-ink-2">{s.sub}</span>
              <span className={`t-btn-s mt-2 inline-flex items-center gap-1 ${s.accent}`}>Shop now<Icon name="chev-r" size={14} /></span>
            </span>
            <span className="relative flex h-20 w-28 shrink-0">
              {ps.map((p, i) => <span key={p.id} className={`absolute top-0 flex size-20 items-center justify-center overflow-hidden rounded-2xl bg-surface p-2 shadow-sh1 ${i ? "right-0 rotate-6" : "left-0 -rotate-6"}`}><ProductArt p={p} className="size-full" /></span>)}
            </span>
          </Link>
        );
      })}
    </section>
  );
}
