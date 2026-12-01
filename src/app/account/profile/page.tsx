"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { ActionBar, BrandHeader, Btn, Guard, Icon, Modal, Note } from "@/components/ui";
import { useBack } from "@/components/nav";
import { BLOOD, COMMON_ALLERGIES, EMPTY_PROFILE, ageOf, initials, type Profile } from "@/lib/family";
import { useApp } from "@/lib/store";

/** "Penicillin, dust" → the common ones as ticks, the rest as free text (same as the family form). */
const split = (text: string) => {
  const parts = text.split(",").map((x) => x.trim()).filter(Boolean);
  return { picked: parts.filter((x) => COMMON_ALLERGIES.includes(x)), other: parts.filter((x) => !COMMON_ALLERGIES.includes(x)).join(", ") };
};
const NAME_OK = /^[\p{L}][\p{L} .'-]*$/u;
const normalise = (p: Profile, allergies: string): Profile => ({ ...p, name: p.name.trim().replace(/\s+/g, " "), email: p.email.trim(), emergencyName: p.emergencyName.trim(), emergencyPhone: p.emergencyPhone.trim(), allergies });
const todayIso = () => new Date().toISOString().slice(0, 10);

function ProfileScreen() {
  const app = useApp();
  const leaveTo = useBack("/account");
  const start = { ...EMPTY_PROFILE, ...app.profile };
  const [p, setP] = useState<Profile>(start);
  const none0 = start.allergies.trim() === "None known";
  const [alg, setAlg] = useState(() => split(none0 ? "" : start.allergies));
  const [noAllergy, setNoAllergy] = useState(none0);
  // Compare against the saved profile in the same normalised shape, so reordering allergies alone is not a change.
  const [base] = useState(() => JSON.stringify(normalise(start, none0 ? "None known" : [...split(start.allergies).picked, split(start.allergies).other].filter(Boolean).join(", "))));
  const [tried, setTried] = useState(false);
  const [leave, setLeave] = useState(false);
  const up = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((x) => ({ ...x, [k]: v }));
  const allergies = noAllergy ? "None known" : [...alg.picked, alg.other.trim()].filter(Boolean).join(", ");
  const next = normalise(p, allergies);
  const dirty = JSON.stringify(next) !== base;

  const age = ageOf(p.dob);
  const err = {
    name: !next.name ? "Please add your name" : !NAME_OK.test(next.name) ? "Use letters only, as on your prescriptions" : next.name.length < 2 ? "Too short" : "",
    email: next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(next.email) ? "That email does not look right" : "",
    dob: p.dob && p.dob > todayIso() ? "Date of birth cannot be in the future" : age !== null && age > 120 ? "Check the year" : age !== null && age < 18 ? "MedMate accounts are for people aged 18 and over" : "",
    emergencyName: next.emergencyPhone && !next.emergencyName ? "Add who this number belongs to" : "",
    emergencyPhone: next.emergencyName && !next.emergencyPhone ? "Add their mobile number" : next.emergencyPhone && !/^[6-9]\d{9}$/.test(next.emergencyPhone) ? "Enter a 10-digit Indian mobile number" : next.emergencyPhone && next.emergencyPhone === app.phone ? "Use someone else’s number, not your own" : "",
  };
  const show = (k: keyof typeof err) => (tried || (k !== "name" && k !== "emergencyName") ? err[k] || undefined : undefined);

  const save = () => {
    setTried(true);
    const first = (Object.keys(err) as (keyof typeof err)[]).find((k) => err[k]);
    if (first) {
      const el = document.querySelector<HTMLElement>(`[data-field="${first}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    app.saveProfile(next);
    app.notify("Profile saved");
    leaveTo();
  };
  const back = () => (dirty ? setLeave(true) : leaveTo());
  const shownInitials = initials(p.name);

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title="Edit profile" onBack={back} overlap right={dirty ? <button type="button" onClick={back} className="press t-btn-s flex h-11 items-center rounded-xl border border-white/30 px-3">Discard</button> : undefined}>
        <div className="mt-5 flex items-center gap-3.5">
          <span className="t-hero flex size-16 shrink-0 items-center justify-center rounded-full bg-gold text-forest ring-4 ring-white/15" aria-hidden>{shownInitials === "?" ? <Icon name="user" size={24} /> : shownInitials}</span>
          <div className="min-w-0">
            <p className="t-h2 truncate">{p.name.trim() || "Your name"}</p>
            <p className="t-body-s flex items-center gap-1 text-mint-200">+91 {app.phone.replace(/(\d{5})(\d+)/, "$1 $2")} <Icon name="check" size={14} className="text-gold" />verified</p>
            {age !== null && !err.dob && <p className="t-caption text-mint-200">{age} years</p>}
          </div>
        </div>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-4">
        <Card title="About you">
          <Field label="Full name" error={show("name")} hint="As on your prescriptions, so the pharmacist can match them">
            <input data-field="name" className={inputCls} value={p.name} onChange={(e) => up("name", e.target.value.slice(0, 60))} placeholder="For example Priya Sharma" autoComplete="name" aria-required />
          </Field>
          <Field label="Email (optional)" error={show("email")} hint="For invoices and receipts. We don’t send offers by email unless you turn offers on.">
            <input data-field="email" type="email" className={inputCls} value={p.email} onChange={(e) => up("email", e.target.value.replace(/\s/g, "").slice(0, 80))} inputMode="email" autoComplete="email" placeholder="name@example.com" />
          </Field>
          <Field label="Date of birth" error={show("dob")} hint="Helps the pharmacist check doses that depend on age">
            <input data-field="dob" type="date" className={inputCls} value={p.dob} min="1900-01-01" max={todayIso()} onChange={(e) => up("dob", e.target.value)} autoComplete="bday" />
          </Field>
          <Field label="Gender">
            <Chips value={p.gender} onChange={(v) => up("gender", p.gender === v ? "" : (v as Profile["gender"]))} options={[["female", "Female"], ["male", "Male"], ["other", "Other"]]} />
          </Field>
          <div className="flex flex-col gap-1 rounded-xl bg-mint-50 p-3">
            <p className="t-caption text-ink-2"><b className="text-ink">Mobile number:</b> +91 {app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}</p>
            <p className="t-caption text-muted">This is how you sign in, so it can’t be changed here.</p>
          </div>
        </Card>

        <Card title="Health details">
          <p className="t-caption -mt-2 text-muted">Optional. Helps pharmacists and doctors keep you safe. Shared only for an order or consult you start.</p>
          {!app.consent.health && <Note tone="gold" icon="alert">Health information is turned off. These details are saved but not used until you allow it in <Link href="/account/privacy" className="font-bold underline">Privacy and permissions</Link>.</Note>}
          <Field label="Blood group" hint={p.blood ? "Tap again to clear" : "Skip if you don’t know"}>
            <Chips small value={p.blood} onChange={(v) => up("blood", p.blood === v ? "" : v)} options={BLOOD.map((b) => [b, b])} />
          </Field>
          <Field label="Allergies to medicines">
            <Chips multi small value={noAllergy ? ["none"] : alg.picked} onChange={(v) => {
              if (v === "none") { setNoAllergy(!noAllergy); return; }
              setNoAllergy(false);
              setAlg({ ...alg, picked: alg.picked.includes(v) ? alg.picked.filter((x) => x !== v) : [...alg.picked, v] });
            }} options={[...COMMON_ALLERGIES.map((c): [string, string] => [c, c]), ["none", "None known"]]} />
            {!noAllergy && <input className={`${inputCls} mt-1`} value={alg.other} onChange={(e) => setAlg({ ...alg, other: e.target.value.slice(0, 200) })} placeholder="Any other allergy, for example ibuprofen" />}
          </Field>
        </Card>

        <Card title="Emergency contact">
          <p className="t-caption -mt-2 text-muted">Optional. Someone close to you, kept with your health details.</p>
          <Field label="Name" error={show("emergencyName")}><input data-field="emergencyName" className={inputCls} value={p.emergencyName} onChange={(e) => up("emergencyName", e.target.value.slice(0, 60))} placeholder="For example Rahul (brother)" autoComplete="off" /></Field>
          <Field label="Mobile number" error={show("emergencyPhone")}>
            <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line-2 bg-surface px-3.5 focus-within:border-green focus-within:ring-[3px] focus-within:ring-mint-200">
              <span className="t-body text-ink-2" aria-hidden>+91</span><span className="h-5 w-px bg-line-2" aria-hidden />
              <input data-field="emergencyPhone" type="tel" className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" value={p.emergencyPhone} inputMode="numeric" onChange={(e) => up("emergencyPhone", e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98450 12345" />
            </span>
          </Field>
          {(p.emergencyName || p.emergencyPhone) && <button type="button" onClick={() => setP((x) => ({ ...x, emergencyName: "", emergencyPhone: "" }))} className="t-btn-s -mt-2 flex min-h-11 items-center gap-1 self-start text-red"><Icon name="trash" size={14} />Remove emergency contact</button>}
        </Card>
        <p className="t-caption flex items-start gap-2 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0 text-green-700" /><span className="min-w-0">Saved to your account and synced to every device you sign in on. See the <Link href="/legal/privacy" className="font-bold text-green underline">Privacy Policy</Link>.</span></p>
      </div>
      {leave && (
        <Modal onClose={() => setLeave(false)}>
          <h3 className="t-h3">Discard your changes?</h3>
          <p className="t-body-s text-center text-muted">What you changed on this page will not be saved.</p>
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => setLeave(false)}>Keep editing</Btn>
            <Btn variant="danger" block onClick={() => { setLeave(false); leaveTo(); }}>Discard</Btn>
          </div>
        </Modal>
      )}
      <ActionBar><Btn size={52} block disabled={!dirty && !tried} onClick={save}>{dirty ? "Save changes" : "No changes yet"}</Btn></ActionBar>
    </main>
  );
}

export default function ProfilePage() {
  return <Guard needAddress={false}><ProfileScreen /></Guard>;
}
