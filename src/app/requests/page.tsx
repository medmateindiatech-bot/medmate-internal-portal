"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, BrandHeader, Btn, EmptyState, Guard, Icon, Modal, Note, ProductArt } from "@/components/ui";
import { inr, product } from "@/lib/data";
import { REQUEST_EXAMPLE, REQUEST_REPLY, REQUEST_STATUS, openRequest, type MedRequest } from "@/lib/requests";
import { useApp } from "@/lib/store";

const when = (r: MedRequest) => {
  if (r.when.kind === "asap") return "As soon as it’s arranged";
  const d = new Date(r.when.date + "T12:00:00");
  return `${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}, ${r.when.slot}`;
};
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

function RequestCard({ r, onCancel }: { r: MedRequest; onCancel: () => void }) {
  const app = useApp();
  const p = r.productId ? product(r.productId) : undefined;
  const st = REQUEST_STATUS[r.status];
  const rx = r.rxId ? app.rxs.find((x) => x.id === r.rxId) : undefined;
  const steps: MedRequest["status"][] = ["submitted", "checking", r.status === "unavailable" ? "unavailable" : "available", "confirmed", "delivered"];
  return (
    <article className="mx-4 flex flex-col gap-3 rounded-2xl border border-mint-200 bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="art-bg flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl p-1">{p ? <ProductArt p={p} className="size-full" /> : <Icon name="pill" size={24} className="text-green-700" />}</span>
        <div className="min-w-0 flex-1">
          <p className="t-title">{r.name} <span className="text-muted">× {r.qty}</span></p>
          {r.details && <p className="t-caption text-muted">{r.details}</p>}
          <p className="t-caption text-muted">#{r.id} · sent {ago(r.at)}</p>
        </div>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>

      {r.status !== "cancelled" && (
        <ol className="flex items-center gap-1" aria-label="Progress">
          {steps.map((s, i) => {
            const done = !!r.times[s];
            return (
              <li key={s} className="flex flex-1 items-center gap-1">
                <span className={`h-1.5 flex-1 rounded-full ${done ? (s === "unavailable" ? "bg-red" : "bg-green") : "bg-line"}`} />
                <span className="sr-only">{REQUEST_STATUS[s].label}: {done ? "done" : "to do"}</span>
                {i === steps.length - 1 && null}
              </li>
            );
          })}
        </ol>
      )}
      <p className="t-caption text-ink-2">{st.sub}.</p>

      {openRequest(r) && r.rx !== "no" && !rx && app.rxs[0] && app.rxs[0].at >= r.at - 60_000 && (
        <button type="button" onClick={() => { app.attachRequestRx(r.id, app.rxs[0].id); app.notify(`Prescription #${app.rxs[0].id} attached`); }} className="t-btn-s flex min-h-11 items-center gap-2 self-start rounded-xl border border-green px-3 text-green-700"><Icon name="rx-doc" size={16} />Attach prescription #{app.rxs[0].id}</button>
      )}
      <dl className="t-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-ink-2">
        <dt className="text-muted">Wanted</dt><dd>{when(r)}</dd>
        <dt className="text-muted">Prescription</dt><dd>{r.rx === "no" ? "Not needed" : rx ? `#${rx.id} attached` : r.rx === "yes" ? <>Needed · not attached yet{openRequest(r) && <> · <Link href="/upload-rx?next=%2Frequests" className="font-bold text-green underline">Upload</Link></>}</> : "Not sure"}</dd>
      </dl>

      {r.status === "available" && r.offer && (
        <div className="flex flex-col gap-2 rounded-xl bg-mint-50 p-3">
          <p className="t-title">{inr(r.offer.price)} <span className="t-caption text-muted">for {r.qty}, delivery included</span></p>
          <p className="t-caption text-ink-2">Delivery {r.offer.deliverBy}{r.offer.pharmacy ? ` · from ${r.offer.pharmacy}` : ""}</p>
          {r.offer.note && <p className="t-caption text-ink-2">{r.offer.note}</p>}
          {r.rx === "yes" && !rx && <p className="t-caption text-red">A valid prescription is needed before delivery. <Link href="/upload-rx?next=%2Frequests" className="font-bold underline">Upload it</Link></p>}
          <div className="flex gap-2">
            <Btn block onClick={() => { if (app.setRequestStatus(r.id, "confirmed")) app.notify("Confirmed. The team is arranging it; pay cash on delivery."); }}>Confirm · pay on delivery</Btn>
          </div>
        </div>
      )}
      {r.status === "available" && r.offer && <p className="t-caption text-muted">Not confirming? Cancel the request below. Nothing has been charged.</p>}
      {r.status === "unavailable" && (
        <div className="flex flex-col gap-2 rounded-xl bg-red-bg/60 p-3">
          <p className="t-caption text-ink-2">{r.reason || "The team could not find it with pharmacies or distributors right now."}</p>
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" href={`/search?q=${encodeURIComponent(r.name)}`}>Search similar</Btn>
            <Btn variant="ghost" href="/consult">Need a consultation?</Btn>
          </div>
        </div>
      )}
      {r.status === "confirmed" && <p className="t-caption flex items-start gap-1.5 rounded-xl bg-mint-50 px-3 py-2 text-green-700"><Icon name="scooter" size={16} className="shrink-0" /><span className="min-w-0">Being arranged{r.offer ? ` · delivery ${r.offer.deliverBy} · ${inr(r.offer.price)} cash on delivery` : ""}</span></p>}

      {openRequest(r) && r.status !== "confirmed" && (
        <button type="button" onClick={onCancel} className="t-btn-s flex min-h-11 items-center self-start text-red">Cancel request</button>
      )}
      {r.status === "confirmed" && <p className="t-caption text-muted">Need to change or cancel? <Link href="/help" className="font-bold text-green">Contact support</Link></p>}
    </article>
  );
}

