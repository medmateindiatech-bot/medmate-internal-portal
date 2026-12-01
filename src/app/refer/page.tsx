"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionBar, Btn, Guard, Icon } from "@/components/ui";
import { contactsSupported, useAsk } from "@/components/permission";
import { useBack } from "@/components/nav";
import { inr } from "@/lib/data";
import { useApp } from "@/lib/store";

const STEPS = [
  ["share", "Share your code", "Send your invite to friends and family who have not ordered on MedMate before."],
  ["percent", "They save ₹100", "On health products in their first order above ₹199. Prescription medicines are never discounted."],
  ["wallet", "You get ₹100", "Added to your MedMate Money once their first order is delivered."],
];
const TERMS = [
  "For new MedMate customers only: your friend must not have ordered on MedMate before.",
  "Your friend’s ₹100 applies to health products (over-the-counter items) in a first order above ₹199. It never applies to prescription medicines.",
  "Your ₹100 is added to MedMate Money after your friend’s first order is delivered, usually within 7 days. A cancelled order does not count.",
  "Rewards are added by our team for now. Friends who join are not yet listed in the app.",
  "MedMate Money can be used at checkout for part or all of an order.",
];
/** A stable code per account, derived from the phone number so it survives reinstalls. */
const codeFor = (phone: string) => { let h = 7; for (const c of phone) h = (h * 31 + c.charCodeAt(0)) >>> 0; return "MM" + h.toString(36).toUpperCase().slice(-5).padStart(5, "0"); };

