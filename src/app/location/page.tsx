"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBar, Btn, Guard, Icon, Radio, Wordmark } from "@/components/ui";
import { lastFix, useAsk } from "@/components/permission";
import { PHARMACIES, etaLabel } from "@/lib/data";
import { type Address } from "@/lib/family";
import { useApp } from "@/lib/store";
import { readNext, withNext } from "./next";

/** Only Bengaluru is served today; every Bengaluru pincode starts with 560. Old addresses saved without a pincode are allowed. */
const outside = (a: Address) => /^\d{6}$/.test(a.pin) && !a.pin.startsWith("560");
const MAX = 20;

function LocationScreen() {
  const app = useApp();
  const router = useRouter();
  const ask = useAsk();
  const usable = app.addresses.filter((a) => !outside(a));
  const [sel, setSel] = useState(app.addressId ?? usable[0]?.id ?? "");
  const [finding, setFinding] = useState(false);
  // Checkout and other screens pass ?next= so choosing an address takes the customer back to them.
  const next = readNext();
  const first = !app.addressId;
  const none = app.addresses.length === 0;
  const chosen = app.addresses.find((a) => a.id === sel);
  const selOk = !!chosen && !outside(chosen);
  const save = () => {
    if (!selOk) return;
    app.set({ addressId: sel });
    if (sel !== app.addressId) app.notify(`Delivering to ${chosen!.label}`);
    router.replace(next ?? "/home");
  };
  const detect = async () => {
    if (finding) return;
    setFinding(true);
    const allowed = await ask("location");
    setFinding(false);
    if (!allowed) return app.notify("No problem. Pick or add an address below.");
    const f = lastFix;
    const near = f ? app.addresses.map((a) => ({ a, d: Math.hypot((a.lat - f.lat) * 111, (a.lng - f.lng) * 108) })).sort((x, y) => x.d - y.d)[0] : null;
    if (near && near.d < 0.3) { setSel(near.a.id); app.notify(`You are at ${near.a.label}`); }
    else router.push(`${withNext("/address/new", next)}#gps`);
  };
  const openNow = PHARMACIES.filter((p) => p.open);
  const full = app.addresses.length >= MAX;
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <section className="brand-zone rounded-b-[32px] px-4 pb-20 pt-4 text-white">
        <div className="flex min-h-11 items-center gap-3">
          {first ? <Wordmark size={26} dark /> : <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>}
          {!first && <h1 className="t-h3 flex-1">Delivery location</h1>}
        </div>
        {first ? <h1 className="t-hero mt-5">Where should we <span className="text-gold">deliver your order?</span></h1> : <p className="t-hero mt-5">Where should we <span className="text-gold">deliver your order?</span></p>}
        <p className="t-body-s mt-1 text-mint-200">{openNow.length} partner pharmacies open now · fastest in {etaLabel(Math.min(...openNow.map((p) => p.eta)))}</p>
      </section>

      <section className="-mt-16 px-4">
        <button type="button" onClick={detect} disabled={finding} aria-busy={finding} className="press flex w-full items-center gap-3 rounded-3xl bg-surface p-4 text-left shadow-sh2">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-forest text-gold"><Icon name="pin" size={24} /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">Use my current location</span><span className="t-caption block text-muted">{finding ? "Finding where you are…" : "Pins the exact spot for the rider. Only while the app is open."}</span></span>
          {finding ? <span className="spinner shrink-0" style={{ width: 20, height: 20, borderWidth: 2 }} aria-hidden /> : <span className="t-btn-s flex items-center gap-0.5 text-green">Detect<Icon name="chev-r" size={14} /></span>}
        </button>
      </section>

      <section className="flex flex-col gap-2.5 px-4" aria-labelledby="saved">
        <p id="saved" className="t-eyebrow px-1 text-green-700">{none ? "No addresses yet" : `Saved addresses · ${app.addresses.length}`}</p>
        {none && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-mint-300 bg-surface px-6 py-7 text-center">
            <span className="art-bg flex size-14 items-center justify-center rounded-full text-green"><Icon name="home" size={24} /></span>
            <p className="t-title">Add your first delivery address</p>
            <p className="t-caption text-muted">Flat or house number, area, a landmark and who receives the order. Takes under a minute.</p>
          </div>
        )}
        <div role="radiogroup" aria-label="Deliver to" className="flex flex-col gap-2.5">
          {app.addresses.map((a) => {
            const on = a.id === sel;
            const out = outside(a);
            const current = a.id === app.addressId;
            const who = [a.receiver, a.phone && `+91 ${a.phone.replace(/(\d{5})(\d+)/, "$1 $2")}`].filter(Boolean).join(" · ");
            return (
              <div key={a.id} className={`flex items-center gap-1 rounded-2xl pr-1 ${on ? "border-[1.5px] border-green bg-surface shadow-sh1" : "border border-mint-200 bg-surface"} ${out ? "opacity-80" : ""}`}>
                <button type="button" role="radio" aria-checked={on} aria-disabled={out} onClick={() => (out ? app.notify("We deliver only in Bengaluru for now") : setSel(a.id))} className="press flex min-w-0 flex-1 items-center gap-3 p-3.5 text-left">
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${on ? "bg-forest text-gold" : out ? "bg-surface-3 text-muted" : "bg-mint-100 text-green-700"}`}><Icon name={a.icon} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="t-title">{a.label}</span>
                      {current && <span className="t-micro rounded-md bg-gold px-1.5 py-px text-forest">DELIVERING HERE</span>}
                      {out && <span className="t-micro rounded-md bg-red-bg px-1.5 py-px text-red">Outside delivery area</span>}
                    </span>
                    <span className="t-caption line-clamp-2 block text-muted">{a.line}</span>
                    {who && <span className="t-caption mt-0.5 flex items-center gap-1 truncate text-ink-2"><Icon name="user" size={12} />{who}</span>}
                  </span>
                  {!out && <Radio on={on} />}
                </button>
                <Link href={withNext(`/address/${a.id}`, next)} aria-label={`Edit ${a.label} address`} className="press flex size-11 shrink-0 items-center justify-center rounded-full text-muted"><Icon name="edit" size={20} /></Link>
              </div>
            );
          })}
        </div>
        {full
          ? <p className="t-caption rounded-xl border border-line bg-surface p-3 text-center text-muted">You have saved {MAX} addresses, the most we keep. Edit or delete one to add another.</p>
          : <button type="button" onClick={() => router.push(withNext("/address/new", next))} className="press t-btn flex h-12 items-center justify-center gap-1.5 rounded-2xl border border-dashed border-green bg-surface text-green"><Icon name="plus" size={20} />Add new address</button>}
        <p className="t-caption flex items-start gap-2 px-1 text-muted"><Icon name="info" size={14} className="mt-px shrink-0 text-green-700" />We deliver across Bengaluru (pincodes starting 560) from licensed partner pharmacies nearby.</p>
      </section>
      <ActionBar><Btn size={52} block chevron disabled={none || !selOk} onClick={save}>{chosen && selOk ? `Deliver to ${chosen.label}` : "Choose an address"}</Btn></ActionBar>
    </main>
  );
}

export default function Location() {
  return <Guard needAddress={false}><LocationScreen /></Guard>;
}
