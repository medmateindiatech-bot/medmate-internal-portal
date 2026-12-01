"use client";

import { RateOrder } from "@/components/rate";
import { ReturnCard } from "@/components/return";
import { ASSISTANT_ENABLED } from "@/lib/assistant";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, Guard, Icon, ProductArt } from "@/components/ui";
import type { Stop } from "@/components/track-map";
import { SPEEDS, inr, pharmacy, plural, product, speedEta, viaList, type Pharmacy } from "@/lib/data";
import { prettyPhone, SUPPORT_PHONE, telHref } from "@/lib/contact";
import { STAGES, orderItems, orderLate, orderStage, rideProgress, rxNextStep, stageTime, useAddress, useApp, useBack } from "@/lib/store";
import { OrderIssue, ParcelCards } from "./alerts";
import { BillSheet, CancelModal, HelpSheet, PAY, fmtWhen, rxBadge, useReorder } from "@/app/orders/parts";

const TrackMap = dynamic(() => import("@/components/track-map"), { ssr: false, loading: () => <div className="art-bg size-full" /> });

/** [title, what is happening, icon, short label], from the shared stage map. */
const STEPS = STAGES.map((x) => [x.title, x.sub, x.icon, x.short] as const);
const STEP_SR = { done: "done", now: "current step", todo: "to do" } as const;

