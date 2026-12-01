"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, CheckBox, Guard, Icon, IconTile, Modal, forgetNextOnSignOut } from "@/components/ui";
import { useBack } from "@/components/nav";
import { useManage } from "@/components/permission";
import { plural } from "@/lib/data";
import { CONSENT_VERSION, useApp, type Perm } from "@/lib/store";
import { GRIEVANCE_EMAIL } from "@/lib/contact";

const addrs = (n: number) => `${n} ${n === 1 ? "address" : "addresses"}`;

const PERMS: [Perm, string, string, string][] = [
  ["location", "pin", "Location", "Finds pharmacies near you. Only while the app is open."],
  ["notifications", "bell", "Notifications", "Dose reminders and order updates while the app is open"],
  ["camera", "camera", "Camera", "Only when you photograph a prescription"],
  ["microphone", "mic", "Microphone", "Only during a doctor call you start"],
  ["contacts", "user", "Contacts", "Only the friends you pick to invite. Never uploaded."],
];
const CONSENTS = [
  ["health", "rx-doc", "Health information", "Prescriptions, medicines, schedule and family health details. Used to fill orders, never for ads."],
  ["analytics", "star", "Usage and activity", "Screens opened, searches and crash reports. Helps us fix and improve the app."],
  ["marketing", "gift", "Offers and reminders", "Deals and refill nudges. Order updates come either way."],
] as const;

/** One setting: tap to open the same small Allow / Don't allow pop-up used everywhere else. */
function Setting({ id, icon, title, sub, state, onClick }: { id?: string; icon: string; title: string; sub: string; state: "on" | "off" | "unset"; onClick: () => void }) {
  const pill = state === "on" ? "bg-green text-white" : state === "off" ? "bg-red-bg text-red" : "bg-surface-3 text-muted";
  const word = state === "on" ? "Allowed" : state === "off" ? "Not allowed" : "Ask me";
  return (
    <button id={id} type="button" onClick={onClick} aria-label={`${title}: ${word}. Tap to change.`} className="press flex w-full scroll-mt-24 items-center gap-3 px-4 py-3 text-left">
      <IconTile name={icon} />
      <span className="min-w-0 flex-1"><span className="t-title block">{title}</span><span className="t-caption block text-muted">{sub}</span></span>
      <span className={`t-micro shrink-0 rounded-full px-2.5 py-1 ${pill}`}>{word}</span>
      <Icon name="chev-r" size={20} className="shrink-0 text-faint" />
    </button>
  );
}

function Group({ id, label, note, children }: { id?: string; label: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-label={label} className="scroll-mt-4">
      <p className="t-eyebrow px-5 pb-1.5 pt-5 text-green-700">{label}</p>
      {note && <p className="t-caption -mt-0.5 px-5 pb-2 text-muted">{note}</p>}
      <div className="mx-4 divide-y divide-line overflow-hidden rounded-2xl border border-mint-200 bg-surface">{children}</div>
    </section>
  );
}

function StoredRow({ icon, title, value }: { icon: string; title: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <Icon name={icon} size={20} className="shrink-0 text-green-700" />
      <span className="t-body min-w-0 flex-1">{title}</span>
      <span className="t-caption shrink-0 text-right text-muted">{value}</span>
    </div>
  );
}

