"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionBar, BrandHeader, Btn, Icon } from "@/components/ui";
import { inputCls } from "@/components/form";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";

const WHY = [
  ["pin", "Customers nearby", "People searching for medicines in your area see your shop and your stock."],
  ["scooter", "Delivery coordinated", "MedMate arranges the rider to pick up from your counter. No fleet of your own."],
  ["tag", "Your prices", "You set your own prices, within MRP."],
  ["user", "Your customers", "Your customers stay yours. Orders carry your pharmacy’s name."],
];
const STEPS = [
  ["chat", "Tell us about your shop", "Leave your details below. Our team calls you to explain how online orders work."],
  ["rx-doc", "Share your documents", "Drug licence, GST and your registered pharmacist’s details, checked before you go live."],
  ["box", "Set up your stock", "Add what you keep, with your prices, so customers see what is available."],
  ["bag", "Start getting orders", "Accept orders, pack them, and hand them to the rider."],
];
const NEED: [string, string][] = [
  ["Drug licence", "Form 20/21 or 20B/21B, valid and in the shop’s name"],
  ["GST registration", "GSTIN for the business"],
  ["Registered pharmacist", "Name and State Pharmacy Council registration of the pharmacist on duty"],
  ["Shop in Bengaluru", "A physical store with a counter the rider can collect from"],
  ["Bank account", "In the business or owner’s name, for payments"],
];

