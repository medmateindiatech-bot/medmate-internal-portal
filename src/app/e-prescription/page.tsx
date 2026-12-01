"use client";

import { ASSISTANT_ENABLED } from "@/lib/assistant";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ActionBar, BrandHeader, Btn, Guard, Icon, ProductArt } from "@/components/ui";
import { plural, product } from "@/lib/data";
import { RX_STATUS, orderStage, useApp } from "@/lib/store";
import { fmtWhen } from "@/app/orders/parts";
import Link from "next/link";

function RxScreen() {
  const app = useApp();
  const router = useRouter();
  // /e-prescription?id=UP-123456 opens one prescription from the history; without it, the one in use.
  const [want, setWant] = useState<string | null>(null);
  useEffect(() => { setWant(new URLSearchParams(window.location.search).get("id")); }, []);
  const rx = (want ? app.rxOf(want) : null) ?? app.rx ?? app.rxs[0] ?? null;
  if (!rx)
    return (
      <main className="flex flex-1 flex-col gap-4 bg-page">
        <BrandHeader title="Prescription" back="/prescriptions" overlap><p className="t-hero mt-5">No prescription <span className="text-gold">yet</span></p></BrandHeader>
        <section className="-mt-16 px-4">
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-surface p-6 text-center shadow-sh2">
            <span className="art-bg flex size-20 items-center justify-center rounded-full text-green"><Icon name="rx-doc" size={34} /></span>
            <p className="text-muted">Upload one before you order. No prescription? Place the order and a registered doctor can call you to assess.</p>
            <Btn href="/upload-rx" icon="rx-up">Upload prescription</Btn>
            <Link href="/consult" className="t-btn-s flex min-h-11 items-center text-green">Need a consultation? Talk to a registered doctor</Link>
          </div>
        </section>
      </main>
    );
  const e = rx.kind === "e";
  const ok = rx.status === "verified";
  const st = RX_STATUS[rx.status];
  const meds = rx.meds.map((m) => product(m)).filter(Boolean);
  const addAll = () => {
    const cart = { ...app.cart };
    meds.forEach((p) => { if (!cart[p!.id]) cart[p!.id] = 1; });
    app.set({ cart });
    app.notify(`${plural(meds.length, "medicine")} from your prescription in the cart`);
    router.push("/cart");
  };
  const when = fmtWhen;
  const linked = app.orders.filter((o) => o.rxId === rx.id);
  const waiting = linked.find((o) => o.status !== "cancelled" && o.rxPending && orderStage(o, Date.now()) < 3);
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <BrandHeader title={e ? "e-Prescription" : "Prescription"} back="/prescriptions" overlap>
        <p className="t-eyebrow mt-5 text-gold">{e ? (ok ? "Issued after a doctor call" : "Doctor call requested") : "Uploaded by you"}</p>
        <p className="t-hero">{ok ? <>Your prescription <span className="text-gold">is verified</span></> : rx.status === "rejected" ? (e ? <>No prescription <span className="text-gold">issued</span></> : <>Not <span className="text-gold">accepted</span></>) : <>Being <span className="text-gold">checked</span></>}</p>
      </BrandHeader>

      <section className="-mt-16 px-4">
        <div className="relative overflow-hidden rounded-3xl bg-surface shadow-sh2">
          <div className="flex items-center gap-3 border-b border-dashed border-line-2 p-4">
            <span className="t-h2 flex size-12 shrink-0 items-center justify-center rounded-xl bg-forest font-serif italic text-gold">Rx</span>
            <div className="min-w-0 flex-1"><p className="t-eyebrow text-green-700">{e ? "MedMate doctor" : "Your upload"}</p><p className="t-h3">#{rx.id}</p></div>
            <span className={`t-micro flex items-center gap-1 rounded-md px-2 py-0.5 ${st.cls}`}><Icon name={st.icon} size={12} />{st.label}</span>
          </div>
          {rx.status === "pending" && <p className="t-caption m-4 mb-0 rounded-xl bg-gold-50 p-3 text-gold-ink">{e ? `A registered doctor will call you${rx.consult ? ` (${rx.consult.mode === "video" ? "video" : "phone"} call)` : ""}, usually within 15 minutes, 8 AM to 11 PM. The doctor decides independently whether a prescription is right for you.` : "A registered pharmacist is checking it, usually within 30 minutes, 8 AM to 11 PM."} We will notify you.</p>}
          {rx.status === "rejected" && <p className="t-caption m-4 mb-0 flex items-start gap-2 rounded-xl bg-red-bg p-3 text-red"><Icon name="alert" size={14} className="mt-px shrink-0" /><span>{rx.note && <><b>Reason:</b> {rx.note} </>}{e ? "The doctor decided a prescription was not right for you on this call. You can upload one you already have, or cancel the order before packing at no charge." : `Upload a clearer copy that shows the doctor’s name, registration number, date and signature${waiting ? ", or ask for a doctor call for your order" : ""}.`}</span></p>}
          <div className="flex gap-3 p-4 pb-0">
            <div className="min-w-0 flex-1 rounded-2xl bg-mint-50 p-3"><p className="t-caption text-muted">{ok ? (e ? "Prescribed by" : "Checked by") : e ? "Requested" : "Sent"}</p><p className="t-title truncate">{ok ? rx.doctor?.name || rx.by : when(rx.at)}</p>{ok && rx.doctor?.reg && <p className="t-caption text-muted">Reg. {rx.doctor.reg}</p>}</div>
            <div className="min-w-0 flex-1 rounded-2xl bg-mint-50 p-3"><p className="t-caption text-muted">{ok ? "Verified" : "Status"}</p><p className="t-title">{ok && rx.verifiedAt ? when(rx.verifiedAt) : st.label}</p></div>
          </div>
          <div className="p-4">
            <p className="t-eyebrow mb-1 text-muted">{plural(rx.meds.length, "medicine")} covered</p>
            {meds.length < rx.meds.length && <p className="t-caption text-muted">Some medicines on this prescription are not listed in the catalogue.</p>}
            {meds.length === 0 && rx.meds.length === 0 && <p className="t-caption text-muted">The pharmacist will list the medicines once the prescription is checked.</p>}
            <div className="divide-y divide-line">
              {meds.map((p, i) => {
                const line = rx.lines?.find((l) => l.productId === p!.id);
                return (
                  <div key={p!.id} className="flex items-center gap-3 py-3">
                    <span className="t-micro flex size-6 shrink-0 items-center justify-center rounded-full bg-forest text-gold">{i + 1}</span>
                    <span className="art-bg flex size-12 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p!} scale={0.45} className="size-full" /></span>
                    <div className="min-w-0 flex-1"><p className="t-title flex items-center gap-1.5"><span className="truncate">{p!.name}</span>{p!.rx && <span className="t-micro shrink-0 rounded bg-red-bg px-1 text-red">Rx</span>}</p><p className="t-caption text-muted">{line?.label ?? p!.sub}</p></div>
                  </div>
                );
              })}
            </div>
          </div>
          {rx.fileId && (
            <Link href={`/prescriptions/file/${rx.id}`} className="flex min-h-12 items-center gap-2 border-t border-dashed border-line-2 px-4 py-3 text-green">
              <Icon name="image" size={16} /><span className="t-btn-s flex-1">Open the file you sent</span><Icon name="chev-r" size={14} className="text-faint" />
            </Link>
          )}
          {linked.length > 0 && (
            <div className="flex flex-col border-t border-dashed border-line-2 px-4 py-2">
              <p className="t-eyebrow pt-1 text-muted">Used for</p>
              {linked.map((o) => (
                <Link key={o.id} href={`/track/${o.id}`} className="t-body-s flex min-h-11 items-center gap-2 text-ink-2">
                  <Icon name="bag" size={16} className="text-green-700" /><span className="flex-1">Order #{o.id} · {when(o.at)}</span>
                  <span className={`t-micro rounded-md px-2 py-0.5 ${o.status === "cancelled" ? "bg-surface-2 text-ink-2" : o.rxPending ? "bg-gold-50 text-gold-ink" : "bg-mint-100 text-green-700"}`}>{o.status === "cancelled" ? "Cancelled" : o.rxPending ? "On hold" : "Dispensed"}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
      {ok && <p className="t-caption mx-4 rounded-xl border border-line bg-surface p-3 text-ink-2">How long a prescription stays valid depends on its date and the doctor’s instructions. The pharmacist confirms it for each order and may ask for a fresh one.</p>}
      {rx.status === "rejected" && waiting && <section className="px-4">{e ? <Btn block variant="secondary" href={`/track/${waiting.id}`}>Cancel or track order #{waiting.id}</Btn> : <Btn block variant="secondary" icon="phone" href={`/consult/${waiting.id}`}>Ask for a doctor call for #{waiting.id}</Btn>}</section>}
      <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0" />{ok ? "The pharmacy can dispense these medicines against this prescription. Saved to My Prescriptions and shared only with the pharmacy that fulfils your order." : waiting ? `Order #${waiting.id} is held by the pharmacy until this is verified.` : "Shared only with the reviewing pharmacist or doctor and the pharmacy that fulfils your order."}</p>
      <ActionBar>
        {ok ? <Btn size={52} block chevron disabled={meds.length === 0} onClick={addAll}>Add these medicines to cart</Btn> : rx.status === "rejected" ? <Btn size={52} block icon="rx-up" href={waiting ? `/upload-rx?order=${waiting.id}` : "/upload-rx"}>{e ? "Upload a prescription" : "Upload a clearer copy"}</Btn> : <Btn size={52} block variant="secondary" href={waiting ? `/track/${waiting.id}` : "/orders"}>{waiting ? `Track order #${waiting.id}` : "See my orders"}</Btn>}
        {ASSISTANT_ENABLED && ok && <Btn variant="ghost" block icon="pill" href="/schedule/from-rx">Set up medicine reminders</Btn>}
      </ActionBar>
    </main>
  );
}

export default function EPrescription() {
  return <Guard><RxScreen /></Guard>;
}
