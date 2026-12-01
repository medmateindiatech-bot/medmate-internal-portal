"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Btn, Guard, Icon, ProductArt } from "@/components/ui";
import { SPEEDS, inr, pharmacy, plural, product, viaList } from "@/lib/data";
import { orderItems, orderLate, orderNames, orderStage, stageTime, useApp, useBack, type Order, type Rx } from "@/lib/store";
import { BillSheet, CancelModal, HelpSheet, PAY, STAGE, fmtWhen, rxBadge, rxFor, useReorder } from "./parts";

type Tab = "active" | "delivered" | "cancelled" | "all";

function OrderCard({ o, stage, late, rx, onReorder, onCancel, onBill, onHelp }: { o: Order; stage: number; late: boolean; rx: Rx[]; onReorder: () => void; onCancel: () => void; onBill: () => void; onHelp: () => void }) {
  const ph = pharmacy(o.phId);
  const vias = viaList(o.via);
  const cancelled = o.status === "cancelled";
  const canCancel = !cancelled && stage < 1;
  const r = rxFor(o, rx);
  // Waiting on a prescription that has already been sent in: nothing for the customer to do but wait.
  const reviewing = !!o.rxPending && r?.status === "pending";
  const live = !cancelled && stage < 3;
  const items = o.lines.map((l) => product(l.id)).filter(Boolean);
  const badge = rxBadge(o, rx);
  const deliveredAt = stage === 3 ? stageTime(o, 3) : null;
  return (
    <article className={`overflow-hidden rounded-3xl bg-surface shadow-sh1 ${live ? "border-[1.5px] border-green" : "border border-mint-200"}`} aria-label={`Order ${o.id}`}>
      {live && (
        <Link href={`/track/${o.id}`} className="flex flex-col gap-2 bg-forest px-4 py-3 text-white">
          <span className="flex items-center gap-2"><span className="size-2 animate-pulse rounded-full bg-gold" /><span className="t-title flex-1">{reviewing ? "Prescription under review" : o.rxPending ? (r?.status === "rejected" ? "Prescription not accepted" : "Prescription needed") : late ? "Taking longer than usual" : STAGE[stage]}</span><span className="t-btn-s flex items-center gap-0.5 text-gold">Track<Icon name="chev-r" size={14} /></span></span>
          <span className="flex gap-1.5" aria-hidden>{STAGE.map((_, i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= stage ? "bg-gold" : "bg-white/20"}`} />)}</span>
          <span className="t-caption text-mint-200">{o.rxPending ? (reviewing ? "The pharmacy packs it once the prescription is verified" : r?.status === "rejected" ? "Upload a prescription, or cancel before packing at no charge" : "Verify by a doctor call or upload a prescription") : late ? "Sorry for the wait. Get help or call the pharmacy from tracking." : stage === 2 ? (o.rider?.name ? `${o.rider.name} is on the way` : "Your rider is on the way") : stage === 1 ? `${ph.name} is packing your medicines` : "Waiting for the pharmacy to confirm"}</span>
        </Link>
      )}
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="t-title flex size-11 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-forest">{ph.initials}</span>
          <div className="min-w-0 flex-1">
            <p className="t-title truncate">{ph.name}{vias.length ? ` + ${vias.length} more` : ""}</p>
            <p className="t-caption text-muted">#{o.id} · {fmtWhen(o.at)}</p>
          </div>
          {cancelled ? <span className="t-micro rounded-md bg-surface-2 px-2 py-0.5 text-ink-2">Cancelled</span> : !live && <span className="t-micro flex items-center gap-1 rounded-md bg-mint-100 px-2 py-0.5 text-green-700"><Icon name="check" size={12} />Delivered</span>}
        </div>
        {items.length === 0 ? <p className="t-caption text-muted">These items are no longer listed in the catalogue.</p> : <div className="flex items-center gap-2">
          {items.slice(0, 3).map((p) => <span key={p!.id} className="art-bg relative flex size-12 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p!} scale={0.45} className="size-full" /></span>)}
          {items.length > 3 && <span className="t-btn-s flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-ink-2" aria-label={`${items.length - 3} more items`}>+{items.length - 3}</span>}
          <p className="t-caption line-clamp-2 min-w-0 flex-1 pl-1 text-ink-2">{orderNames(o)}</p>
        </div>}

        {(badge || deliveredAt || cancelled) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {badge && <span className={`t-micro flex items-center gap-1 rounded-md px-2 py-0.5 ${badge.cls}`}><Icon name={badge.icon} size={12} />{badge.label}</span>}
            {deliveredAt && <span className="t-caption text-muted">Delivered {fmtWhen(deliveredAt)}</span>}
          </div>
        )}
        {cancelled && (
          <p className="t-caption rounded-xl bg-surface-2 p-2.5 text-ink-2">
            Cancelled {fmtWhen(o.cancelledAt ?? o.at)}. {o.pay === "cod" ? "Nothing was charged." : "Any amount paid is refunded to the original method."}{o.walletUsed ? ` ${inr(o.walletUsed)} went back to your MedMate Money.` : ""}
          </p>
        )}

        <div className="border-t border-dashed border-line-2" />
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="t-total">{inr(o.total)}{cancelled && <span className="t-caption ml-1.5 text-muted">not charged</span>}</p>
            <p className="t-caption truncate text-muted">{plural(orderItems(o), "item")} · {PAY[o.pay] ?? o.pay} · {SPEEDS[o.speed].label}</p>
          </div>
          {canCancel && <button type="button" onClick={onHelp} className="t-btn-s flex min-h-11 items-center gap-1 px-1 text-green" aria-label={`Help with order ${o.id}`}><Icon name="help" size={16} />Help</button>}
          <button type="button" onClick={onBill} className="t-btn-s flex min-h-11 items-center gap-1 px-1 text-green" aria-label={`View bill for order ${o.id}`}><Icon name="rx-doc" size={16} />Bill</button>
        </div>
        <div className="flex gap-2">
          {canCancel ? <Btn size={48} block variant="secondary" onClick={onCancel}>Cancel</Btn> : <Btn size={48} block variant="secondary" icon="help" onClick={onHelp}>Help</Btn>}
          {live ? (o.rxPending && !reviewing ? (r?.status === "rejected" && r.kind === "e" ? <Btn size={48} block icon="rx-up" href={`/upload-rx?order=${o.id}`}>Upload Rx</Btn> : <Btn size={48} block icon="phone" href={`/consult/${o.id}`}>Verify Rx</Btn>) : <Btn size={48} block chevron href={`/track/${o.id}`}>Track</Btn>) : <Btn size={48} block icon="refill" onClick={onReorder}>Reorder</Btn>}
        </div>
        {!live && <Link href={`/track/${o.id}`} className="t-btn-s -my-1 flex min-h-11 items-center justify-center gap-0.5 text-ink-2">Order details<Icon name="chev-r" size={14} /></Link>}
      </div>
    </article>
  );
}

const monthOf = (t: number) => new Date(t).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

function OrdersScreen() {
  const app = useApp();
  const back = useBack("/home");
  const [tab, setTab] = useState<Tab>("active");
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [bill, setBill] = useState<Order | null>(null);
  const [help, setHelp] = useState<Order | null>(null);
  const [cancel, setCancel] = useState<Order | null>(null);
  const { reorder, modal } = useReorder();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);
  // Open on Active only when there is something active; otherwise start on everything.
  const [picked, setPicked] = useState(false);
  const orders = app.orders;
  const groups = useMemo(() => {
    const active = orders.filter((o) => o.status !== "cancelled" && orderStage(o, now) < 3);
    const delivered = orders.filter((o) => o.status !== "cancelled" && orderStage(o, now) >= 3);
    const cancelled = orders.filter((o) => o.status === "cancelled");
    return { active, delivered, cancelled, all: orders };
  }, [orders, now]);
  const current: Tab = picked ? tab : groups.active.length ? "active" : "all";
  const term = q.trim().toLowerCase();
  const list = groups[current].filter((o) => !term || o.id.toLowerCase().includes(term) || orderNames(o).toLowerCase().includes(term) || pharmacy(o.phId).name.toLowerCase().includes(term));
  const spent = groups.delivered.reduce((a, o) => a + o.total, 0);
  const choose = (t: Tab) => { setPicked(true); setTab(t); };
  const TABS: [Tab, string][] = [["active", "Active"], ["delivered", "Delivered"], ["cancelled", "Cancelled"], ["all", "All"]];

  // Month headers on the list, newest first.
  const sections: [string, Order[]][] = [];
  [...list].sort((a, b) => b.at - a.at).forEach((o) => {
    const m = monthOf(o.at);
    const last = sections[sections.length - 1];
    if (last && last[0] === m) last[1].push(o); else sections.push([m, [o]]);
  });

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-12 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">My orders</h1>
          <Link href="/help" className="t-btn-s flex min-h-11 items-center rounded-lg border border-white/30 px-3">Help</Link>
        </div>
        <div className="mt-5 flex divide-x divide-white/15 text-center">
          {[[String(orders.length), "Orders"], [String(groups.active.length), "Active"], [inr(spent), "Spent on delivered"]].map(([a, b]) => (
            <div key={b} className="min-w-0 flex-1 px-1"><p className="t-hero truncate text-gold">{a}</p><p className="t-caption text-mint-200">{b}</p></div>
          ))}
        </div>
      </section>

      <div className="-mt-10 px-4">
        <div className="flex h-14 rounded-2xl bg-surface p-1 shadow-sh2" role="tablist" aria-label="Filter orders">
          {TABS.map(([k, l]) => {
            const on = current === k;
            return (
              <button key={k} type="button" role="tab" aria-selected={on} onClick={() => choose(k)} className={`flex min-w-0 flex-1 flex-col items-center justify-center rounded-xl transition-colors duration-200 ${on ? "bg-forest text-white" : "text-ink-2"}`}>
                <span className="t-btn-s truncate">{l}</span>
                <span className={`t-micro ${on ? "text-gold" : "text-muted"}`}>{groups[k].length}</span>
              </button>
            );
          })}
        </div>
      </div>

      {orders.length > 3 && (
        <label className="mx-4 flex h-12 items-center gap-2 rounded-xl border border-line-2 bg-surface px-3 focus-within:border-green">
          <Icon name="search" size={16} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search medicine, pharmacy or order ID" aria-label="Search orders" className="t-body min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
          {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="flex size-11 items-center justify-center text-muted"><Icon name="x" size={16} /></button>}
        </label>
      )}

      {list.length === 0 ? (
        <div className="mx-4 flex flex-col items-center gap-3 rounded-3xl border border-mint-200 bg-surface px-6 py-10 text-center">
          <span className="art-bg flex size-24 items-center justify-center rounded-full text-green"><Icon name={term ? "search" : current === "active" ? "scooter" : current === "cancelled" ? "x" : "bag"} size={40} /></span>
          <h2 className="t-h2">{term ? "No matching orders" : orders.length === 0 ? "No orders yet" : current === "active" ? "No active order" : current === "delivered" ? "Nothing delivered yet" : current === "cancelled" ? "No cancelled orders" : "No orders yet"}</h2>
          <p className="text-muted">{term ? "Try a medicine name, a pharmacy or the order number." : orders.length === 0 ? "Medicines from licensed pharmacies near you. Your orders, bills and prescriptions show up here." : current === "active" ? "Orders on their way to you show up here." : current === "delivered" ? "Delivered orders show up here so you can reorder in a tap." : "Orders you cancel show up here."}</p>
          {term ? <Btn variant="secondary" onClick={() => setQ("")}>Clear search</Btn> : <Btn href="/home" chevron>Order medicines</Btn>}
          {!term && current !== "all" && orders.length > 0 && <button type="button" className="t-btn-s min-h-11 text-green" onClick={() => choose("all")}>See all orders</button>}
        </div>
      ) : (
        sections.map(([m, os]) => (
          <section key={m} className="flex flex-col gap-3 px-4" aria-label={m}>
            <p className="t-eyebrow px-1 text-green-700">{m}</p>
            {os.map((o) => <OrderCard key={o.id} o={o} rx={app.rxs} stage={orderStage(o, now)} late={orderLate(o, now)} onCancel={() => setCancel(o)} onReorder={() => reorder(o)} onBill={() => setBill(o)} onHelp={() => setHelp(o)} />)}
          </section>
        ))
      )}

      {orders.length > 0 && (
        <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0" />Every order is packed by a licensed pharmacy and checked by its registered pharmacist. Orders can be cancelled at no charge until packing starts.</p>
      )}

      {bill && <BillSheet o={bill} onClose={() => setBill(null)} />}
      {help && <HelpSheet o={help} onClose={() => setHelp(null)} />}
      {cancel && <CancelModal o={cancel} onClose={() => setCancel(null)} />}
      {modal}
    </main>
  );
}

export default function Orders() {
  return <Guard><OrdersScreen /></Guard>;
}
