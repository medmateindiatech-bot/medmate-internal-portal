"use client";

import { useState } from "react";
import { BottomChrome, BrandHeader, Guard, ProductCard } from "@/components/ui";
import { CATEGORIES, NEW_ARRIVALS, plural, product, type Product } from "@/lib/data";

/** "New on MedMate": the ad slot's landing page. Over-the-counter products only. */
function NewArrivals() {
  const items = NEW_ARRIVALS.map((id) => product(id)).filter((p): p is Product => !!p && !p.rx);
  const cats = CATEGORIES.filter((c) => items.some((p) => p.cat === c.id));
  const [cat, setCat] = useState<string | null>(null);
  const shown = cat ? items.filter((p) => p.cat === cat) : items;
  return (
    <main className="flex flex-1 flex-col gap-4">
      <BrandHeader title="New arrivals">
        <p className="t-hero mt-5">New on <span className="text-gold">MedMate</span></p>
        <p className="t-body-s mt-1 text-mint-200">{plural(items.length, "product")} just added from brands you know · delivered by licensed pharmacies near you</p>
      </BrandHeader>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filter by category">
        {[{ id: null as string | null, name: "All" }, ...cats.map((c) => ({ id: c.id as string | null, name: c.name }))].map((c) => (
          <button key={c.name} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)} className={`t-body h-11 shrink-0 rounded-full px-3.5 ${cat === c.id ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{c.name}</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 px-4">
        {shown.map((p) => <ProductCard key={p.id} p={p} fluid />)}
      </div>
      <p className="t-caption px-4 text-muted">Prices are each pharmacy’s own, at or below MRP. A ₹5 handling fee applies to every order.</p>
      <BottomChrome />
    </main>
  );
}

export default function Page() {
  return <Guard guest><NewArrivals /></Guard>;
}
