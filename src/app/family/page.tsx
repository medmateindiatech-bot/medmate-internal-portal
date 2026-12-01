"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionBar, BrandHeader, Btn, Guard, Icon, Note } from "@/components/ui";
import { useBack } from "@/components/nav";
import { LOW_DAYS, ageOf, daysLeft, dosesOn, initials, memberAge } from "@/lib/family";
import { plural } from "@/lib/data";
import { today, useApp } from "@/lib/store";

const MAX = 20;
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** Small tags under a person: conditions in mint, allergies in red (a safety flag), at most three plus a count. */
function HealthTags({ conditions, allergies }: { conditions: string; allergies: string }) {
  const c = list(conditions);
  const a = list(allergies).filter((x) => x !== "None known");
  const tags = [...a.map((x) => ({ x, red: true })), ...c.map((x) => ({ x, red: false }))];
  if (!tags.length) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {tags.slice(0, 3).map(({ x, red }) => <span key={x} className={`t-micro rounded-md px-1.5 py-px ${red ? "bg-red-bg text-red" : "bg-mint-100 text-green-700"}`}>{red ? `Allergy: ${x}` : x}</span>)}
      {tags.length > 3 && <span className="t-micro rounded-md bg-surface-2 px-1.5 py-px text-ink-2">+{tags.length - 3} more</span>}
    </span>
  );
}

function FamilyScreen() {
  const app = useApp();
  const router = useRouter();
  const back = useBack("/account");
  const date = today();
  const meds = (id: string) => app.meds.filter((m) => m.memberId === id);
  const status = (id: string) => {
    const ms = meds(id);
    const ds = dosesOn(app.meds, id, date);
    const done = ds.filter((d) => app.medLog[d.key]).length;
    const low = ms.filter((m) => { const d = daysLeft(m); return d !== null && d <= LOW_DAYS; }).length;
    return [ms.length ? plural(ms.length, "medicine") : "No medicines yet", ds.length ? `${done}/${ds.length} doses today` : "", low ? `${low} running low` : ""].filter(Boolean).join(" · ");
  };
  const open = (id: string) => { app.set({ activeMember: id }); router.push("/schedule"); };
  const me = app.profile.name.trim() || "You";
  const myAge = ageOf(app.profile.dob);
  const full = app.family.length >= MAX;
  const btn = "press t-btn-s flex h-11 shrink-0 items-center gap-1 rounded-xl bg-mint-100 px-3 text-green-700";
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title="Family members" onBack={back} overlap>
        <p className="t-hero mt-5">Care for the whole <span className="text-gold">family</span></p>
        <p className="t-body-s mt-1 text-mint-200">Add parents, a spouse or children, then set up their medicine reminders in one place.</p>
      </BrandHeader>
      <section className="-mt-14 flex flex-col gap-2.5 px-4" aria-label="People in your family">
        <div className="flex items-center gap-3 rounded-2xl bg-surface p-3.5 shadow-sh2">
          <span className="t-title flex size-12 shrink-0 items-center justify-center rounded-full bg-gold text-forest" aria-hidden>{initials(me) === "?" ? "Me" : initials(me)}</span>
          <Link href="/account/profile" className="min-w-0 flex-1" aria-label={`${me}, you. Edit profile`}>
            <p className="t-title flex items-center gap-1.5"><span className="truncate">{me}</span><span className="t-micro shrink-0 rounded-md bg-mint-100 px-1.5 py-0.5 text-green-700">You</span></p>
            <p className="t-caption truncate text-muted">{[myAge !== null ? `${myAge} yrs` : "", status("self")].filter(Boolean).join(" · ")}</p>
            <HealthTags conditions="" allergies={app.profile.allergies} />
          </Link>
          <button type="button" onClick={() => open("self")} className={btn} aria-label="Open my medicine schedule"><Icon name="pill" size={16} />Schedule</button>
        </div>
        {app.family.map((m) => {
          const age = memberAge(m);
          return (
            <div key={m.id} className="flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3.5">
              <span className="t-title flex size-12 shrink-0 items-center justify-center rounded-full bg-forest text-gold" aria-hidden>{initials(m.name)}</span>
              <Link href={`/family/${m.id}`} className="min-w-0 flex-1" aria-label={`${m.name}, ${m.relation}. Edit details`}>
                <p className="t-title flex items-center gap-1.5"><span className="truncate">{m.name}</span><Icon name="edit" size={12} className="shrink-0 text-faint" /></p>
                <p className="t-caption truncate text-ink-2">{m.relation}{age !== null ? ` · ${age} yrs` : ""}{m.phone ? ` · +91 ${m.phone.replace(/(\d{5})(\d+)/, "$1 $2")}` : ""}</p>
                <p className="t-caption truncate text-muted">{status(m.id)}</p>
                <HealthTags conditions={m.conditions} allergies={m.allergies} />
              </Link>
              <button type="button" onClick={() => open(m.id)} className={btn} aria-label={`Open ${m.name.split(" ")[0]}’s medicine schedule`}><Icon name="pill" size={16} />Schedule</button>
            </div>
          );
        })}
        {app.family.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-mint-300 bg-surface px-6 py-8 text-center">
            <span className="art-bg flex size-14 items-center justify-center rounded-full text-green"><Icon name="user" size={24} /></span>
            <p className="t-title">No family members yet</p>
            <p className="t-caption text-muted">Add someone to keep their allergies and conditions handy for the pharmacist, and to manage their medicine reminders.</p>
          </div>
        )}
        {!app.consent.health && <Note tone="gold" icon="alert">Health information is turned off, so family health details are saved but not used. Turn it on in <Link href="/account/privacy" className="font-bold underline">Privacy and permissions</Link>.</Note>}
        <div className="t-caption flex flex-col gap-1.5 rounded-2xl border border-line bg-surface p-3.5 text-ink-2">
          <p className="flex items-start gap-2"><Icon name="shield" size={14} className="mt-px shrink-0 text-green-700" /><span>Family details are health information. They stay in your account and are shared with a pharmacy or doctor only for an order or consult you start.</span></p>
          <p className="flex items-start gap-2"><Icon name="user" size={14} className="mt-px shrink-0 text-green-700" /><span>Add an adult only with their permission. For children, you add them as their parent or guardian.</span></p>
        </div>
        {full && <p className="t-caption px-1 text-center text-muted">You can add up to {MAX} family members.</p>}
      </section>
      <ActionBar><Btn size={52} block icon="plus" onClick={() => router.push("/family/new")} disabled={full}>Add family member</Btn></ActionBar>
    </main>
  );
}

export default function Family() {
  return <Guard needAddress={false}><FamilyScreen /></Guard>;
}