function Requests() {
  const app = useApp();
  const [fresh, setFresh] = useState<string | null>(null);
  const [cancel, setCancel] = useState<MedRequest | null>(null);
  useEffect(() => { setFresh(new URLSearchParams(window.location.search).get("new")); }, []);
  const list = [...app.requests].sort((a, b) => Number(openRequest(b)) - Number(openRequest(a)) || b.at - a.at);
  const open = list.filter(openRequest).length;
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="My medicine requests" back="/account">
        <p className="t-hero mt-5">Medicines we <span className="text-gold">source for you</span></p>
        <p className="t-body-s mt-1 text-mint-200">{list.length ? `${open} open · ${list.length} in all` : "When nothing nearby has a medicine, ask the MedMate team to find it."}</p>
      </BrandHeader>

      {fresh && list.some((r) => r.id === fresh) && (
        <div className="mx-4 flex items-start gap-3 rounded-2xl border-[1.5px] border-green bg-surface p-4" role="status">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green text-white"><Icon name="check" /></span>
          <div><p className="t-title">Request #{fresh} sent</p><p className="t-caption text-ink-2">{REQUEST_REPLY} You’ll see the answer here and in notifications.</p></div>
        </div>
      )}

      <div className="mx-4"><Btn block variant="secondary" icon="plus" href="/request-medicine">Request another medicine</Btn></div>

      {list.length === 0 ? (
        <EmptyState icon="search" title="No requests yet" text={`${REQUEST_EXAMPLE} Nothing is ordered until you confirm the price.`}>
          <Btn href="/request-medicine">Request a medicine</Btn>
        </EmptyState>
      ) : list.map((r) => <RequestCard key={r.id} r={r} onCancel={() => setCancel(r)} />)}

      <div className="mx-4"><Note>MedMate does not promise every medicine can be found. Prescription medicines are delivered only against a valid prescription.</Note></div>

      {cancel && (
        <Modal onClose={() => setCancel(null)}>
          <p className="t-h3 text-center">Cancel request #{cancel.id}?</p>
          <p className="t-caption text-center text-ink-2">The team stops looking for {cancel.name}. Nothing has been charged.</p>
          <div className="flex w-full gap-2">
            <Btn variant="secondary" block onClick={() => setCancel(null)}>Keep it</Btn>
            <Btn variant="danger" block onClick={() => { if (app.setRequestStatus(cancel.id, "cancelled")) app.notify("Request cancelled"); setCancel(null); }}>Cancel request</Btn>
          </div>
        </Modal>
      )}
    </main>
  );
}

export default function Page() {
  return <Guard needAddress={false}><Requests /></Guard>;
}
