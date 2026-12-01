"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, CheckBox, Icon, Wordmark, forgetNextOnSignOut } from "@/components/ui";
import { CONSENT_VERSION, useApp } from "@/lib/store";

/** Ticks made before opening the Terms or Privacy Policy, restored on the way back. */
const DRAFT_KEY = "medmate-consent-draft";
const keepDraft = (d: { age: boolean; offers: boolean } | null) => { try { if (d) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); else sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } };

type Item = { icon: string; title: string; short: string; what: string[] };

/** Health information and usage data are part of the Terms the customer accepts. Offers are an optional, unticked box on the same screen. */
const INCLUDED: Item[] = [
  {
    icon: "rx-doc", title: "Health information", short: "Prescriptions, medicines you order and your schedule. Used to fill your orders. Never for ads.",
    what: [
      "What: prescriptions you upload, medicines you order, your medicine schedule and family health details you add.",
      "Who sees it: the pharmacy filling your order, the registered pharmacist who checks a prescription, and a doctor only if you start a consult.",
      "Never: used for advertising or sold.",
      "Change it: Account → Privacy and permissions → Health information. Medicines that need no prescription still work if you turn it off.",
    ],
  },
  {
    icon: "star", title: "Usage and activity", short: "Screens opened, searches and crash reports. Used to fix and improve MedMate. Never sold.",
    what: [
      "What: screens opened, searches, taps, and crash and speed information.",
      "Why: to find bugs, keep the service secure and make the app better.",
      "Never: used for ads, linked to your health information for anything else, or sold.",
      "Change it: Account → Privacy and permissions → Usage and activity. Nothing stops working if you turn it off.",
    ],
  },
];

const ALWAYS = [
  ["bag", "Order updates", "Order confirmed, packed, on the way, delivered. These come either way."],
  ["shield", "Your number and address", "Shared with the pharmacy and rider only for an order you place."],
];

function Explained({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name={item.icon} size={20} /></span>
      <div className="min-w-0 flex-1">
        <p className="t-title">{item.title}</p>
        <p className="t-caption text-muted">{item.short}</p>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="t-btn-s -my-1 flex min-h-11 items-center gap-1 text-green">
          {open ? "Hide details" : "What this means"}<Icon name="chev-d" size={14} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <ul className="anim-fade t-caption flex flex-col gap-1.5 rounded-xl bg-mint-50 p-3 text-ink-2">
            {item.what.map((w) => {
              const [lead, ...rest] = w.split(": ");
              return <li key={w}><b className="text-ink">{lead}:</b> {rest.join(": ")}</li>;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function Consent() {
  const app = useApp();
  const router = useRouter();
  const [age, setAge] = useState(false);
  const [offers, setOffers] = useState(false);
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as { age?: unknown; offers?: unknown } | null;
      if (d) { setAge(d.age === true); setOffers(d.offers === true); }
    } catch { /* storage blocked or unreadable */ }
  }, []);
  const tickAge = (v: boolean) => { setAge(v); setTried(false); keepDraft({ age: v, offers }); };
  const tickOffers = (v: boolean) => { setOffers(v); keepDraft({ age, offers: v }); };
  useEffect(() => {
    if (!app.ready) return;
    if (!app.authed) router.replace("/login");
    else if (app.consent.at && app.consent.version === CONSENT_VERSION) router.replace(app.addressId ? "/home" : "/location");
  }, [app.ready, app.authed, app.consent.at, app.consent.version, app.addressId, router]);

  const finish = () => {
    setTried(true);
    if (!age) return;
    keepDraft(null);
    app.setConsent({ at: Date.now(), version: CONSENT_VERSION, age: true, health: true, analytics: true, marketing: offers });
    router.replace(app.addressId ? "/home" : "/location");
  };
  const leave = async () => { setLeaving(true); keepDraft(null); forgetNextOnSignOut(); await app.logout(); router.replace("/login"); };
  const updated = !!app.consent.at && app.consent.version !== CONSENT_VERSION;

  if (!app.ready || !app.authed) return <main className="brand-zone flex flex-1 items-center justify-center" aria-busy="true"><span className="spinner" /></main>;
  return (
    <main className="brand-zone flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-6 pt-8 text-center text-white">
        <Wordmark size={26} dark />
        <span className="flex size-14 items-center justify-center rounded-full bg-white/10 text-gold" aria-hidden><Icon name="shield" size={24} /></span>
        <h1 className="t-hero">{updated ? <>Our Terms have <span className="text-gold">changed</span></> : <>Terms and <span className="text-gold">Conditions</span></>}</h1>
        <p className="t-body-s max-w-[320px] text-mint-200">{updated ? "Please read what is included and agree again to keep using MedMate." : "Here is what you agree to when you use MedMate, in plain words. You can change these later in Account."}</p>
        {app.phone && <p className="t-caption text-mint-200">Signed in as +91 {app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}</p>}
      </div>
      <div className="flex flex-col gap-4 rounded-t-[32px] bg-surface px-5 pb-8 pt-6">
        <section className="flex flex-col gap-3 rounded-2xl border border-mint-200 p-4" aria-labelledby="inc">
          <p id="inc" className="t-eyebrow text-green-700">Included in our Terms</p>
          {INCLUDED.map((it) => <Explained key={it.title} item={it} />)}
        </section>

        <section className="flex flex-col gap-2.5 px-1" aria-label="Always the case">
          {ALWAYS.map(([ic, t, d]) => (
            <p key={t} className="t-caption flex items-start gap-2.5 text-ink-2"><Icon name={ic} size={16} className="mt-px shrink-0 text-green-700" /><span><b className="text-ink">{t}.</b> {d}</span></p>
          ))}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl bg-mint-50 p-4" aria-label="Your choices">
          <CheckBox on={age} onChange={tickAge}>I am 18 years or older. <span className="text-muted">Required</span></CheckBox>
          {tried && !age && <p role="alert" className="t-caption -mt-1 pl-9 text-red">MedMate is only for people aged 18 and over. A parent or guardian can order for a child from their own account.</p>}
          <CheckBox on={offers} onChange={tickOffers}>Send me offers and refill reminders. <span className="text-muted">Optional · off unless you tick it. Order updates come either way.</span></CheckBox>
          <p className="t-caption text-muted">By tapping Agree and continue you accept our <Link href="/legal/terms" className="font-bold text-green underline">Terms and Conditions</Link>, including the use of your health information and usage data described there, and confirm you have read our <Link href="/legal/privacy" className="font-bold text-green underline">Privacy Policy</Link>.</p>
        </section>
        <Btn size={52} block chevron onClick={finish}>Agree and continue</Btn>
        <button type="button" disabled={leaving} onClick={leave} className="t-btn-s -mt-1 flex min-h-11 items-center justify-center text-muted">{leaving ? "Logging out…" : "I don’t agree, log me out"}</button>
        <p className="t-caption -mt-2 text-center text-muted">Version {CONSENT_VERSION}</p>
      </div>
    </main>
  );
}
