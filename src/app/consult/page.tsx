"use client";

import Link from "next/link";
import { BrandHeader, Btn, Guard, Icon } from "@/components/ui";
import { pharmacy } from "@/lib/data";
import { orderStage, useApp } from "@/lib/store";
import { CALL_HOURS, KEEP_READY, inCallHours } from "./info";

const STEPS: [string, string, string][] = [
  ["bag", "Add your medicine and order", "At checkout, choose a doctor call instead of uploading a prescription."],
  ["phone", "A registered doctor calls you", "By phone or video, usually within 15 minutes during call hours."],
  ["steth", "The doctor decides", "They assess you independently. A prescription is issued only if it is medically appropriate."],
  ["shield", "The pharmacy packs it", "Once a prescription is verified, the pharmacist packs and sends your order."],
];

/**
 * The doctor call happens after an order is placed. Orders waiting for a prescription are listed as cards (each with
 * its own request or upload status); the rest of the page explains how the call works.
 */
function ConsultInfo() {
  const app = useApp();
  const now = Date.now();
  const waiting = app.orders.filter((o) => o.status !== "cancelled" && o.rxPending && orderStage(o, now) < 3);
  const open = inCallHours();

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="Doctor call" back="/home" overlap>
        <p className="t-eyebrow mt-5 text-gold">Need a consultation?</p>
        <p className="t-hero">Talk to a <span className="text-gold">registered doctor</span></p>
        <p className="t-body-s mt-1 text-mint-200">For prescription medicines when you don’t have a prescription to hand.</p>
      </BrandHeader>

      <section className="-mt-16 px-4">
        <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
          {waiting.length > 0 ? (
            <>
              <p className="t-eyebrow text-green-700">{waiting.length === 1 ? "Waiting for a prescription" : `${waiting.length} orders waiting`}</p>
              {waiting.map((o) => {
                // Each order is judged by its own prescription, not just the latest one on the account.
                const r = app.rxOf(o.rxId);
                const pending = r?.status === "pending";
                const declined = r?.status === "rejected" && r.kind === "e";
                const status = pending ? (r!.kind === "e" ? "Doctor call requested, being reviewed" : "Prescription sent, being checked") : declined ? "No prescription issued · upload one or cancel" : r?.status === "rejected" ? "Not accepted · request a call or upload again" : "Request a doctor call";
                return (
                  <Link key={o.id} href={pending || declined ? `/track/${o.id}` : `/consult/${o.id}`} className="press flex min-h-14 items-center gap-3 rounded-2xl border border-gold-100 bg-gold-50 p-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name={pending ? "clock" : declined ? "alert" : "phone"} size={18} /></span>
                    <span className="min-w-0 flex-1"><span className="t-title block">Order #{o.id}</span><span className="t-caption block text-ink-2">{pharmacy(o.phId).name} · {status}</span></span>
                    <Icon name="chev-r" size={16} className="text-gold-ink" />
                  </Link>
                );
              })}
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gold text-forest"><Icon name="steth" size={24} /></span>
                <div className="min-w-0 flex-1"><p className="t-title">The call comes after you order</p><p className="t-caption text-muted">Add a prescription medicine to your cart and choose a doctor call at checkout.</p></div>
              </div>
              <div className="flex gap-2">
                <Btn block chevron href="/home">Find medicines</Btn>
                <Btn block variant="secondary" icon="rx-up" href="/upload-rx">Upload Rx</Btn>
              </div>
            </>
          )}
          <p className={`t-caption flex items-center gap-1.5 rounded-xl p-2.5 ${open ? "bg-mint-50 text-green-700" : "bg-gold-50 text-gold-ink"}`}><Icon name="clock" size={14} />{open ? `Doctors are calling now · ${CALL_HOURS}` : `Doctors call ${CALL_HOURS}. A request made now is answered after 8 AM.`}</p>
        </div>
      </section>

      <section className="mx-4 flex flex-col gap-3.5 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">How the call <span className="text-green">works</span></h2>
        {STEPS.map(([ic, t, s], i) => (
          <div key={t} className="flex items-start gap-3">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${i === 0 ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={ic} /></span>
            <div className="min-w-0"><p className="t-title">{t}</p><p className="t-caption text-muted">{s}</p></div>
          </div>
        ))}
      </section>

      <section className="mx-4 flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">Keep these <span className="text-green">ready</span></h2>
        {KEEP_READY.map(([ic, t]) => <p key={t} className="t-body-s flex items-start gap-2.5 text-ink-2"><Icon name={ic} size={16} className="mt-px shrink-0 text-green-700" />{t}</p>)}
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
        <p className="t-title flex items-center gap-2"><Icon name="info" size={18} className="text-green-700" />Good to know</p>
        <p className="t-caption text-ink-2">The doctor’s decision is their own. They may prescribe, suggest a different medicine, or advise you to see a doctor in person. If no prescription is issued, you can cancel the order before packing at no charge.</p>
        <p className="t-caption text-ink-2">This is not for emergencies. For chest pain, breathing trouble, severe bleeding or loss of consciousness, call 112 now.</p>
      </section>
      <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0" />Your call and medicine details are shared only with the doctor and the pharmacy fulfilling your order.</p>
    </main>
  );
}

export default function ConsultIndex() {
  return <Guard guest><ConsultInfo /></Guard>;
}