function TrackScreen() {
  const { id } = useParams<{ id: string }>();
  const back = useBack("/orders");
  const app = useApp();
  const [now, setNow] = useState(() => Date.now());
  const [fit, setFit] = useState(0);
  const [showSteps, setShowSteps] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const [sheet, setSheet] = useState<"bill" | "help" | "cancel" | null>(null);
  const { reorder: reorderOrder, modal } = useReorder();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const o = app.orders.find((x) => x.id === id);
  const dest = useAddress(o?.dest);
  // The rider's real position while the order is on the way (shared from the rider app), polled every 10 s.
  const [live, setLive] = useState<[number, number] | null>(null);
  const onWay = !!o && o.status !== "cancelled" && orderStage(o, now) === 2;
  useEffect(() => {
    if (!onWay) { setLive(null); return; }
    let dead = false;
    const get = () => fetch(`/api/orders/loc?id=${encodeURIComponent(id)}`, { cache: "no-store" }).then((r) => r.json()).then((d: { loc?: { lat: number; lng: number } | null }) => { if (!dead) setLive(d.loc ? [d.loc.lat, d.loc.lng] : null); }).catch(() => {});
    void get();
    const t = setInterval(get, 10000);
    return () => { dead = true; clearInterval(t); };
  }, [onWay, id]);
  if (!o) return <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"><p className="text-muted">We could not find that order.</p><Btn variant="secondary" href="/orders">See my orders</Btn></main>;

  const stage = orderStage(o, now);
  const ph = pharmacy(o.phId);
  const done = stage === 3;
  const vias = viaList(o.via);
  const prog = rideProgress(o, now);
  const mins = Math.max(1, Math.round((1 - prog) * (o.eta ?? ph.eta)));
  const stops: Stop[] = [{ at: [ph.lat, ph.lng], label: ph.initials, kind: "store" }, ...vias.map((v) => ({ at: [v.lat, v.lng] as [number, number], label: v.initials, kind: "store2" as const })), { at: [dest.lat, dest.lng], label: dest.label, kind: "home" }];
  const time = (i: number) => { const t = stageTime(o, i); return t ? fmtWhen(t).replace(/^Today, /, "") : ""; };
  const lines = o.lines.map((l) => ({ p: product(l.id), qty: l.qty, price: l.price, from: l.ph })).filter((l) => l.p);
  const cancelled = o.status === "cancelled";
  const hold = !!o.rxPending;
  const rx = app.rxOf(o.rxId);
  const reviewing = hold && rx?.status === "pending";
  const rejected = hold && rx?.status === "rejected";
  // A doctor call that ended without a prescription is not the same as an upload the pharmacist could not accept.
  const declined = rejected && rx!.kind === "e";
  const late = orderLate(o, now);
  const phTel = (ph as Pharmacy & { phone?: string }).phone;
  const headline = cancelled ? "Order cancelled" : reviewing ? (rx!.kind === "e" ? "A doctor will call you" : "Checking your prescription") : declined ? "No prescription was issued" : rejected ? "Prescription not accepted" : hold ? "Waiting for your prescription" : done ? "Delivered" : late ? "Taking longer than usual" : stage === 2 ? `Arriving in ${mins} min` : stage === 1 ? "Packing your order" : "Waiting to confirm";
  const subline = cancelled && o.cancelledBy === "medmate" && o.mmMsg?.kind === "cancel" ? o.mmMsg.text : cancelled ? `Cancelled ${new Date(o.cancelledAt ?? o.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. Nothing was charged.${o.walletUsed ? ` ${inr(o.walletUsed)} went back to your MedMate Money.` : ""}` : reviewing ? `${ph.name} is holding your order. It is packed the moment the prescription is verified. We will notify you.` : rejected ? `${rx!.note ? `${rx!.note} ` : ""}${rxNextStep(rx!)}` : hold ? `${ph.name} has your order. Your prescription medicine is packed once a prescription is verified.` : done ? `Handed over at ${dest.label}. Get well soon!` : late ? (stage === 0 ? `${ph.name} has not confirmed yet. Sorry for the wait. You can ask us for help or cancel at no charge.` : `Past the store estimate of ${speedEta(o.speed, o.eta ?? ph.eta)}. Sorry for the wait. We can check with the pharmacy and rider for you.`) : stage === 2 ? `${o.rider?.name ?? "Your rider"} is on the way to ${dest.label}` : stage === 1 ? `${ph.name} is checking and packing your medicines` : `Order placed · waiting for ${ph.name} to confirm. Usually a few minutes during store hours.`;
  const cancel = () => setSheet("cancel");
  const reorder = () => reorderOrder(o);
  const badge = rxBadge(o, rx);
  const copyId = async () => {
    try { await navigator.clipboard.writeText(o.id); app.notify(`Order number ${o.id} copied`); } catch { app.notify(`Order number: ${o.id}`); }
  };
  const estimate = speedEta(o.speed, o.eta ?? ph.eta);
  const round = "press flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-sh2";

  return (
    <main className="flex flex-1 flex-col bg-page">
      <section className="sticky top-0 isolate z-0 h-[54dvh] min-h-[340px] w-full">
        <TrackMap stops={stops} progress={cancelled ? 0 : prog} riding={!cancelled && stage === 2} live={live} fit={fit} padBottom={64} />
        <div className="pointer-events-none absolute inset-x-4 top-4 z-[1000] flex items-center gap-2">
          <button type="button" aria-label="Back" className={`${round} pointer-events-auto`} onClick={back}><Icon name="chev-l" /></button>
          <span className="t-btn-s pointer-events-auto flex h-10 min-w-0 items-center gap-1.5 rounded-full bg-surface px-3.5 shadow-sh2"><span className={`size-2 shrink-0 rounded-full ${done || cancelled ? "bg-green" : "animate-pulse bg-red"}`} /><span className="truncate">{cancelled ? "Cancelled" : done ? "Delivered" : "Live"} · #{o.id}</span></span>
          <span className="flex-1" />
          <button type="button" onClick={() => setSheet("help")} className="t-btn-s pointer-events-auto flex h-11 items-center rounded-full bg-surface px-3.5 text-green shadow-sh2">Help</button>
        </div>
        <button type="button" aria-label="Re-centre map" onClick={() => setFit(fit + 1)} className={`${round} absolute bottom-10 right-4 z-[1000] text-green-700`}><Icon name="pin" /></button>
      </section>

      <section className="relative z-10 -mt-7 flex flex-1 flex-col gap-3 rounded-t-[28px] bg-mint-50 px-4 pb-8 pt-2.5 shadow-[0_-8px_24px_rgb(20_32_26/0.12)]">
        {!cancelled && <OrderIssue o={o} />}
        {!cancelled && o.delayed && <p className="t-caption rounded-2xl border border-red bg-red-bg/40 p-3 text-ink-2">{o.mmMsg?.kind === "delay" && !o.failNote ? o.mmMsg.text : stage >= 2 ? "Your rider can’t complete this trip. We’re assigning another, and the new time shows once one accepts." : `Your order is taking longer than planned at the pharmacy. We’ll update the time shortly${stage === 0 ? ", and you can still cancel before packing starts" : ""}.`}</p>}
        {(o.mmMsg?.kind === "credit" || o.mmMsg?.kind === "parcel" || o.mmMsg?.kind === "return") && now - o.mmMsg.at < 2 * 864e5 && <p className="t-caption rounded-2xl border border-mint-200 bg-surface p-3 text-ink-2">{o.mmMsg.text}</p>}
        {!cancelled && <ParcelCards o={o} />}
        <span className="mx-auto h-1 w-10 rounded-full bg-line-2" />

        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="t-eyebrow text-green-700">{cancelled ? "Cancelled" : reviewing ? "Prescription under review" : declined ? "Doctor call done" : rejected ? "Prescription not accepted" : hold ? "Prescription needed" : STEPS[stage][0]}</p>
            <h1 className="t-display !text-[30px] !leading-9 text-forest">{headline}</h1>
            <p className="t-body-s text-ink-2">{subline}</p>
          </div>
          {stage === 2 && !late && (
            <span className="flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-forest text-white">
              <span className="t-hero leading-none text-gold">{mins}</span><span className="t-micro text-mint-200">min</span>
            </span>
          )}
        </div>

        <ol className="flex items-start rounded-2xl bg-surface p-3 shadow-sh1" aria-label="Order progress">
          {STEPS.map(([, , ic, short], i) => {
            const st = cancelled ? (i === 0 ? "done" : "todo") : i < stage || done ? "done" : i === stage ? "now" : "todo";
            return (
              <li key={short} aria-current={st === "now" ? "step" : undefined} className={`flex items-start ${i ? "flex-1" : ""}`}>
                {i > 0 && <span aria-hidden className={`mt-[17px] h-1 flex-1 rounded-full ${i <= stage && !cancelled ? "bg-forest" : "bg-line"}`} />}
                <span className="flex w-[62px] flex-col items-center gap-1">
                  <span aria-hidden className={`flex size-10 items-center justify-center rounded-full ${st === "done" ? "bg-forest text-gold" : st === "now" ? "bg-gold text-forest ring-4 ring-gold-100" : "bg-surface-3 text-faint"}`}><Icon name={st === "done" ? "check" : ic} size={16} /></span>
                  <span className={`t-micro text-center ${st === "todo" ? "text-muted" : "text-ink"}`}>{short}<span className="sr-only">, {STEP_SR[st]}</span></span>
                </span>
              </li>
            );
          })}
        </ol>

        {!cancelled && !done && stage >= 1 && o.code && (
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-ink"><Icon name="shield" size={20} /></span>
            <div className="min-w-0 flex-1"><p className="t-title">Delivery code</p><p className="t-caption text-muted">Tell it to the rider only when your order is in your hands.</p></div>
            <span className="t-h2 tracking-[0.2em] text-forest" aria-label={`Delivery code ${o.code.split("").join(" ")}`}>{o.code}</span>
          </div>
        )}
        {done && !cancelled && <RateOrder o={o} />}
        {done && !cancelled && <ReturnCard o={o} />}

        {!cancelled && hold && (reviewing ? (
          <div className="anim-rise flex items-center gap-3 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name={rx!.kind === "e" ? "phone" : "rx-doc"} size={24} /></span>
            <div className="min-w-0 flex-1"><p className="t-title">{rx!.kind === "e" ? "Doctor call requested" : "Prescription sent"}</p><p className="t-caption text-ink-2">{rx!.kind === "e" ? "Usually within 15 minutes, 8 AM to 11 PM. Keep your phone nearby." : "A pharmacist checks it, usually within 30 minutes, 8 AM to 11 PM."}</p></div>
            <span className="spinner !size-5 !border-2" />
          </div>
        ) : (
          <div className="anim-rise flex flex-col gap-2.5 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="steth" size={24} /></span>
              <div className="min-w-0 flex-1"><p className="t-title">{declined ? "What you can do now" : rejected ? "Try again" : "Verify your prescription"}</p><p className="t-caption text-ink-2">{declined ? "The doctor decided a prescription was not right for you on this call. If you already have one from your own doctor, upload it. Otherwise you can cancel the order before packing at no charge." : rejected ? "Upload a clearer copy of your prescription, or ask for a doctor call." : "Need a consultation? Talk to a registered doctor, who decides independently. Your order moves on once a prescription is verified."}</p></div>
            </div>
            {declined ? (
              <>
                <Btn variant="forest" block icon="rx-up" href={`/upload-rx?order=${o.id}`}>Upload a prescription</Btn>
                {stage < 1 && <Btn variant="secondary" block onClick={cancel}>Cancel order</Btn>}
              </>
            ) : rejected ? (
              <>
                <Btn variant="forest" block icon="rx-up" href={`/upload-rx?order=${o.id}`}>Upload a clearer copy</Btn>
                <Link href={`/consult/${o.id}`} className="t-btn-s flex min-h-11 items-center self-center text-green">Or ask for a doctor call</Link>
                {stage < 1 && <button type="button" onClick={cancel} className="t-btn-s flex min-h-11 items-center self-center text-red">Cancel order</button>}
              </>
            ) : (
              <>
                <Btn variant="forest" block icon="phone" href={`/consult/${o.id}`}>Request a doctor call</Btn>
                <Link href={`/upload-rx?order=${o.id}`} className="t-btn-s flex min-h-11 items-center self-center text-green">Or upload a prescription instead</Link>
              </>
            )}
          </div>
        ))}

        {late && !cancelled && (
          <div className="anim-rise flex flex-col gap-2.5 rounded-2xl border border-gold-100 bg-gold-50 p-3.5" role="status">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="clock" size={24} /></span>
              <div className="min-w-0 flex-1"><p className="t-title">Taking longer than usual</p><p className="t-caption text-ink-2">{stage === 0 ? `${ph.name} usually confirms within a few minutes. We can check with them for you.` : "This is past the store’s estimate. We can check with the pharmacy and rider for you."}</p></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn variant="forest" size={48} icon="help" onClick={() => setSheet("help")}>Get help</Btn>
              {phTel ? <Btn variant="secondary" size={48} icon="phone" href={`tel:+91${phTel.replace(/\D/g, "").slice(-10)}`}>Call {ph.name}</Btn> : telHref ? <Btn variant="secondary" size={48} icon="phone" href={telHref}>Call {prettyPhone(SUPPORT_PHONE)}</Btn> : null}
              {stage === 2 && o.rider?.phone && <Btn variant="secondary" size={48} icon="scooter" href={`tel:+91${o.rider.phone}`}>Call rider</Btn>}
            </div>
            {stage < 1 && <button type="button" onClick={cancel} className="t-btn-s flex min-h-11 items-center self-start text-red">Cancel at no charge</button>}
          </div>
        )}

        {cancelled || hold ? null : stage >= 2 ? (
          <div className="anim-rise flex items-center gap-3 rounded-2xl bg-forest p-3.5 text-white">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gold text-forest"><Icon name="scooter" size={24} /></span>
            <div className="min-w-0 flex-1"><p className="t-title">{o.rider?.name ? `${o.rider.name} · your delivery partner` : "Your delivery partner"}</p><p className="t-caption text-mint-200">{done ? "Delivered" : late ? "Running late" : `About ${mins} min away`}{done || o.rider?.phone ? "" : " · name and number appear once the pharmacy assigns a rider"}</p></div>
            {!done && o.rider?.phone && <a href={`tel:+91${o.rider.phone}`} aria-label="Call rider" className="press flex size-10 items-center justify-center rounded-full bg-gold text-forest"><Icon name="phone" size={18} /></a>}
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3.5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-mint-100 text-green-700"><Icon name="scooter" size={24} /></span>
            <div className="min-w-0 flex-1"><p className="t-title">{stage === 1 ? (o.rider?.name ? `${o.rider.name} is heading to the pharmacy` : "Being packed") : `Waiting for ${ph.name} to confirm`}</p><p className="t-caption text-muted">{stage === 1 ? (o.rider?.name ? "Your rider picks it up as soon as it is packed." : "A rider is assigned when it is ready. You’ll see them on the map.") : "Usually within a few minutes during store hours."}</p><p className="t-caption text-ink-2">{SPEEDS[o.speed].label} · store estimate {estimate}</p></div>
            <span className="spinner !size-5 !border-2" />
          </div>
        )}

        <div className="flex flex-col divide-y divide-line rounded-2xl border border-mint-200 bg-surface px-3.5">
          <div className="flex items-center gap-3 py-3">
            <span className="t-btn-s flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-forest">{ph.initials}</span>
            <span className="min-w-0 flex-1"><span className="t-caption block text-muted">Pickup{vias.length ? "s" : ""}</span><span className="t-title block truncate">{ph.name}{vias.map((v) => ` + ${v.name}`).join("")}</span></span>
            <Link href={`/pharmacy/${ph.id}`} className="t-btn-s flex min-h-11 items-center text-green">Store</Link>
          </div>
          {[ph, ...vias].map((x) => (
            <div key={x.id} className="flex items-start gap-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="shield" size={16} /></span>
              <span className="min-w-0 flex-1"><span className="t-caption block text-muted">{vias.length ? `${x.name} · ` : ""}Drug licence {x.licence}</span><span className="t-caption block text-ink-2">Registered pharmacist {x.pharmacist.name} · Reg. {x.pharmacist.reg}</span></span>
            </div>
          ))}
          <div className="flex items-center gap-3 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="home" size={16} /></span>
            <span className="min-w-0 flex-1"><span className="t-caption block text-muted">Deliver to · {dest.label}</span><span className="t-title block">{dest.line}</span>{(dest.receiver || dest.phone) && <span className="t-caption block text-muted">{[dest.receiver, dest.phone && `+91 ${dest.phone}`].filter(Boolean).join(" · ")}</span>}</span>
          </div>
          {o.note && (
            <div className="flex items-start gap-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="chat" size={16} /></span>
              <span className="min-w-0 flex-1"><span className="t-caption block text-muted">Instructions for the rider</span><span className="t-body-s block text-ink">{o.note}</span></span>
            </div>
          )}
          <button type="button" onClick={copyId} className="flex min-h-12 w-full items-center gap-3 py-2 text-left">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="id" size={16} /></span>
            <span className="min-w-0 flex-1"><span className="t-caption block text-muted">Order number · placed {fmtWhen(o.at)}</span><span className="t-title block">#{o.id}</span></span>
            <span className="t-btn-s text-green">Copy</span>
          </button>
        </div>

        <div className="rounded-2xl border border-mint-200 bg-surface px-3.5">
          <button type="button" aria-expanded={showSteps} onClick={() => setShowSteps(!showSteps)} className="flex w-full items-center gap-2 py-3.5 text-left">
            <Icon name="clock" size={18} className="text-green-700" />
            <span className="t-title flex-1">Order timeline</span>
            <span className="t-caption text-muted">{cancelled ? "Cancelled" : `${STEPS[stage][3]}${time(stage) ? ` · ${time(stage)}` : ""}`}</span>
            <Icon name="chev-d" size={18} className={`text-ink-2 transition-transform duration-200 ${showSteps ? "rotate-180" : ""}`} />
          </button>
          {showSteps && (
            <ol className="anim-fade border-t border-line pb-2 pt-3">
              {(cancelled ? STEPS.slice(0, 1) : STEPS).map(([t, s], i) => {
                const st = cancelled ? "done" : i < stage || done ? "done" : i === stage ? "now" : "todo";
                return (
                  <li key={t} className="flex gap-3" aria-current={st === "now" ? "step" : undefined}>
                    <span className="flex w-6 flex-col items-center" aria-hidden>
                      {st === "done" ? <span className="flex size-6 items-center justify-center rounded-full bg-forest text-gold"><Icon name="check" size={12} /></span>
                        : <span className={`flex size-6 items-center justify-center rounded-full border-2 ${st === "now" ? "border-green" : "border-line-2"}`}>{st === "now" && <span className="size-2.5 animate-pulse rounded-full bg-green" />}</span>}
                      {(cancelled || i < 3) && <span className={`h-7 w-0.5 ${st === "done" ? "bg-forest" : "bg-line-2"}`} />}
                    </span>
                    <span className="flex-1"><span className={`t-title block ${st === "todo" ? "text-muted" : ""}`}>{t}<span className="sr-only">, {STEP_SR[st]}</span></span><span className="t-caption text-muted">{s}</span></span>
                    {st !== "todo" && time(i) && <span className="t-caption text-muted">{time(i)}</span>}
                  </li>
                );
              })}
              {cancelled && (
                <li className="flex gap-3">
                  <span className="flex w-6 flex-col items-center"><span className="flex size-6 items-center justify-center rounded-full bg-surface-3 text-ink-2"><Icon name="x" size={12} /></span></span>
                  <span className="flex-1"><span className="t-title block">Cancelled</span><span className="t-caption text-muted">Cancelled by you before packing</span></span>
                  {o.cancelledAt && <span className="t-caption text-muted">{fmtWhen(o.cancelledAt).replace(/^Today, /, "")}</span>}
                </li>
              )}
            </ol>
          )}
        </div>

        <div className="rounded-2xl border border-mint-200 bg-surface px-3.5">
          <button type="button" aria-expanded={showItems} onClick={() => setShowItems(!showItems)} className="flex w-full items-center gap-2 py-3.5 text-left">
            <span className="flex shrink-0">{lines.slice(0, 3).map(({ p }, i) => <span key={p!.id} className={`art-bg flex size-8 overflow-hidden rounded-lg border border-surface p-0.5 ${i ? "-ml-2" : ""}`}><ProductArt p={p!} scale={0.3} className="size-full" /></span>)}</span>
            <span className="min-w-0 flex-1"><span className="t-title block">{plural(orderItems(o), "item")} · {inr(o.total)}</span><span className="t-caption block truncate text-muted">{cancelled ? "Not charged" : o.pay === "cod" ? "Cash on Delivery" : `Paid by ${PAY[o.pay] ?? o.pay}`} · {SPEEDS[o.speed].label}</span></span>
            <Icon name="chev-d" size={18} className={`text-ink-2 transition-transform duration-200 ${showItems ? "rotate-180" : ""}`} />
          </button>
          {showItems && (
            <div className="anim-fade border-t border-line pb-3">
              <div className="divide-y divide-line">
                {lines.map(({ p, qty, price, from }) => (
                  <Link key={p!.id} href={`/product/${p!.id}`} className="flex items-center gap-3 py-2.5">
                    <span className="art-bg flex size-11 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p!} scale={0.42} className="size-full" /></span>
                    <span className="min-w-0 flex-1"><span className="t-title flex items-center gap-1.5"><span className="truncate">{p!.name}</span>{p!.rx && <span className="t-micro shrink-0 rounded bg-red-bg px-1 text-red">Rx</span>}</span><span className="t-caption text-muted">Qty {qty}{from && vias.length ? ` · from ${pharmacy(from).name}` : ""}</span></span>
                    <span className="t-title">{inr((price ?? p!.price) * qty)}</span>
                  </Link>
                ))}
              </div>
              <div className="flex items-center border-t border-dashed border-line-2 pt-3"><span className="t-total flex-1">{cancelled ? "Not charged" : o.pay === "cod" ? "To pay on delivery" : "Paid"}</span><span className="t-amount text-forest">{inr(o.total)}</span></div>
              <p className="t-caption text-muted">Includes handling, delivery and offers. MRP inclusive of all taxes.</p>
              <button type="button" onClick={() => setSheet("bill")} className="t-btn-s mt-1 flex min-h-11 items-center gap-1 text-green"><Icon name="rx-doc" size={16} />View full bill</button>
            </div>
          )}
        </div>

        {ASSISTANT_ENABLED && rx && app.rx?.id === rx.id && !app.meds.some((m) => m.rxId === o.rxId) && (
          <Link href="/schedule/from-rx" className="press flex items-center gap-3 rounded-2xl border border-green bg-mint-50 p-3.5"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="pill" size={20} /></span><span className="min-w-0 flex-1"><span className="t-title block">Set up medicine reminders</span><span className="t-caption block text-muted">Turn this prescription into a schedule. You confirm every line.</span></span><Icon name="chev-r" size={16} className="text-faint" /></Link>
        )}


        {!cancelled && stage >= 1 && (
          <div className="flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-3.5">
            <p className="t-title flex items-center gap-2"><Icon name="shield" size={18} className="text-green-700" />{done ? "After delivery" : "When it arrives"}</p>
            {["The pharmacy packs and seals your order. Check the seal is unbroken before you accept it.", "Match the medicines, strength and quantity with your bill, and check the expiry date on each pack.", "If the seal is broken or something is wrong, don’t accept or use it. Tell us."].map((t) => (
              <p key={t} className="t-caption flex items-start gap-2 text-ink-2"><Icon name="check" size={14} className="mt-px shrink-0 text-green" />{t}</p>
            ))}
          </div>
        )}

        {badge && (
          <Link href="/e-prescription" className="flex min-h-12 items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${badge.cls}`}><Icon name={badge.icon} size={16} /></span>
            <span className="min-w-0 flex-1"><span className="t-title block">{badge.label}</span><span className="t-caption block text-muted">This order has prescription medicines{o.rxId ? ` · Rx #${o.rxId}` : ""}</span></span>
            <Icon name="chev-r" size={14} className="text-faint" />
          </Link>
        )}

        <button type="button" onClick={() => setSheet("help")} className="press flex min-h-12 items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3 text-left">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="help" size={16} /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">Something not right?</span><span className="t-caption block text-muted">Missing or wrong item, broken seal, late order, payment</span></span>
          <Icon name="chev-r" size={14} className="text-faint" />
        </button>

        <div className="flex gap-3 pt-1">
          {done || cancelled ? <Btn block icon="refill" onClick={reorder}>Reorder</Btn> : stage < 1 ? <Btn variant="secondary" block onClick={cancel}>Cancel order</Btn> : <Btn variant="secondary" block onClick={() => setSheet("help")}>Need help?</Btn>}
          <Btn variant={done ? "secondary" : "primary"} block href="/home">Back to home</Btn>
        </div>
        <p className="t-caption text-muted">Status updates come from the pharmacy as it confirms, packs and hands over to a rider.{!cancelled && stage < 1 ? " You can cancel at no charge until packing starts." : ""}</p>
      </section>
      {sheet === "bill" && <BillSheet o={o} onClose={() => setSheet(null)} />}
      {sheet === "help" && <HelpSheet o={o} onClose={() => setSheet(null)} />}
      {sheet === "cancel" && <CancelModal o={o} onClose={() => setSheet(null)} />}
      {modal}
    </main>
  );
}

export default function Track() {
  return <Guard><TrackScreen /></Guard>;
}
