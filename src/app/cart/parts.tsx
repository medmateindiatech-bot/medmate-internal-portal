"use client";

import Link from "next/link";
import { useState } from "react";
import { AddControl, Icon, ProductArt } from "@/components/ui";
import { inr, type Product } from "@/lib/data";
import { RX_STATUS, type Rx } from "@/lib/store";

/** Comfortable hit area for small text links: 44px tall without changing how they look. */
export const HIT = "-my-2.5 inline-flex min-h-11 items-center";

export function Card({ title, right, children, className = "", id }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`mx-4 flex scroll-mt-4 flex-col gap-3 rounded-2xl border border-mint-200 bg-surface p-4 ${className}`}>
      {title && <div className="flex items-center gap-2"><h2 className="t-h3 flex-1">{title}</h2>{right}</div>}
      {children}
    </section>
  );
}

/** Prescription state of one line: covered by the current prescription (and how far its check has got) or still needed. */
export function rxState(p: Product, rx: Rx | null) {
  if (!p.rx) return null;
  if (rx && rx.meds.includes(p.id)) {
    const s = RX_STATUS[rx.status];
    return { text: rx.status === "verified" ? "Prescription verified" : rx.status === "rejected" ? "Prescription not accepted" : "Prescription under review", icon: s.icon, cls: s.cls, needed: rx.status === "rejected" };
  }
  return { text: "Prescription needed", icon: "rx-doc", cls: "bg-red-bg text-red", needed: true };
}

/** A numbered step heading for the one-page checkout. */
export function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return <span className="flex items-center gap-2"><span className="t-micro flex size-6 shrink-0 items-center justify-center rounded-full bg-forest text-gold" aria-hidden>{n}</span><span>{children}</span></span>;
}

export function Line({ p, qty, price, rx, from, offers = [] }: { p: Product; qty: number; price: number; rx: Rx | null; from?: string; offers?: { amount: number; by: string }[] }) {
  const st = rxState(p, rx);
  const off = offers.reduce((a, x) => a + x.amount, 0);
  // Prescription medicines are shown at their price only: no MRP strike-through or "% off" on them.
  const showOff = !p.rx && p.mrp > price && !off;
  const pct = showOff ? Math.round(((p.mrp - price) / p.mrp) * 100) : 0;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <Link href={`/product/${p.id}`} aria-label={`${p.name}, open details`} className="art-bg flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p} scale={0.55} className="size-full" /></Link>
      <Link href={`/product/${p.id}`} className="min-w-0 flex-1">
        <p className="t-title flex items-center gap-1.5"><span className="truncate">{p.name}</span>{p.rx && <span className="t-micro shrink-0 rounded-md bg-red-bg px-1.5 text-red">Rx</span>}</p>
        <p className="t-caption truncate text-muted">{p.sub}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5">
          <span className="t-title">{inr(price * qty - off)}</span>
          {off > 0 && <span className="t-caption text-muted line-through">{inr(price * qty)}</span>}
          {showOff && <span className="t-caption text-muted line-through">{inr(p.mrp * qty)}</span>}
          {showOff && <span className="t-micro text-green-700">{pct}% off</span>}
          {qty > 1 && <span className="t-caption text-muted">· {inr(price)} each</span>}
        </p>
        {from && <p className="t-caption truncate text-muted">From {from}</p>}
        {offers.map((x) => <span key={x.by} className={`t-micro mr-1 mt-0.5 inline-block rounded-md px-1.5 ${x.by === "MedMate" ? "bg-gold-50 text-gold-ink" : "bg-mint-100 text-green-700"}`}>{x.by} offer: {inr(x.amount)} off</span>)}
        {p.rx && <span className="t-micro mt-0.5 inline-block rounded-md bg-surface-2 px-1.5 text-ink-2">No offers on prescription medicines</span>}
      </Link>
      <AddControl p={p} wide />
      {st && (
        <span className="flex basis-full items-center gap-2 pl-[68px]">
          <span className={`t-micro inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${st.cls}`}><Icon name={st.icon} size={12} />{st.text}</span>
          {st.needed && <a href="#rx" className={`t-btn-s text-green ${HIT}`}>Add prescription</a>}
        </span>
      )}
    </div>
  );
}

export function BillRow({ icon, k, sub, v, was, tone }: { icon: string; k: React.ReactNode; sub?: string; v: string; was?: string; tone?: string }) {
  return (
    <div className="flex items-start gap-2 text-ink-2">
      <Icon name={icon} size={16} className="mt-0.5 shrink-0 text-muted" />
      <span className="min-w-0 flex-1">{k}{sub && <span className="t-caption block text-muted">{sub}</span>}</span>
      {was && <span className="text-muted line-through">{was}</span>}
      <span className={`shrink-0 ${tone ?? "text-ink"}`}>{v}</span>
    </div>
  );
}

/** Collapsible "what does this mean" block. */
export function Explain({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="t-btn-s flex min-h-11 w-full items-center gap-1.5 text-green">
        <Icon name="info" size={16} />
        <span className="flex-1 text-left">{label}</span>
        <Icon name="chev-d" size={16} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="t-caption flex flex-col gap-2 rounded-xl bg-mint-50 p-3 text-ink-2">{children}</div>}
    </div>
  );
}

const hr = (h: number) => (h % 12 || 12);
const ap = (h: number) => (h < 12 || h === 24 ? "am" : "pm");
/** "6–8 pm", "10 am–12 pm" */
const win = (h: number) => (ap(h) === ap(h + 2) ? `${hr(h)}–${hr(h + 2)} ${ap(h)}` : `${hr(h)} ${ap(h)}–${hr(h + 2)} ${ap(h + 2)}`);

/** Two-hour delivery windows between 8 am and 10 pm, today and tomorrow, starting at least 90 minutes from now. */
export function slots(now = new Date()) {
  const out: string[] = [];
  for (const day of [0, 1]) {
    for (let h = 8; h < 22; h += 2) {
      const start = new Date(now);
      start.setDate(now.getDate() + day);
      start.setHours(h, 0, 0, 0);
      if (start.getTime() - now.getTime() >= 90 * 60000) out.push(`${day ? "Tomorrow" : "Today"}, ${win(h)}`);
    }
  }
  return out.slice(0, 8);
}
