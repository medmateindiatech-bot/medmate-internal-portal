"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionBar, Btn, Guard, Icon } from "@/components/ui";
import { useApp } from "@/lib/store";

const BENEFITS = [
  ["rx-doc", "Records in one place", "Prescriptions, lab reports and pharmacy bills can be saved to your ABHA."],
  ["shield", "Share only with consent", "You approve every request to see your records, and can withdraw it."],
  ["heart", "Carry your health history", "Doctors and hospitals that use ABHA can see what you choose to share."],
];
const WHEN_LIVE = [
  "You enter your ABHA number or ABHA address, and confirm with an OTP from ABDM.",
  "You choose which MedMate records to link: prescriptions you uploaded and pharmacy bills.",
  "You can unlink at any time from this screen.",
];
const NEVER = [
  "We will not create an ABHA for you or link one without your OTP.",
  "We will not share your records with anyone without your consent.",
];

/**
 * ABHA linking needs MedMate to be an approved ABDM health information user, which is in progress.
 * Until then this screen only explains the benefit and lets the customer ask to be told when it is live.
 */
function AbhaScreen() {
  const app = useApp();
  const router = useRouter();
  const interested = app.abha;
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <section className="brand-zone rounded-b-[32px] px-4 pb-20 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back to account" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.push("/account")}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">ABHA health ID</h1>
          <span className="t-micro rounded-md bg-gold px-2 py-0.5 text-forest">Coming soon</span>
        </div>
        <p className="t-hero mt-5">Link your <span className="text-gold">ABHA health ID</span></p>
        <p className="t-body-s mt-1 text-mint-200">Keep your prescriptions and pharmacy bills with the rest of your health records. Not available yet.</p>
      </section>

      <section className="-mt-16 px-4">
        <div className="relative overflow-hidden rounded-3xl bg-surface p-4 shadow-sh2">
          <Icon name="id" size={130} className="absolute -right-6 -top-5 text-mint-100" />
          <div className="relative flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-11 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="id" size={20} /></span>
              <div><p className="t-eyebrow text-green-700">Ayushman Bharat Health Account</p><p className="t-h3">Not available yet</p></div>
            </div>
            <p className="t-body-s text-ink-2">MedMate is registering with the Ayushman Bharat Digital Mission (ABDM) so your records can be linked with your consent. We will add linking here once that approval is through. We can’t give a date yet.</p>
            <p className={`t-caption flex items-center gap-2 rounded-xl p-2.5 ${interested ? "bg-mint-50 text-green-700" : "bg-surface-2 text-ink-2"}`} role="status">
              <Icon name={interested ? "check" : "bell"} size={16} />
              {interested ? "We’ll let you know in the app when linking is live." : "Want to know when it’s live? Tap the button below."}
            </p>
          </div>
        </div>
      </section>

      <section className="mx-4 flex flex-col gap-3.5 rounded-2xl border border-mint-200 bg-surface p-4" aria-labelledby="why">
        <h2 id="why" className="t-h3">Why <span className="text-green">link it</span></h2>
        {BENEFITS.map(([ic, t, s], i) => (
          <div key={t} className="flex items-center gap-3">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${i === 0 ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={ic} /></span>
            <div className="min-w-0"><p className="t-title">{t}</p><p className="t-caption text-muted">{s}</p></div>
          </div>
        ))}
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-4" aria-labelledby="how">
        <h2 id="how" className="t-h3">When it’s <span className="text-green">live</span></h2>
        <p className="t-caption -mt-1 text-muted">How we plan it to work. Details may change with ABDM’s rules.</p>
        <ol className="flex flex-col gap-2">
          {WHEN_LIVE.map((t, i) => <li key={t} className="t-body-s flex items-start gap-2.5 text-ink-2"><span className="t-micro flex size-6 shrink-0 items-center justify-center rounded-full bg-mint-100 text-green-700">{i + 1}</span>{t}</li>)}
        </ol>
        <div className="mt-1 flex flex-col gap-1.5 rounded-xl bg-mint-50 p-3">
          <p className="t-eyebrow text-green-700">What we will never do</p>
          {NEVER.map((t) => <p key={t} className="t-caption flex items-start gap-2 text-ink-2"><Icon name="shield" size={14} className="mt-px shrink-0 text-green-700" />{t}</p>)}
        </div>
      </section>

      <section className="mx-4 flex flex-col gap-1 px-1">
        <p className="t-caption text-muted">Don’t have an ABHA yet? You can create one free on the government’s ABHA website.</p>
        <a href="https://abha.abdm.gov.in" target="_blank" rel="noreferrer" className="t-btn-s flex min-h-11 items-center gap-1 self-start text-green">abha.abdm.gov.in<Icon name="chev-r" size={14} /></a>
        <p className="t-caption text-muted">Your prescriptions are safe in MedMate in the meantime: <Link href="/prescriptions" className="font-bold text-green underline">My prescriptions</Link>.</p>
      </section>
      <ActionBar>
        {interested
          ? <Btn size={52} block variant="secondary" onClick={() => { app.set({ abha: false }); app.notify("Okay, we won’t notify you"); }}>Stop notifying me</Btn>
          : <Btn size={52} block icon="bell" onClick={() => { app.set({ abha: true }); app.notify("We’ll tell you when ABHA linking is live"); }}>Tell me when it’s live</Btn>}
      </ActionBar>
    </main>
  );
}

export default function Abha() {
  return <Guard><AbhaScreen /></Guard>;
}
