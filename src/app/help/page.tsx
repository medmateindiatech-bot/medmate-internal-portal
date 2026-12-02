"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Guard, Icon } from "@/components/ui";
import { COUPONS, EXPRESS_FEE, FAQS, FAR_EXTRA_MIN, FAR_FEE, HANDLING, MAX_KM, NEAR_KM, SECOND_PICKUP_FEE, inr, pharmacy } from "@/lib/data";
import { ORDER_REWARD, orderItems, orderStage, useApp, type Order } from "@/lib/store";
import { GRIEVANCE_EMAIL, GRIEVANCE_OFFICER, SUPPORT_EMAIL, SUPPORT_HOURS, SUPPORT_PHONE, hasSupport, mailHref, prettyPhone, telHref, waHref } from "@/lib/contact";

type Topic = "orders" | "delivery" | "rx" | "pay" | "offers" | "account";
const TOPICS: [Topic, string, string][] = [
  ["orders", "bag", "Orders"], ["delivery", "scooter", "Delivery"], ["rx", "rx-doc", "Prescriptions"],
  ["pay", "wallet", "Payments & refunds"], ["offers", "percent", "Offers"], ["account", "user", "Account & privacy"],
];
const flat50 = COUPONS.FLAT50;

/**
 * FAQs written against what the app does today. Shared answers from lib/data (FAQS) are reused where they match;
 * the doctor-call answer is written here so it never promises a prescription.
 */
const ALL: [Topic, string, string][] = [
  ["delivery", FAQS[0][0], FAQS[0][1]],
  ["delivery", "What are the delivery charges?", `Each pharmacy sets its own delivery fee, and some have no delivery fee, or none above a minimum order. You see it on the store card and in the bill before you order. Express adds ${inr(EXPRESS_FEE)}. A ${inr(HANDLING)} handling charge applies to every order.`],
  ["delivery", FAQS[2][0], `Yes. If your pharmacy is missing an item, checkout can add a second or third nearby pickup for ${inr(SECOND_PICKUP_FEE)} each, and one rider brings everything.`],
  ["delivery", "Why does one option say it takes longer?", `Pharmacies more than ${NEAR_KM} km away can still deliver, up to ${MAX_KM} km, for ${inr(FAR_FEE)} more and about ${FAR_EXTRA_MIN} minutes longer. The card always shows the extra time and fee before you choose.`],
  ["delivery", "Which areas do you deliver to?", "Bengaluru only for now, to pincodes starting with 560. Add your address with a landmark and a number the rider can call."],
  ["orders", "Can I cancel an order?", "Yes, free of charge until the pharmacy starts packing. Open the order from My orders and tap Cancel. Once packing starts, contact us and we will help."],
  ["orders", "An item is missing or wrong. What do I do?", "Open the order from My orders and tap Help, or contact us below with the order number. Don’t take a medicine you were not expecting. Check it with the pharmacist first."],
  ["orders", "How do I reorder?", "Open My orders and tap Reorder on a past order. Items go back into your cart and you pick the pharmacy again at checkout."],
  ["rx", "What if a medicine needs a prescription?", "Prescription-only items need a valid prescription, checked by a registered pharmacist. Upload a photo or PDF at checkout. If you don’t have one, you can ask for a doctor call after ordering."],
  ["rx", "How does the doctor call work?", "Need a consultation? Talk to a registered doctor by video or audio. The doctor decides independently, based on the call, whether a prescription is appropriate. The pharmacy holds prescription items until a valid prescription is verified."],
  ["rx", "Why was my prescription not accepted?", "Usually it is blurred, cut off, expired, or does not show the doctor’s name, registration number, date or the medicine. Upload a clearer copy from the order page."],
  ["pay", "Which payment methods can I use?", "Cash on Delivery for now, so nothing is charged until your medicines reach you. Online payment will be added later."],
  ["pay", FAQS[3][0], FAQS[3][1]],
  ["pay", "What is MedMate Money?", `Rewards credit you earn on orders and referrals: ${inr(ORDER_REWARD)} on every order and ₹100 when a friend you invite gets their first delivery. Turn it on at checkout to use it.`],
  ["offers", "Why isn’t my coupon working?", `Only one coupon applies per order, and some need a minimum order value. ${flat50 ? `${flat50.code} needs ${inr(399)} or more.` : ""}`.trim()],
  ["offers", "Do I get offers by SMS or notification?", "Only if you turned on Offers and reminders. Order updates come either way. Change it in Account → Privacy and permissions."],
  ["account", "How do I change my delivery address?", "Tap the address at the top of Home, or Change at checkout, and pick or add an address. You can edit or delete saved addresses there too."],
  ["account", "How do I add family members?", "Account → Family members → Add family member. Add their relation and name, and optionally age, conditions and allergies, then set up their medicine reminders."],
  ["account", "What is an ABHA health ID?", "Your Ayushman Bharat Health Account. Linking it in MedMate is coming soon, once our registration with the Ayushman Bharat Digital Mission is approved."],
  ["account", "How do I download or delete my data?", "Account → Privacy and permissions. Download a copy as a file, change any consent, or delete your account. Deleting erases your personal data, apart from records the law requires us to keep."],
  ["account", "Is my health information safe?", "It is used only to fill your orders, shared only with the pharmacy, pharmacist or doctor involved, never used for ads and never sold. See the Privacy Policy for details."],
  ["orders", FAQS[4][0], FAQS[4][1]],
];

