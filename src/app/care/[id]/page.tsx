"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BottomChrome, BrandHeader, Btn, EmptyState, Guard, Icon, ProductCard } from "@/components/ui";
import { CARE, careProducts, careStore } from "@/lib/care";
import { plural } from "@/lib/data";

const SORTS = [["best", "Recommended"], ["low", "Price: low to high"], ["high", "Price: high to low"]] as const;

/** One health store: its products (over-the-counter only), sortable, with links to the other stores. */
function CareStorePage() {
  const { id } = useParams<{ id: string }>();
  const s = careStore(id);
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("best");
  if (!s)
    return (
      <main className="flex flex-1 flex-col">
        <EmptyState icon="store" title="Store not found" text="This health store may have moved. Browse all stores from Home.">
          <Btn href="/home">Back to Home</Btn>
        </EmptyState>
      </main>
    );
  let list = careProducts(s);
  if (sort === "low") list = [...list].sort((a, b) => a.price - b.price);
  if (sort === "high") list = [...list].sort((a, b) => b.price - a.price);
  return (
    <main className="flex flex-1 flex-col gap-4">
      <BrandHeader title={s.name}>
        <p className="t-hero mt-5">{s.name}</p>
        <p className="t-body-s mt-1 text-mint-200">{s.sub} · {plural(list.length, "product")}</p>
      </BrandHeader>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="group" aria-label="Sort">
        {SORTS.map(([k, l]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} className={`t-body h-10 shrink-0 rounded-full px-3.5 ${sort === k ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{l}</button>)}
      </div>
      <div className="grid grid-cols-3 gap-2 px-4">{list.map((p) => <ProductCard key={p.id} p={p} fluid />)}</div>
      <p className="t-caption flex items-start gap-2 px-4 text-muted"><Icon name="info" size={14} className="mt-px shrink-0" />Products for everyday care. For a medicine your doctor prescribed, search by name or upload the prescription.</p>
      <section className="flex flex-col gap-2 px-4">
        <p className="t-eyebrow text-muted">Other health stores</p>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {CARE.filter((x) => x.id !== s.id).map((x) => <Link key={x.id} href={`/care/${x.id}`} className={`t-btn-s flex h-10 shrink-0 items-center rounded-full px-3.5 ${x.tint} ${x.accent}`}>{x.name}</Link>)}
        </div>
      </section>
      <BottomChrome />
    </main>
  );
}

export default function Page() {
  return <Guard guest><CareStorePage /></Guard>;
}
