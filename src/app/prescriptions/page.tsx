"use client";

import { ASSISTANT_ENABLED } from "@/lib/assistant";
import Link from "next/link";
import { useState } from "react";
import { Btn, Guard, Icon, Modal, ProductArt } from "@/components/ui";
import { plural, product } from "@/lib/data";
import { RX_STATUS, orderStage, rxNextStep, useApp, useBack, type Rx } from "@/lib/store";
import { fmtWhen } from "@/app/orders/parts";

const HOW = [
  ["rx-up", "Upload, or ask for a doctor call", "Add a photo or PDF. No prescription? Place the order and a registered doctor can call you to assess."],
  ["shield", "A pharmacist checks it", "A registered pharmacist reads it before anything prescription-only is packed."],
  ["scooter", "Medicines delivered", "Your nearby licensed pharmacy packs and sends the order."],
];
const VALID = [
  ["user", "Doctor’s name, qualification and registration number"],
  ["id", "Patient’s name and age"],
  ["clock", "Date the prescription was written"],
  ["pill", "Medicine name, strength, dose and duration"],
  ["edit", "Doctor’s signature or stamp"],
];

function PrescriptionsScreen() {
  const app = useApp();
  const back = useBack("/account");
  const [confirm, setConfirm] = useState<Rx | null>(null);
  // The one in use first, then the rest of the account's prescriptions, newest first.
  const rx = app.rx ?? app.rxs[0] ?? null;
  const others = app.rxs.filter((r) => r.id !== rx?.id);
  const meds = rx ? rx.meds.map((m) => product(m)).filter(Boolean) : [];
  const st = rx ? RX_STATUS[rx.status] : null;
  const ok = rx?.status === "verified";
  const linked = rx ? app.orders.filter((o) => o.rxId === rx.id) : [];
  const waiting = linked.filter((o) => o.status !== "cancelled" && o.rxPending && orderStage(o, Date.now()) < 3);
  const remove = () => {
    if (!confirm) return;
    app.removeRx(confirm.id);
    setConfirm(null);
    app.notify("Prescription removed from this account");
  };
  const waitingFor = (r: Rx) => app.orders.filter((o) => o.rxId === r.id && o.status !== "cancelled" && o.rxPending && orderStage(o, Date.now()) < 3);
  const total = app.rxs.length || (rx ? 1 : 0);
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-16 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">My prescriptions</h1>
        </div>
        <p className="t-hero mt-5">Your prescriptions, <span className="text-gold">in one place</span></p>
        <p className="t-body-s mt-1 text-mint-200">{rx ? `${plural(total, "prescription")} on file · latest ${st!.label.toLowerCase()}` : "No prescription on file"}</p>
      </section>

      <section className="-mt-14 px-4">
        {rx && st ? (
          <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="rx-doc" size={24} /></span>
              <div className="min-w-0 flex-1">
                <p className="t-eyebrow text-green-700">{rx.kind === "e" ? "After a doctor call" : "Uploaded by you"}</p>
                <p className="t-h3">#{rx.id}</p>
              </div>
              <span className={`t-micro flex items-center gap-1 rounded-md px-2 py-0.5 ${st.cls}`}><Icon name={st.icon} size={12} />{st.label}</span>
            </div>
            {rx.status === "pending" && <p className="t-caption rounded-xl bg-gold-50 p-3 text-gold-ink">{rx.kind === "e" ? "A registered doctor will call you, usually within 15 minutes, 8 AM to 11 PM." : "A registered pharmacist is checking it, usually within 30 minutes, 8 AM to 11 PM."} We will notify you.</p>}
            {rx.status === "rejected" && <p className="t-caption flex items-start gap-2 rounded-xl bg-red-bg p-3 text-red"><Icon name="alert" size={14} className="mt-px shrink-0" /><span><b>{rx.kind === "e" ? "No prescription issued:" : "Not accepted:"}</b> {rx.note ? `${rx.note} ` : ""}{rxNextStep(rx)}</span></p>}
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-mint-50 p-3">
              <div className="min-w-0"><p className="t-caption text-muted">{ok ? "Checked by" : "Source"}</p><p className="t-title truncate">{ok ? rx.doctor?.name || rx.by : rx.kind === "e" ? "Doctor call" : "Your upload"}</p>{ok && rx.doctor?.reg && <p className="t-caption truncate text-muted">Reg. {rx.doctor.reg}</p>}</div>
              <div className="min-w-0"><p className="t-caption text-muted">{ok ? "Verified" : "Sent"}</p><p className="t-title">{fmtWhen(ok && rx.verifiedAt ? rx.verifiedAt : rx.at)}</p></div>
            </div>
            {ok && <p className="t-caption text-muted">Covers the medicines listed below. How long it stays valid depends on the date and the doctor’s instructions on it; the pharmacist confirms this for each order.</p>}
            {meds.length > 0 ? (
              <div>
                <p className="t-eyebrow mb-1 text-muted">{plural(rx.meds.length, "medicine")} covered</p>
                {meds.length < rx.meds.length && <p className="t-caption text-muted">Some medicines on this prescription are not listed in the catalogue.</p>}
                <div className="divide-y divide-line">
                  {meds.map((p) => {
                    const line = rx.lines?.find((l) => l.productId === p!.id);
                    return (
                      <Link key={p!.id} href={`/product/${p!.id}`} className="flex min-h-14 items-center gap-3 py-2.5">
                        <span className="art-bg flex size-11 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p!} scale={0.42} className="size-full" /></span>
                        <span className="min-w-0 flex-1"><span className="t-title flex items-center gap-1.5"><span className="truncate">{p!.name}</span>{p!.rx && <span className="t-micro shrink-0 rounded bg-red-bg px-1 text-red">Rx</span>}</span><span className="t-caption block truncate text-muted">{line?.label ?? p!.sub}</span></span>
                        <Icon name="chev-r" size={16} className="text-faint" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : <p className="t-caption text-muted">The pharmacist lists the medicines once the prescription is checked.</p>}
            {rx.fileId && (
              <Link href={`/prescriptions/file/${rx.id}`} className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 text-green">
                <Icon name="image" size={16} /><span className="t-btn-s flex-1">Open the file you sent</span><Icon name="chev-r" size={14} className="text-faint" />
              </Link>
            )}
            {linked.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="t-eyebrow text-muted">Used for</p>
                {linked.map((o) => (
                  <Link key={o.id} href={`/track/${o.id}`} className="t-body-s flex min-h-11 items-center gap-2 text-ink-2">
                    <Icon name="bag" size={16} className="text-green-700" /><span className="flex-1">Order #{o.id} · {fmtWhen(o.at)}</span>
                    <span className={`t-micro rounded-md px-2 py-0.5 ${o.status === "cancelled" ? "bg-surface-2 text-ink-2" : o.rxPending ? "bg-gold-50 text-gold-ink" : "bg-mint-100 text-green-700"}`}>{o.status === "cancelled" ? "Cancelled" : o.rxPending ? "On hold" : "Dispensed"}</span>
                  </Link>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              {ok ? <Btn block chevron href={`/e-prescription?id=${rx.id}`}>Order these medicines</Btn> : rx.status === "rejected" ? <Btn block icon="rx-up" href={waiting[0] ? `/upload-rx?order=${waiting[0].id}` : "/upload-rx"}>{rx.kind === "e" ? "Upload a prescription" : "Upload again"}</Btn> : <Btn block variant="secondary" href={`/e-prescription?id=${rx.id}`}>View status</Btn>}
            </div>
            {rx.status === "rejected" && rx.kind !== "e" && waiting[0] && <Btn block variant="secondary" icon="phone" href={`/consult/${waiting[0].id}`}>Ask for a doctor call instead</Btn>}
            {rx.status === "rejected" && rx.kind === "e" && waiting[0] && <Btn block variant="secondary" href={`/track/${waiting[0].id}`}>Cancel or track order #{waiting[0].id}</Btn>}
            {ASSISTANT_ENABLED && ok && <Btn variant="soft" block icon="pill" href="/schedule/from-rx">Set up medicine reminders</Btn>}
            <button type="button" className="t-btn-s flex min-h-11 items-center justify-center self-center text-red" onClick={() => setConfirm(rx)}>Remove this prescription</button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-3xl bg-surface p-6 text-center shadow-sh2">
            <span className="art-bg flex size-20 items-center justify-center rounded-full text-green"><Icon name="rx-doc" size={34} /></span>
            <h2 className="t-h2">No prescription on file</h2>
            <p className="text-muted">Upload one before you order. No prescription? Place the order and a registered doctor can call you to assess.</p>
            <Btn icon="rx-up" href="/upload-rx">Upload prescription</Btn>
          </div>
        )}
      </section>

      {others.length > 0 && (
        <section className="flex flex-col gap-2 px-4" aria-label="Earlier prescriptions">
          <p className="t-eyebrow px-1 text-green-700">Earlier prescriptions</p>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-mint-200 bg-surface px-3.5">
            {others.map((r) => {
              const s2 = RX_STATUS[r.status];
              const held = waitingFor(r);
              return (
                <li key={r.id} className="flex items-center gap-3 py-2.5">
                  <Link href={`/e-prescription?id=${r.id}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name={r.kind === "e" ? "steth" : "rx-doc"} size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="t-title block truncate">#{r.id} · {r.kind === "e" ? "Doctor call" : "Your upload"}</span>
                      <span className="t-caption block truncate text-muted">{fmtWhen(r.verifiedAt ?? r.at)}{held.length ? ` · order #${held[0].id} waiting` : ""}</span>
                    </span>
                    <span className={`t-micro flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 ${s2.cls}`}><Icon name={s2.icon} size={12} />{s2.label}</span>
                  </Link>
                  <button type="button" aria-label={`Remove prescription ${r.id}`} onClick={() => setConfirm(r)} className="flex size-11 shrink-0 items-center justify-center rounded-full text-red"><Icon name="trash" size={16} /></button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {rx && (
        <section className="flex gap-3 px-4">
          <Link href={waiting[0] ? `/upload-rx?order=${waiting[0].id}` : "/upload-rx"} className="press flex flex-1 items-center gap-3 rounded-2xl bg-forest p-4 text-white">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name="rx-up" /></span>
            <span className="min-w-0 flex-1"><span className="t-title block">Upload a new prescription</span><span className="t-caption block text-mint-200">Photo or PDF · earlier ones stay listed here</span></span>
            <Icon name="chev-r" size={16} className="text-gold" />
          </Link>
        </section>
      )}

      <section className="mx-4 flex flex-col gap-3.5 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">How prescriptions <span className="text-green">work</span></h2>
        {HOW.map(([ic, t, s], i) => (
          <div key={t} className="flex items-center gap-3">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${i === 0 ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={ic} /></span>
            <div><p className="t-title">{t}</p><p className="t-caption text-muted">{s}</p></div>
          </div>
        ))}
      </section>

      <section className="mx-4 flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">A valid prescription <span className="text-green">shows</span></h2>
        {VALID.map(([ic, t]) => <p key={t} className="t-body-s flex items-start gap-2.5 text-ink-2"><Icon name={ic} size={16} className="mt-px shrink-0 text-green-700" />{t}</p>)}
        <p className="t-caption text-muted">A photo (JPG, PNG, WEBP or HEIC; resized on your phone before sending) or a PDF up to 4 MB. The pharmacist may ask for a clearer copy if any of this cannot be read.</p>
      </section>
      <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0" />Each prescription is shared only with the reviewing pharmacist or doctor and the pharmacy that fulfils the order it is used for. Remove any you no longer need.</p>

      {confirm && (
        <Modal onClose={() => setConfirm(null)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={24} /></span>
          <h2 className="t-h3 text-center">Remove prescription #{confirm.id}?</h2>
          <p className="t-body-s text-center text-ink-2">{waitingFor(confirm).length ? `Order #${waitingFor(confirm)[0].id} is waiting on it. After removing, you will need to upload a prescription or ask for a doctor call for that order.` : "Orders already delivered keep their record. You will need a prescription again for prescription-only medicines."}</p>
          <div className="flex w-full gap-2 pt-1">
            <Btn block variant="secondary" onClick={() => setConfirm(null)}>Keep</Btn>
            <Btn block variant="danger" onClick={remove}>Remove</Btn>
          </div>
        </Modal>
      )}
    </main>
  );
}

export default function Prescriptions() {
  return <Guard><PrescriptionsScreen /></Guard>;
}