/** What people usually need help with on one order. Each opens the configured contact channel with the order number filled in. */
const ISSUES: [string, string][] = [["alert", "Item missing or wrong"], ["clock", "Delivery is late"], ["rx-doc", "Prescription question"], ["cash", "Bill or refund"]];

function OrderHelp({ o }: { o: Order }) {
  const [open, setOpen] = useState(false);
  const now = Date.now();
  const cancelled = o.status === "cancelled";
  const stage = orderStage(o, now);
  const live = !cancelled && stage < 3;
  const when = new Date(o.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const msg = (issue: string) => `Hi MedMate, I need help with order #${o.id} (${issue}).`;
  const channel = waHref() ? (i: string) => waHref(msg(i)) : SUPPORT_EMAIL ? (i: string) => mailHref(`Order #${o.id}: ${i}`) : null;
  return (
    <div className="rounded-2xl border border-mint-200 bg-surface">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="press flex w-full items-center gap-3 p-3.5 text-left">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${live ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={o.rxPending ? "rx-doc" : live ? "scooter" : "bag"} /></span>
        <span className="min-w-0 flex-1">
          <span className="t-eyebrow block text-green-700">{cancelled ? "Cancelled" : o.rxPending ? "Waiting for prescription" : live ? "In progress" : "Delivered"} · {when}</span>
          <span className="t-title block truncate">#{o.id} · {pharmacy(o.phId).name}</span>
          <span className="t-caption block text-muted">{orderItems(o)} {orderItems(o) === 1 ? "item" : "items"} · {inr(o.total)}</span>
        </span>
        <Icon name="chev-d" size={20} className={`shrink-0 text-faint transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="anim-fade flex flex-col gap-2 border-t border-line p-3.5">
          <Link href={`/track/${o.id}`} className="press t-btn-s flex h-11 items-center justify-center gap-1 rounded-xl bg-mint-100 text-green-700">{live ? "Track, cancel or get help on the order page" : "Open the order"}<Icon name="chev-r" size={14} /></Link>
          {channel && !cancelled && (
            <div className="grid grid-cols-2 gap-2">
              {ISSUES.map(([ic, l]) => (
                <a key={l} href={channel(l)} target={waHref() ? "_blank" : undefined} rel="noreferrer" className="press t-caption flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 py-2 text-ink-2"><Icon name={ic} size={16} className="shrink-0 text-green-700" />{l}</a>
              ))}
            </div>
          )}
          {!cancelled && stage < 1 && <p className="t-caption text-muted">Not packed yet, so you can still cancel free of charge from the order page.</p>}
        </div>
      )}
    </div>
  );
}

function HelpScreen() {
  const app = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState<Topic | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const recent = app.authed ? app.orders.slice(0, 3) : [];
  const term = q.trim().toLowerCase();
  const words = term.split(/\s+/).filter(Boolean);
  const list = ALL.filter(([t, question, a]) => (!topic || t === topic) && words.every((w) => (question + " " + a).toLowerCase().includes(w)));
  const wa = waHref(recent[0] ? `Hi MedMate, I need help with order #${recent[0].id}` : "Hi MedMate, I need help");

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-6 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">Help and support</h1>
        </div>
        <p className="t-hero mt-5">How can we <span className="text-gold">help you?</span></p>
        <label className="mt-3 flex h-12 items-center gap-2.5 rounded-xl bg-surface pl-3.5 text-ink shadow-sh2">
          <Icon name="search" className="text-muted" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setOpen(null); }} placeholder="Search, for example refund or prescription" aria-label="Search help" className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" />
          {q && <button type="button" aria-label="Clear search" className="flex size-11 shrink-0 items-center justify-center" onClick={() => setQ("")}><Icon name="x" size={20} className="text-muted" /></button>}
        </label>
      </section>

      {recent.length > 0 && (
        <section className="flex flex-col gap-2.5 px-4" aria-labelledby="h-orders">
          <div className="flex items-center px-1"><p id="h-orders" className="t-eyebrow flex-1 text-green-700">Help with an order</p><Link href="/orders" className="t-btn-s -my-2 flex min-h-11 items-center gap-0.5 text-green">All orders<Icon name="chev-r" size={14} /></Link></div>
          {recent.map((o) => <OrderHelp key={o.id} o={o} />)}
        </section>
      )}

      <section className="flex flex-col gap-2.5 px-4" aria-labelledby="h-topics">
        <p id="h-topics" className="t-eyebrow px-1 text-green-700">Browse by topic</p>
        <div className="grid grid-cols-3 gap-2.5">
          {TOPICS.map(([k, ic, l]) => {
            const on = topic === k;
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => { setTopic(on ? null : k); setOpen(null); }} className={`press flex flex-col items-center gap-2 rounded-2xl p-3 text-center ${on ? "bg-forest text-white" : "border border-mint-200 bg-surface"}`}>
                <span className={`flex size-10 items-center justify-center rounded-xl ${on ? "bg-white/10 text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={ic} /></span>
                <span className="t-caption leading-tight">{l}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mx-4 rounded-2xl border border-mint-200 bg-surface px-4 pb-1 pt-4" aria-labelledby="h-faq">
        <div className="flex items-center gap-2">
          <h2 id="h-faq" className="t-h3 flex-1">{topic ? TOPICS.find(([k]) => k === topic)![2] : term ? "Matching" : "Frequently"} <span className="text-green">{topic || term ? "questions" : "asked"}</span></h2>
          {(topic || term) && <button type="button" onClick={() => { setTopic(null); setQ(""); }} className="t-btn-s -my-2 flex min-h-11 items-center text-green">Show all</button>}
        </div>
        {(topic || term) && <p className="t-caption text-muted">{list.length} {list.length === 1 ? "answer" : "answers"}</p>}
        <div className="divide-y divide-line">
          {list.map(([, question, a]) => {
            const on = open === question;
            const pid = `faq-${ALL.findIndex(([, x]) => x === question)}`;
            return (
              <div key={question}>
                <button type="button" aria-expanded={on} aria-controls={pid} onClick={() => setOpen(on ? null : question)} className="flex min-h-11 w-full items-center gap-2 py-3 text-left">
                  <span className="t-title flex-1">{question}</span>
                  <span className={`flex size-7 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${on ? "rotate-180 bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name="chev-d" size={14} /></span>
                </button>
                {on && <p id={pid} className="t-body-s anim-fade -mt-1 pb-3.5 text-ink-2">{a}</p>}
              </div>
            );
          })}
          {list.length === 0 && <p className="t-body-s py-8 text-center text-muted">No answers match “{q.trim()}”. Try another word{hasSupport ? ", or contact us below" : ""}.</p>}
        </div>
      </section>

      <section className="flex flex-col gap-2.5 px-4" aria-labelledby="h-contact">
        <p id="h-contact" className="t-eyebrow px-1 text-green-700">Still need help?</p>
        <Link href="/help/chat" className="press flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="chat" /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">Chat with us</span><span className="t-caption text-muted">A person from MedMate replies in the app</span></span>
          <Icon name="chev-r" size={20} className="text-faint" />
        </Link>
        {hasSupport ? (
          <>
            <div className="flex gap-3">
              {wa && (
                <a href={wa} target="_blank" rel="noreferrer" className="press flex min-w-0 flex-1 flex-col items-start gap-2 rounded-2xl bg-forest p-4 text-left text-white">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name="chat" /></span>
                  <span className="t-title">WhatsApp us</span><span className="t-caption text-mint-200">Usually the quickest</span>
                </a>
              )}
              {telHref && (
                <a href={telHref} className="press flex min-w-0 flex-1 flex-col items-start gap-2 rounded-2xl bg-gradient-to-br from-gold to-gold-200 p-4 text-left text-forest">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="phone" /></span>
                  <span className="t-title">Call us</span><span className="t-caption">{prettyPhone(SUPPORT_PHONE)}</span>
                </a>
              )}
              {!wa && !telHref && SUPPORT_EMAIL && (
                <a href={mailHref(recent[0] ? `Help with order #${recent[0].id}` : "Help")} className="press flex min-w-0 flex-1 flex-col items-start gap-2 rounded-2xl bg-forest p-4 text-left text-white">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name="chat" /></span>
                  <span className="t-title">Email us</span><span className="t-caption break-all text-mint-200">{SUPPORT_EMAIL}</span>
                </a>
              )}
            </div>
            {SUPPORT_EMAIL && (wa || telHref) && <a href={mailHref(recent[0] ? `Help with order #${recent[0].id}` : "Help")} className="t-caption flex min-h-11 items-center gap-1.5 px-1 text-green"><Icon name="chat" size={14} />Or email {SUPPORT_EMAIL}</a>}
            <p className="t-caption flex items-start gap-1.5 px-1 text-muted"><Icon name="clock" size={14} className="shrink-0 mt-px" /><span className="min-w-0">Support hours: {SUPPORT_HOURS}</span></p>
          </>
        ) : (
          <p className="t-caption rounded-2xl border border-mint-200 bg-surface p-3.5 text-ink-2">Our support line is being set up. Until it is live, the pharmacy’s number on your order page is the fastest way to reach someone about a delivery.</p>
        )}
        <p className="t-caption flex items-start gap-2 rounded-2xl bg-red-bg p-3 text-red"><Icon name="alert" size={16} className="mt-px shrink-0" /><span>In a medical emergency, call <a href="tel:112" className="font-bold underline">112</a> or go to the nearest hospital. MedMate is not an emergency service.</span></p>
      </section>

      <section className="mx-4 flex flex-col gap-1.5 rounded-2xl border border-mint-200 bg-surface p-4" aria-labelledby="h-griev">
        <h2 id="h-griev" className="t-h3">Grievance <span className="text-green">Officer</span></h2>
        <p className="t-caption text-muted">If we have not solved a complaint, or it is about your personal data, you can write to our Grievance Officer. Complaints are acknowledged within 24 hours, and we aim to resolve them within 15 days.</p>
        {GRIEVANCE_OFFICER || GRIEVANCE_EMAIL ? (
          <div className="t-body-s mt-1 flex flex-col gap-0.5 text-ink-2">
            {GRIEVANCE_OFFICER && <p className="t-title text-ink">{GRIEVANCE_OFFICER}</p>}
            <p>Medmate India Technology Private Limited, Bengaluru</p>
            {GRIEVANCE_EMAIL && <a href={`mailto:${GRIEVANCE_EMAIL}?subject=${encodeURIComponent("Grievance")}`} className="flex min-h-11 items-center gap-1.5 break-all font-bold text-green"><Icon name="chat" size={14} />{GRIEVANCE_EMAIL}</a>}
          </div>
        ) : (
          <p className="t-caption mt-1 text-ink-2">The Grievance Officer’s details will be published here and in the Privacy Policy before launch.</p>
        )}
        <div className="mt-1 flex flex-wrap gap-2">
          {[["privacy", "Privacy Policy"], ["terms", "Terms"], ["payments", "Payments and Refunds"]].map(([k, l]) => <Link key={k} href={`/legal/${k}`} className="t-btn-s flex h-11 items-center rounded-full border border-line-2 px-3.5 text-green-700">{l}</Link>)}
        </div>
      </section>
    </main>
  );
}

export default function Help() {
  return <Guard guest><HelpScreen /></Guard>;
}