export default function Partner() {
  const app = useApp();
  const [shop, setShop] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState<"" | "new" | "again">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const errs = {
    shop: shop.trim().length < 3 ? "Enter the pharmacy name as on the drug licence" : "",
    phone: !phone ? "Enter a mobile number we can call" : !/^[6-9]\d{9}$/.test(phone) ? "Enter a valid 10-digit Indian mobile number" : "",
    area: !area.trim() ? "Enter the area, for example Jayanagar" : "",
  };
  const show = (k: keyof typeof errs) => (tried || (k === "phone" && phone.length === 10) ? errs[k] || undefined : undefined);
  const send = async () => {
    setTried(true);
    const first = (Object.keys(errs) as (keyof typeof errs)[]).find((k) => errs[k]);
    if (first) { document.getElementById(`p-${first}`)?.focus(); return; }
    if (busy) return;
    setBusy(true); setErr("");
    const r = await api<{ again?: boolean }>("/api/partner", { body: { shop: shop.trim(), phone, area: area.trim() } });
    setBusy(false);
    if (!r.ok) return setErr(r.error || "Could not send. Check your connection and try again.");
    setSent(r.data?.again ? "again" : "new");
    app.notify("Request received. Our team will call you.");
  };
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <BrandHeader title="Partner with us" overlap>
        <p className="t-eyebrow mt-5 text-gold">MedMate for pharmacies</p>
        <p className="t-display !text-[32px] !leading-9">Bring your pharmacy <span className="text-gold">online.</span></p>
        <p className="t-body-s mt-1 text-mint-200">For licensed neighbourhood pharmacies in Bengaluru. We bring nearby customers and arrange delivery. You keep doing what you do best.</p>
      </BrandHeader>

      <section className="-mt-16 px-4">
        <div className="flex divide-x divide-line rounded-3xl bg-surface py-4 text-center shadow-sh2">
          {[["Licensed", "Pharmacies only"], ["Bengaluru", "Now onboarding"], ["4 steps", "To go live"]].map(([a, b]) => <div key={b} className="min-w-0 flex-1 px-1"><p className="t-h3 text-forest">{a}</p><p className="t-caption text-muted">{b}</p></div>)}
        </div>
      </section>

      <section className="flex flex-col gap-2.5 px-4" aria-labelledby="why">
        <p id="why" className="t-eyebrow px-1 text-green-700">Why partner with us</p>
        <div className="grid grid-cols-2 gap-2.5">
          {WHY.map(([ic, t, s], i) => (
            <div key={t} className={`flex flex-col gap-2 rounded-2xl p-3.5 ${i === 0 ? "bg-forest text-white" : "border border-mint-200 bg-surface"}`}>
              <span className={`flex size-10 items-center justify-center rounded-xl ${i === 0 ? "bg-white/10 text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={ic} /></span>
              <p className="t-title">{t}</p>
              <p className={`t-caption ${i === 0 ? "text-mint-200" : "text-muted"}`}>{s}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-4 rounded-2xl border border-mint-200 bg-surface p-4" aria-labelledby="how">
        <h2 id="how" className="t-h3 mb-3">How it <span className="text-green">works</span></h2>
        <ol>
          {STEPS.map(([ic, t, s], i) => (
            <li key={t} className="flex gap-3">
              <span className="flex flex-col items-center">
                <span className={`flex size-10 items-center justify-center rounded-xl ${i === STEPS.length - 1 ? "bg-gold text-forest" : "bg-forest text-gold"}`}><Icon name={ic} /></span>
                {i < STEPS.length - 1 && <span className="min-h-4 w-0.5 flex-1 bg-mint-300" />}
              </span>
              <span className="min-w-0 flex-1 pb-3 pt-0.5"><span className="t-title block">{t}</span><span className="t-caption text-muted">{s}</span></span>
              <span className="t-micro shrink-0 pt-1 text-muted">STEP {i + 1}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-4 flex flex-col gap-2.5 rounded-2xl bg-gradient-to-br from-gold to-gold-200 p-4 text-forest" aria-labelledby="need">
        <h2 id="need" className="t-h3">What you need</h2>
        <ul className="flex flex-col gap-2">
          {NEED.map(([n, d]) => <li key={n} className="flex items-start gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" /><span><span className="t-title block">{n}</span><span className="t-caption block">{d}</span></span></li>)}
        </ul>
        <p className="t-caption border-t border-forest/15 pt-2">Prescription medicines are dispensed only by a registered pharmacist, against a valid prescription. Medicines the law bans from online sale are never listed.</p>
      </section>

      <section className="mx-4 flex flex-col gap-3 rounded-2xl border border-mint-200 bg-surface p-4" aria-labelledby="reg">
        <h2 id="reg" className="t-h3">Register your <span className="text-green">interest</span></h2>
        {sent ? (
          <div className="flex flex-col gap-2 rounded-xl bg-mint-50 p-3.5" role="status">
            <p className="t-title flex items-center gap-2"><span className="flex size-7 items-center justify-center rounded-full bg-green text-white"><Icon name="check" size={14} /></span>{sent === "again" ? "We already have your request" : "Request received"}</p>
            <p className="t-body-s text-ink-2">{sent === "again" ? `We have a recent request from +91 ${phone.replace(/(\d{5})(\d+)/, "$1 $2")}. Our team will call you, no need to send it again.` : `Thanks. Our team will call ${shop.trim()} on +91 ${phone.replace(/(\d{5})(\d+)/, "$1 $2")} to explain how it works and what to send.`}</p>
            <p className="t-caption text-muted">Keep your drug licence, GST and pharmacist details ready for the call.</p>
          </div>
        ) : (
          <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <label className="flex flex-col gap-1.5" htmlFor="p-shop">
              <span className="t-caption text-ink-2">Pharmacy name</span>
              <input id="p-shop" value={shop} onChange={(e) => setShop(e.target.value.slice(0, 120))} placeholder="As on your drug licence" autoComplete="organization" aria-invalid={!!show("shop")} className={`${inputCls} ${show("shop") ? "border-red" : ""}`} />
              {show("shop") && <span className="t-caption text-red">{show("shop")}</span>}
            </label>
            <label className="flex flex-col gap-1.5" htmlFor="p-area">
              <span className="t-caption text-ink-2">Area in Bengaluru</span>
              <input id="p-area" value={area} onChange={(e) => setArea(e.target.value.slice(0, 120))} placeholder="For example Jayanagar 4th Block" autoComplete="address-level3" aria-invalid={!!show("area")} className={`${inputCls} ${show("area") ? "border-red" : ""}`} />
              {show("area") && <span className="t-caption text-red">{show("area")}</span>}
            </label>
            <label className="flex flex-col gap-1.5" htmlFor="p-phone">
              <span className="t-caption text-ink-2">Owner’s or manager’s mobile number</span>
              <span className={`flex h-12 items-center gap-2.5 rounded-xl border bg-surface px-3.5 focus-within:border-green focus-within:ring-[3px] focus-within:ring-mint-200 ${show("phone") ? "border-red" : "border-line-2"}`}>
                <span className="t-body text-ink-2" aria-hidden>+91</span><span className="h-5 w-px bg-line-2" aria-hidden />
                <input id="p-phone" type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98450 12345" aria-invalid={!!show("phone")} className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" />
              </span>
              {show("phone") && <span className="t-caption text-red">{show("phone")}</span>}
            </label>
            <p className="t-caption text-muted">We use this number only to call you about partnering with MedMate. See our <Link href="/legal/privacy" className="font-bold text-green underline">Privacy Policy</Link>.</p>
          </form>
        )}
      </section>
      <ActionBar>
        {err && <p className="t-caption mb-2 text-center font-bold text-red" role="alert">{err}</p>}
        <Btn size={52} block chevron={!sent && !busy} disabled={!!sent || busy} onClick={send}>{sent ? "Request received" : busy ? "Sending…" : "Register your interest"}</Btn>
      </ActionBar>
    </main>
  );
}