function PrivacyScreen() {
  const app = useApp();
  const router = useRouter();
  const manage = useManage();
  const back = useBack("/account");
  const [del, setDel] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Account → "Delete my account" lands here with #delete; open the confirmation straight away.
  // Account → "Notifications" lands with #perm-notifications; bring that row into view (it renders after saved state loads).
  useEffect(() => {
    const h = window.location.hash;
    if (h === "#delete") setDel(true);
    else if (h.startsWith("#perm-")) requestAnimationFrame(() => document.getElementById(h.slice(1))?.scrollIntoView({ block: "center" }));
  }, []);

  const erase = async () => {
    setBusy(true);
    setFailed(false);
    forgetNextOnSignOut();
    const ok = await app.deleteAccount();
    setBusy(false);
    if (ok) { app.notify("Your account and data were deleted"); router.replace("/login"); }
    else setFailed(true);
  };
  const when = app.consent.at ? new Date(app.consent.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
  const p = app.profile;
  const profileBits = [p.name && "name", p.email && "email", p.dob && "birthday", p.blood && "blood group", p.allergies && "allergies", p.emergencyName && "emergency contact"].filter(Boolean).length;
  const devicePerms = Object.values(app.perms).filter((v) => v === "granted").length;

  return (
    <main className="flex flex-1 flex-col bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-8 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">Privacy and permissions</h1>
        </div>
        <p className="t-hero mt-5">You are in <span className="text-gold">control</span></p>
        <p className="t-body-s mt-1 text-mint-200">Tap any item to allow it or turn it off. Turning something off is as easy as turning it on.{when && ` You agreed to the Terms (version ${app.consent.version || CONSENT_VERSION}) on ${when}.`}</p>
      </section>

      <Group label="Device permissions" note="Asked only when a feature needs it. You can also change these in your phone’s settings.">
        {PERMS.map(([k, ic, t, sub]) => <Setting key={k} id={`perm-${k}`} icon={ic} title={t} sub={sub} state={app.perms[k] === "granted" ? "on" : app.perms[k] === "denied" ? "off" : "unset"} onClick={() => void manage(k)} />)}
      </Group>

      <Group id="consents" label="Your consents" note="Health information and usage data are part of the Terms you accepted. Offers are optional and off unless you turned them on.">
        {CONSENTS.map(([k, ic, t, sub]) => <Setting key={k} icon={ic} title={t} sub={sub} state={app.consent[k] ? "on" : "off"} onClick={() => void manage(k)} />)}
        <div className="flex items-center gap-3 px-4 py-3">
          <IconTile name="cash" />
          <span className="min-w-0 flex-1"><span className="t-title block">Payments</span><span className="t-caption block text-muted">Cash on Delivery for now. MedMate never stores card numbers, CVV or UPI PIN.</span></span>
        </div>
      </Group>

      <Group label="What your account holds" note="Saved to your account so it is on every device you sign in on.">
        <StoredRow icon="phone" title="Mobile number" value={`+91 ${app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}`} />
        <StoredRow icon="user" title="Profile details" value={profileBits ? `${profileBits} of 6 filled` : "Not added"} />
        <StoredRow icon="pin" title="Addresses" value={app.addresses.length ? addrs(app.addresses.length) : "None"} />
        <StoredRow icon="bag" title="Orders" value={app.orders.length ? plural(app.orders.length, "order") : "None"} />
        <StoredRow icon="rx-doc" title="Prescription" value={app.rxs.length ? `${app.rxs.length} on file` : "None"} />
        <StoredRow icon="heart" title="Family members" value={app.family.length ? `${app.family.length} added` : "None"} />
        <StoredRow icon="pill" title="Medicine schedule" value={app.meds.length ? plural(app.meds.length, "medicine") : "None"} />
        <StoredRow icon="shield" title="Consents" value={when ? `Given ${when}` : "Not given"} />
        <p className="t-caption bg-mint-50 px-4 py-2.5 text-muted">Only on this phone: your cart, recent searches and the {devicePerms ? plural(devicePerms, "permission") : "permissions"} you chose here.</p>
      </Group>

      <Group label="Your data">
        <a href="/api/me/export" download className="press flex w-full items-center gap-3 px-4 py-3 text-left"><IconTile name="box" /><span className="min-w-0 flex-1"><span className="t-title block">Download my data</span><span className="t-caption block text-muted">A copy of everything in your account, as a JSON file</span></span><Icon name="chev-r" size={20} className="text-faint" /></a>
        <Link href="/account/profile" className="press flex items-center gap-3 px-4 py-3"><IconTile name="edit" /><span className="min-w-0 flex-1"><span className="t-title block">Correct my details</span><span className="t-caption block text-muted">Edit your name, birthday and health details</span></span><Icon name="chev-r" size={20} className="text-faint" /></Link>
        <Link href="/legal/privacy" className="press flex items-center gap-3 px-4 py-3"><IconTile name="shield" /><span className="flex-1"><span className="t-title block">Privacy Policy</span></span><Icon name="chev-r" size={20} className="text-faint" /></Link>
        <Link href="/legal/terms" className="press flex items-center gap-3 px-4 py-3"><IconTile name="id" /><span className="flex-1"><span className="t-title block">Terms and Conditions</span></span><Icon name="chev-r" size={20} className="text-faint" /></Link>
        <Link href="/legal/payments" className="press flex items-center gap-3 px-4 py-3"><IconTile name="card" /><span className="flex-1"><span className="t-title block">Payments and Refunds</span></span><Icon name="chev-r" size={20} className="text-faint" /></Link>
        {GRIEVANCE_EMAIL && <a href={`mailto:${GRIEVANCE_EMAIL}?subject=${encodeURIComponent("Privacy request")}`} className="press flex items-center gap-3 px-4 py-3"><IconTile name="chat" /><span className="min-w-0 flex-1"><span className="t-title block">Ask about my data</span><span className="t-caption block truncate text-muted">{GRIEVANCE_EMAIL}</span></span><Icon name="chev-r" size={20} className="text-faint" /></a>}
        <button id="delete" type="button" onClick={() => setDel(true)} className="press flex w-full scroll-mt-4 items-center gap-3 px-4 py-3 text-left"><IconTile name="trash" tone="red" /><span className="min-w-0 flex-1"><span className="t-title block text-red">Delete my account</span><span className="t-caption block text-muted">Erase your account and personal data</span></span></button>
      </Group>

      {del && (
        <Modal onClose={() => { if (!busy) { setDel(false); setSure(false); } }}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={24} /></span>
          <h3 className="t-h3">Delete your account?</h3>
          <div className="t-body-s flex flex-col gap-2 text-ink-2">
            <p><b>Erased:</b> your profile, {addrs(app.addresses.length)}, prescriptions, {app.family.length ? `${app.family.length} family ${app.family.length === 1 ? "member" : "members"}, ` : ""}medicine schedule, MedMate Money and consents.</p>
            <p><b>Kept by law:</b> dispensing and tax records the pharmacy or we must keep, stored separately and then deleted.</p>
            <p className="text-muted">Download your data first if you want a copy. This cannot be undone.</p>
          </div>
          <div className="w-full rounded-xl bg-red-bg/60 p-3"><CheckBox on={sure} onChange={setSure}>I understand this cannot be undone</CheckBox></div>
          {failed && <p role="alert" className="t-caption text-center font-bold text-red">Could not delete right now. Check your connection and try again.</p>}
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block disabled={busy} onClick={() => { setDel(false); setSure(false); }}>Keep account</Btn>
            <Btn variant="danger" block disabled={!sure || busy} onClick={erase}>{busy ? "Deleting…" : "Delete"}</Btn>
          </div>
          <Link href="/legal/delete-account" className="t-caption flex min-h-11 items-center text-green underline">How account deletion works</Link>
        </Modal>
      )}
    </main>
  );
}

export default function Privacy() {
  return <Guard needAddress={false}><PrivacyScreen /></Guard>;
}
