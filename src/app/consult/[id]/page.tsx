"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ActionBar, BrandHeader, Btn, Guard, Icon, ProductArt } from "@/components/ui";
import { useAsk } from "@/components/permission";
import { product } from "@/lib/data";
import { useApp } from "@/lib/store";
import { CALL_HOURS, KEEP_READY, inCallHours } from "../info";

const PROMISE = [["clock", "8 AM–11 PM", "Call hours"], ["steth", "Registered", "Doctor"], ["shield", "Private", "Confidential"]];

/**
 * Asks a MedMate doctor to call and verify the prescription-only medicines in an order. The request is saved as a
 * pending prescription; only the doctor's review marks it verified, and the pharmacy packs after that.
 */
function ConsultScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const ask = useAsk();
  const [mode, setMode] = useState<"video" | "audio">("audio");
  const [busy, setBusy] = useState(false);
  const order = app.orders.find((o) => o.id === id);
  const rxLines = (order?.lines ?? []).map((l) => ({ product: product(l.id)! })).filter((l) => l.product?.rx);
  const rx = app.rxOf(order?.rxId);
  const phone = app.phone ? `+91 ${app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}` : "your registered number";
  const open = inCallHours();
  const hoursNote = open ? "" : ` Doctors call ${CALL_HOURS}, so expect the call after 8 AM.`;

  if (!order)
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-muted">We could not find that order.</p>
        <Btn variant="secondary" href="/orders">See my orders</Btn>
      </main>
    );

  if (order.status === "cancelled")
    return (
      <main className="flex flex-1 flex-col gap-4 bg-page">
        <BrandHeader title="Doctor call" back="/orders" overlap><p className="t-hero mt-5">Order <span className="text-gold">cancelled</span></p></BrandHeader>
        <section className="-mt-16 px-4"><div className="flex flex-col items-center gap-3 rounded-3xl bg-surface p-6 text-center shadow-sh2">
          <span className="art-bg flex size-20 items-center justify-center rounded-full text-muted"><Icon name="x" size={34} /></span>
          <p className="text-muted">Order #{id} was cancelled, so no doctor call is needed for it.</p>
          <Btn href="/orders" variant="secondary">See my orders</Btn>
        </div></section>
      </main>
    );

  if (!order.rxPending || (rx && rx.status === "verified"))
    return (
      <main className="flex flex-1 flex-col gap-4 bg-page">
        <BrandHeader title="Doctor call" back={`/track/${id}`} overlap><p className="t-hero mt-5">Nothing to <span className="text-gold">verify</span></p></BrandHeader>
        <section className="-mt-16 px-4"><div className="flex flex-col items-center gap-3 rounded-3xl bg-surface p-6 text-center shadow-sh2">
          <span className="art-bg flex size-20 items-center justify-center rounded-full text-green"><Icon name="check" size={34} /></span>
          <p className="text-muted">Order #{id} already has a verified prescription.</p>
          <Btn href={`/track/${id}`} chevron>Track order</Btn>
        </div></section>
      </main>
    );

  if (rx && rx.status === "pending")
    return (
      <main className="flex flex-1 flex-col gap-4 bg-page">
        <BrandHeader title="Doctor call" back={`/track/${id}`} overlap>
          <p className="t-eyebrow mt-5 text-gold">{rx.kind === "e" ? "Call requested" : "Prescription sent"}</p>
          <p className="t-hero">{rx.kind === "e" ? <>A doctor will <span className="text-gold">call you soon</span></> : <>Being <span className="text-gold">checked now</span></>}</p>
        </BrandHeader>
        <section className="-mt-16 px-4">
          <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gold text-forest"><Icon name={rx.kind === "e" ? "phone" : "rx-doc"} size={24} /></span>
              <div className="min-w-0 flex-1">
                <p className="t-title">{rx.kind === "e" ? `We will call ${phone}` : "A pharmacist is reviewing your upload"}</p>
                <p className="t-caption text-muted">{rx.kind === "e" ? `${rx.consult?.mode === "video" ? "Video" : "Phone"} call · usually within 15 minutes, ${CALL_HOURS}. Keep your phone nearby.${hoursNote}` : `Usually within 30 minutes, ${CALL_HOURS}.`}</p>
              </div>
            </div>
            <p className="t-caption rounded-xl bg-mint-50 p-3 text-ink-2">Order #{id} is placed and the pharmacy is holding your medicines. It packs them the moment the prescription is verified. We will notify you.</p>
            <Btn variant="secondary" block href={`/track/${id}`}>Track order</Btn>
            {rx.kind === "e" && <Link href={`/upload-rx?order=${id}`} className="t-btn-s flex min-h-11 items-center self-center text-green">Have a prescription already? Upload it instead</Link>}
          </div>
        </section>
        {rx.kind === "e" && (
          <section className="mx-4 flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-surface p-4">
            <h2 className="t-h3">Keep these <span className="text-green">ready</span></h2>
            {KEEP_READY.map(([ic, t]) => <p key={t} className="t-body-s flex items-start gap-2.5 text-ink-2"><Icon name={ic} size={16} className="mt-px shrink-0 text-green-700" />{t}</p>)}
            <p className="t-caption text-muted">Missed the call? The doctor tries again. You can also upload a prescription instead.</p>
          </section>
        )}
      </main>
    );

  const request = async () => {
    if (busy) return;
    if (!(await ask("health"))) return app.notify("We need your consent to share your medicine details with the doctor");
    setBusy(true);
    app.attachRx(id, { id: "TC-" + String(Date.now()).slice(-6), kind: "e", by: "MedMate doctor", meds: rxLines.map((l) => l.product.id), at: Date.now(), status: "pending", consult: { mode } });
    app.notify(open ? "Call requested. A doctor will phone you shortly." : "Call requested. A doctor will phone you after 8 AM.");
    setBusy(false);
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <BrandHeader title="Verify your prescription" back={`/track/${id}`} overlap>
        <p className="t-hero mt-5">A doctor will <span className="text-gold">call you</span></p>
        <p className="t-body-s mt-1 text-mint-200">Order #{id} is placed. The pharmacy packs your prescription medicines once a prescription is verified.</p>
      </BrandHeader>

      <section className="-mt-16 px-4">
        <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
          {rx && rx.status === "rejected" && (
            <p className="t-caption flex items-start gap-2 rounded-xl bg-red-bg p-3 text-red"><Icon name="alert" size={16} className="mt-px shrink-0" /><span><b>{rx.kind === "e" ? "The doctor did not issue a prescription on the last call." : "Your last prescription was not accepted."}</b> {rx.note ? `${rx.note} ` : ""}{rx.kind === "e" ? "You can upload one you already have, or cancel the order before packing at no charge." : "Request a call or upload a clearer copy."}</span></p>
          )}
          <div className="flex items-center gap-3">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-gold text-forest"><Icon name="steth" size={26} /></span>
            <div className="min-w-0 flex-1">
              <p className="t-h3">Registered MedMate doctor</p>
              <p className="t-caption text-muted">Assesses you on the call and decides independently. A prescription is issued only if it is medically appropriate. English · Hindi · Kannada.</p>
            </div>
          </div>
          <div className="flex gap-2">
            {PROMISE.map(([ic, a, b]) => (
              <div key={b} className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl bg-mint-50 py-2.5 text-center">
                <Icon name={ic} size={16} className="text-green-700" />
                <span className="t-title">{a}</span><span className="t-caption text-muted">{b}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {rxLines.length > 0 && (
        <section className="mx-4 flex flex-col gap-1 rounded-2xl border border-mint-200 bg-surface p-4">
          <h2 className="t-h3">Medicines to <span className="text-green">verify</span></h2>
          <div className="divide-y divide-line">
            {rxLines.map((l) => (
              <div key={l.product.id} className="flex items-center gap-3 py-2.5">
                <span className="art-bg flex size-11 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={l.product} scale={0.42} className="size-full" /></span>
                <div className="min-w-0 flex-1"><p className="t-title truncate">{l.product.name}</p><p className="t-caption text-muted">Prescription-only · needs a valid Rx</p></div>
                <span className="t-micro rounded-md bg-red-bg px-1.5 text-red">Rx</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mx-4 flex flex-col gap-3 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">How should the doctor <span className="text-green">reach you?</span></h2>
        <div className="flex gap-2.5" role="radiogroup" aria-label="Call type">
          {(["audio", "video"] as const).map((m) => {
            const on = mode === m;
            return (
              <button key={m} type="button" role="radio" aria-checked={on} onClick={() => setMode(m)} className={`press flex flex-1 flex-col items-start gap-1.5 rounded-2xl p-3.5 text-left ${on ? "bg-forest text-white" : "border border-line"}`}>
                <Icon name={m === "video" ? "video" : "phone"} size={24} className={on ? "text-gold" : "text-green-700"} />
                <span className="t-title">{m === "video" ? "Video call" : "Phone call"}</span>
                <span className={`t-caption ${on ? "text-mint-200" : "text-muted"}`}>{m === "video" ? "On WhatsApp video" : "A normal phone call"}</span>
              </button>
            );
          })}
        </div>
        <p className="t-caption text-muted">We’ll call {phone}. <Link href="/account/profile" className="inline-flex min-h-11 items-center text-green underline">Wrong number? Change it in Account</Link></p>
      </section>

      <section className="mx-4 flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">Keep these <span className="text-green">ready</span></h2>
        {KEEP_READY.map(([ic, t]) => <p key={t} className="t-body-s flex items-start gap-2.5 text-ink-2"><Icon name={ic} size={16} className="mt-px shrink-0 text-green-700" />{t}</p>)}
        {app.profile.allergies && <p className="t-caption rounded-xl bg-gold-50 p-2.5 text-gold-ink">Your profile lists allergies: {app.profile.allergies}. Tell the doctor on the call.</p>}
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
        <p className="t-title flex items-center gap-2"><Icon name="info" size={18} className="text-green-700" />Before you request</p>
        <p className="t-caption text-ink-2">The doctor may prescribe, suggest something else, or advise an in-person visit. If no prescription is issued, you can cancel order #{id} before packing at no charge.</p>
        <p className="t-caption text-ink-2">{open ? `Doctors are calling now, ${CALL_HOURS}.` : `Doctors call ${CALL_HOURS}. A request made now is answered after 8 AM.`} Not for emergencies: call 112.</p>
      </section>
      <ActionBar>
        <Btn size={52} block icon={mode === "video" ? "video" : "phone"} disabled={busy} onClick={request}>{busy ? "Requesting…" : "Request a doctor call"}</Btn>
        <Link href={`/upload-rx?order=${id}`} className="t-btn-s flex min-h-11 items-center justify-center text-center text-green">Have a prescription already? Upload it instead</Link>
      </ActionBar>
    </main>
  );
}

export default function Consult() {
  return <Guard><ConsultScreen /></Guard>;
}