function ReferScreen() {
  const app = useApp();
  const back = useBack("/account");
  const ask = useAsk();
  const [terms, setTerms] = useState(false);
  // Only some browsers (Android Chrome) can open the address book; elsewhere the option is not shown.
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick(contactsSupported()), []);
  const CODE = codeFor(app.phone);
  const text = `MedMate delivers medicines from licensed pharmacies nearby. Use my code ${CODE} and save ₹100 on health products in your first order above ₹199.`;
  const copy = async (what: string, label: string) => {
    try { await navigator.clipboard.writeText(what); app.notify(`${label} copied`); }
    catch { app.notify(`Could not copy. Your code is ${CODE}`); }
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: "MedMate invite", text }); return; } catch { return; } }
    copy(text, "Invite message");
  };
  const contacts = async () => {
    if (!(await ask("contacts"))) return;
    const nav = navigator as unknown as { contacts?: { select: (p: string[], o: { multiple: boolean }) => Promise<{ tel?: string[] }[]> } };
    if (!nav.contacts?.select) { app.notify("Contacts can’t be opened here. Sharing your code instead."); return share(); }
    try {
      const nums = (await nav.contacts.select(["tel"], { multiple: true })).flatMap((c) => c.tel ?? []);
      if (nums.length) window.location.href = `sms:${nums.join(",")}?&body=${encodeURIComponent(text)}`;
    } catch { /* picker dismissed */ }
  };
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <section className="brand-zone relative overflow-hidden rounded-b-[32px] px-4 pb-20 pt-4 text-white">
        <Icon name="gift" size={170} className="absolute -right-8 top-8 text-white/5" />
        <div className="relative flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">Refer and earn</h1>
        </div>
        <p className="t-eyebrow relative mt-5 text-gold">Invite friends</p>
        <p className="t-display relative !text-[34px] !leading-10">You both get <span className="text-gold">₹100</span></p>
        <p className="t-body-s relative mt-1 text-mint-200">They save on health products in their first order, you earn MedMate Money.</p>
      </section>

      <section className="-mt-16 px-4">
        <div className="relative flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
          <span className="absolute -left-2 top-[76px] size-4 rounded-full bg-mint-50" /><span className="absolute -right-2 top-[76px] size-4 rounded-full bg-mint-50" />
          <div className="flex items-center">
            <div className="min-w-0 flex-1"><p className="t-eyebrow text-muted">Your referral code</p><p className="t-display !text-[30px] !leading-9 tracking-[0.06em] text-forest" aria-label={`Referral code ${CODE.split("").join(" ")}`}>{CODE}</p></div>
            <button type="button" onClick={() => copy(CODE, "Code")} aria-label="Copy referral code" className="press t-btn-s flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-mint-100 px-3.5 text-green-700"><Icon name="rx-doc" size={16} />Copy</button>
          </div>
          <div className="border-t border-dashed border-line-2" />
          <div className="grid grid-cols-2 divide-x divide-line text-center">
            <div className="px-2"><p className="t-amount text-forest">₹100</p><p className="t-caption text-muted">Your friend saves on health products</p></div>
            <div className="px-2"><p className="t-amount text-forest">₹100</p><p className="t-caption text-muted">You get in MedMate Money</p></div>
          </div>
        </div>
      </section>

      <section className="mx-4 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3 mb-3">How it <span className="text-green">works</span></h2>
        <ol>
          {STEPS.map(([ic, t, s], i) => (
            <li key={t} className="flex gap-3">
              <span className="flex flex-col items-center">
                <span className={`flex size-10 items-center justify-center rounded-xl ${i === 2 ? "bg-gold text-forest" : "bg-forest text-gold"}`}><Icon name={ic} /></span>
                {i < 2 && <span className="w-0.5 flex-1 bg-mint-300" />}
              </span>
              <span className={`flex-1 pt-0.5 ${i < 2 ? "pb-4" : ""}`}><span className="t-title block">{t}</span><span className="t-caption text-muted">{s}</span></span>
              <span className="t-micro pt-1 text-muted">STEP {i + 1}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-4">
        <p className="t-micro text-muted">YOUR INVITE MESSAGE</p>
        <p className="t-body-s rounded-xl bg-mint-50 p-3 text-ink-2">{text}</p>
        <button type="button" onClick={() => copy(text, "Invite message")} className="t-btn-s flex min-h-11 items-center gap-1.5 self-start text-green"><Icon name="rx-doc" size={16} />Copy message</button>
      </section>

      <Link href="/offers" className="press mx-4 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-gold to-gold-200 p-3.5 text-forest">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="wallet" /></span>
        <span className="min-w-0 flex-1"><span className="t-title block">MedMate Money balance {inr(app.wallet)}</span><span className="t-caption">Referral rewards are added here. Use them at checkout.</span></span>
        <Icon name="chev-r" size={20} />
      </Link>

      <section className="mx-4 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-mint-300 bg-surface px-6 py-7 text-center">
        <span className="art-bg flex size-14 items-center justify-center rounded-full text-green"><Icon name="user" size={24} /></span>
        <p className="t-title">Your invites</p>
        <p className="t-caption text-muted">Friends who join with your code are not listed in the app yet. When a friend’s first order is delivered, our team adds your ₹100 to MedMate Money.</p>
      </section>

      <section className="mx-4 rounded-2xl border border-mint-200 bg-surface px-4 py-1">
        <button type="button" aria-expanded={terms} onClick={() => setTerms(!terms)} className="flex min-h-12 w-full items-center gap-2 text-left">
          <span className="t-title flex-1">Terms of the referral offer</span>
          <Icon name="chev-d" size={20} className={`text-muted transition-transform duration-200 ${terms ? "rotate-180" : ""}`} />
        </button>
        {terms && (
          <ul className="t-caption flex flex-col gap-1.5 pb-3 text-ink-2">
            {TERMS.map((t) => <li key={t} className="flex items-start gap-2"><Icon name="check" size={14} className="mt-px shrink-0 text-green-700" /><span>{t}</span></li>)}
            <li><Link href="/legal/terms" className="-my-2 inline-flex min-h-11 items-center font-bold text-green underline">MedMate Terms and Conditions</Link></li>
          </ul>
        )}
      </section>

      <ActionBar>
        <Btn size={52} block icon="share" onClick={share}>Invite friends</Btn>
        {canPick && <Btn variant="ghost" block icon="user" onClick={contacts}>Pick from my contacts</Btn>}
      </ActionBar>
    </main>
  );
}

export default function Refer() {
  return <Guard needAddress={false}><ReferScreen /></Guard>;
}
