"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { ActionBar, BrandHeader, Btn, CheckBox, Guard, Icon, Modal } from "@/components/ui";
import { canGoBack } from "@/components/nav";
import { readNext } from "@/app/location/next";
import { COMMON_ALLERGIES, COMMON_CONDITIONS, RELATIONS, RELATION_GENDER, ageOf, initials, newId, type Member } from "@/lib/family";
import { useApp } from "@/lib/store";

/** "Diabetes, High BP, migraine" → the common ones as ticks, the rest as free text. */
const split = (text: string, common: string[]) => {
  const parts = text.split(",").map((x) => x.trim()).filter(Boolean);
  return { picked: parts.filter((x) => common.includes(x)), other: parts.filter((x) => !common.includes(x)).join(", ") };
};
const join = (picked: string[], other: string) => [...picked, other.trim()].filter(Boolean).join(", ");
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function MemberScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const router = useRouter();
  const existing = app.family.find((m) => m.id === id);
  const [m, setM] = useState<Member>(existing ?? { id: newId("f"), name: "", relation: "", dob: "", gender: "", phone: "", allergies: "", conditions: "" });
  const custom = !!m.relation && !RELATIONS.includes(m.relation);
  const [other, setOther] = useState(custom);
  const [ageMode, setAgeMode] = useState<"age" | "dob">(existing?.dob ? "dob" : "age");
  const [age, setAge] = useState(existing?.ageYears != null ? String(existing.ageYears) : "");
  const [cond, setCond] = useState(() => split(m.conditions, COMMON_CONDITIONS));
  const [alg, setAlg] = useState(() => split(m.allergies, COMMON_ALLERGIES));
  const [tried, setTried] = useState(false);
  const [del, setDel] = useState(false);
  const [added, setAdded] = useState(false);
  const [okd, setOkd] = useState(!!existing);
  const [leave, setLeave] = useState(false);
  // Everything the form edits, to tell whether leaving would lose anything.
  const sig = JSON.stringify({ m, other, ageMode, age, cond, alg });
  const [base] = useState(sig);
  const up = <K extends keyof Member>(k: K, v: Member[K]) => setM((x) => ({ ...x, [k]: v }));
  if (id !== "new" && !existing) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-surface-3 text-muted"><Icon name="user" size={28} /></span>
        <p className="t-title">This family member is no longer saved</p>
        <p className="t-body-s text-muted">They may have been removed on another device.</p>
        <Btn variant="secondary" href="/family">Back to family</Btn>
      </main>
    );
  }

  const first = m.name.trim().split(/\s+/)[0] || "";
  const implied = RELATION_GENDER[m.relation];
  const ownPhone = m.phone !== "" && m.phone === app.phone;
  const badPhone = (m.phone !== "" && !/^[6-9]\d{9}$/.test(m.phone)) || ownPhone;
  const dupName = !!m.name.trim() && app.family.some((f) => f.id !== m.id && f.name.trim().toLowerCase() === m.name.trim().toLowerCase());
  const ageNum = age === "" ? null : Number(age);
  const badAge = ageMode === "age" && ageNum !== null && (ageNum < 0 || ageNum > 120);
  const shownAge = ageMode === "dob" ? ageOf(m.dob) : badAge ? null : ageNum;
  const meds = app.meds.filter((x) => x.memberId === m.id).length;
  const noName = !m.name.trim();
  const noRelation = !m.relation.trim();
  const minor = shownAge !== null && shownAge !== undefined && shownAge < 18;
  const futureDob = ageMode === "dob" && !!m.dob && m.dob > new Date().toISOString().slice(0, 10);

  const dirty = sig !== base;
  /** Where this form was opened from (`?next=`, e.g. the schedule), otherwise the family list. */
  const done = () => router.replace(readNext() ?? "/family");
  const leaveTo = () => { const n = readNext(); if (n) router.replace(n); else if (canGoBack()) router.back(); else router.replace("/family"); };
  const back = () => (dirty ? setLeave(true) : leaveTo());
  const pickRelation = (r: string) => { setOther(false); setM((x) => ({ ...x, relation: r, gender: RELATION_GENDER[r] ?? x.gender })); };
  const save = () => {
    setTried(true);
    const firstBad = noRelation ? "relation" : noName ? "name" : badAge || futureDob ? "age" : badPhone ? "phone" : !okd ? "ok" : "";
    if (firstBad) {
      const el = document.querySelector<HTMLElement>(`[data-field="${firstBad}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    const byAge = ageMode === "age" && ageNum !== null;
    app.upsertMember({
      ...m, name: m.name.trim(), relation: m.relation.trim(), gender: implied ?? m.gender,
      dob: ageMode === "dob" ? m.dob : "",
      ageYears: byAge ? ageNum : undefined, ageAsOf: byAge ? (existing?.ageYears === ageNum ? existing.ageAsOf : new Date().getFullYear()) : undefined,
      conditions: join(cond.picked, cond.other), allergies: join(alg.picked, alg.other),
    });
    if (existing) { app.notify("Changes saved"); done(); }
    else setAdded(true);
  };
  const tile = (on: boolean) => `press t-btn-s flex h-11 items-center justify-center gap-1 rounded-xl border-[1.5px] px-1 ${on ? "border-forest bg-forest text-white" : "border-line-2 bg-surface text-ink-2"}`;

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title={existing ? "Edit family member" : "Add family member"} onBack={back} overlap>
        <div className="mt-5 flex items-center gap-3.5">
          <span className="t-hero flex size-16 shrink-0 items-center justify-center rounded-full bg-gold text-forest ring-4 ring-white/15">{initials(m.name) === "?" ? <Icon name="user" size={28} /> : initials(m.name)}</span>
          <div className="min-w-0">
            <p className="t-h2 truncate">{m.name.trim() || "New family member"}</p>
            <p className="t-body-s text-mint-200">{[m.relation.trim() || "Pick a relation to start", shownAge !== null && shownAge !== undefined ? `${shownAge} yrs` : ""].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      </BrandHeader>

      <div className="-mt-14 flex flex-col gap-4">
        <Card>
          <div>
            <h2 className="t-h3">{existing ? "Who is this?" : "Who are you adding?"}</h2>
            <p className="t-caption text-muted">Only two things are needed: the relation and a name.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <div data-field="relation" tabIndex={-1} className="grid grid-cols-3 gap-2 outline-none" role="radiogroup" aria-label="Relation to you">
              {RELATIONS.map((r) => {
                const on = !other && m.relation === r;
                return <button key={r} type="button" role="radio" aria-checked={on} onClick={() => pickRelation(r)} className={tile(on)}>{on && <Icon name="check" size={12} className="text-gold" />}{r}</button>;
              })}
              <button type="button" role="radio" aria-checked={other} onClick={() => { setOther(true); if (!custom) up("relation", ""); }} className={`${tile(other)} col-span-3`}>{other && <Icon name="check" size={12} className="text-gold" />}Someone else</button>
            </div>
            {other && <input className={`${inputCls} mt-1`} value={m.relation} onChange={(e) => up("relation", e.target.value.slice(0, 30))} placeholder="How are they related? For example Aunt, Friend" autoFocus />}
            {tried && noRelation && <span role="alert" className="t-caption text-red">Please choose who this is</span>}
          </div>
          <Field label="Full name" error={tried && noName ? "Please add a name" : undefined} hint={dupName ? "Someone with this name is already in your family" : "As written on their prescriptions"}>
            <input data-field="name" className={inputCls} value={m.name} onChange={(e) => up("name", e.target.value.slice(0, 60))} placeholder={m.relation && !other ? `Your ${m.relation.toLowerCase()}’s full name` : "Full name"} autoComplete="off" />
          </Field>
        </Card>

        <Card>
          <div className="flex items-center gap-3">
            <h2 className="t-h3 flex-1">How old are they?</h2>
            <div className="flex rounded-lg bg-surface-2 p-0.5" role="radiogroup" aria-label="How to enter age">
              {([["age", "Age"], ["dob", "Birthday"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={ageMode === k} onClick={() => setAgeMode(k)} className={`t-btn-s h-10 rounded-md px-3 ${ageMode === k ? "bg-surface text-forest shadow-sh1" : "text-muted"}`}>{l}</button>
              ))}
            </div>
          </div>
          {ageMode === "age" ? (
            <Field label="Age in years" error={badAge ? "Enter an age between 0 and 120" : undefined} hint="Not sure of the birthday? An age is enough.">
              <input data-field="age" className={inputCls} inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="For example 62" />
            </Field>
          ) : (
            <Field label="Date of birth" error={futureDob ? "Date of birth cannot be in the future" : undefined}><input data-field="age" type="date" className={inputCls} value={m.dob} min="1900-01-01" max={new Date().toISOString().slice(0, 10)} onChange={(e) => up("dob", e.target.value)} /></Field>
          )}
          {!implied && <Field label="Gender"><Chips value={m.gender} onChange={(v) => up("gender", v as Member["gender"])} options={[["female", "Female"], ["male", "Male"], ["other", "Other"]]} /></Field>}
        </Card>

        <Card>
          <div>
            <h2 className="t-h3 flex items-center gap-2">Health details <span className="t-micro rounded-md bg-mint-100 px-1.5 py-0.5 text-green-700">Optional</span></h2>
            <p className="t-caption text-muted">Helps the pharmacist and doctor keep {first || "them"} safe. Tap what applies.</p>
          </div>
          <Field label="Ongoing conditions">
            <Chips multi small value={cond.picked} onChange={(v) => setCond({ ...cond, picked: toggle(cond.picked, v) })} options={COMMON_CONDITIONS.map((c) => [c, c])} />
            <input className={`${inputCls} mt-1`} value={cond.other} onChange={(e) => setCond({ ...cond, other: e.target.value.slice(0, 200) })} placeholder="Anything else? Type it here" />
          </Field>
          <Field label="Allergies to medicines">
            <Chips multi small value={alg.picked} onChange={(v) => setAlg({ ...alg, picked: toggle(alg.picked, v) })} options={COMMON_ALLERGIES.map((c) => [c, c])} />
            <input className={`${inputCls} mt-1`} value={alg.other} onChange={(e) => setAlg({ ...alg, other: e.target.value.slice(0, 200) })} placeholder="Any other allergy" />
          </Field>
          <Field label="Their mobile number (optional)" error={ownPhone ? "This is your own number. Add theirs, or leave it empty." : badPhone ? "Enter a 10-digit Indian mobile number" : undefined} hint="Useful if a pharmacist or doctor needs to reach them">
            <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line-2 bg-surface px-3.5 focus-within:border-green focus-within:ring-[3px] focus-within:ring-mint-200">
              <span className="text-ink-2">+91</span><span className="h-5 w-px bg-line-2" />
              <input data-field="phone" type="tel" className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" inputMode="numeric" value={m.phone} onChange={(e) => up("phone", e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98450 12345" />
            </span>
          </Field>
        </Card>

        {!existing && (
          <div data-field="ok" tabIndex={-1} className={`mx-4 flex flex-col gap-1.5 rounded-2xl border bg-surface p-4 outline-none ${tried && !okd ? "border-red" : "border-mint-200"}`}>
            <CheckBox on={okd} onChange={setOkd}>
              {minor ? <>I am {first ? `${first}’s` : "their"} parent or guardian and can manage their health details.</> : <>{first || "This person"} knows I am adding their health details and is okay with it.</>}
            </CheckBox>
            {tried && !okd && <p role="alert" className="t-caption pl-9 text-red">Please confirm before adding them</p>}
          </div>
        )}
        <p className="t-caption flex items-start gap-2 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0 text-green-700" />Saved to your account only. Shared with a pharmacy or doctor only for an order or consult you start. They can ask you to remove it at any time.</p>
        {existing && <div className="px-4"><Btn variant="danger" block icon="trash" onClick={() => setDel(true)}>Remove {existing.name.split(" ")[0]}</Btn></div>}
      </div>

      {del && (
        <Modal onClose={() => setDel(false)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={26} /></span>
          <h3 className="t-h3">Remove {existing?.name}?</h3>
          <p className="t-body-s text-center text-muted">{meds ? `Their ${meds} scheduled ${meds === 1 ? "medicine" : "medicines"} and dose history will be deleted too. ` : ""}This cannot be undone.</p>
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => setDel(false)}>Keep</Btn>
            <Btn variant="danger" block onClick={() => { app.removeMember(m.id); app.notify("Family member removed"); router.replace("/family"); }}>Remove</Btn>
          </div>
        </Modal>
      )}
      {added && (
        <Modal onClose={done}>
          <span className="relative flex size-16 items-center justify-center rounded-full bg-gold text-forest">
            <span className="t-hero">{initials(m.name)}</span>
            <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border-[3px] border-surface bg-green text-white"><Icon name="check" size={12} /></span>
          </span>
          <h3 className="t-h3">{first} is in your family</h3>
          <p className="t-body-s text-center text-muted">Set up medicine reminders for {first} now? It takes a minute, and you can do it later from Medicine schedule.</p>
          <div className="mt-1 flex w-full flex-col gap-2">
            <Btn block icon="pill" onClick={() => { app.set({ activeMember: m.id }); router.replace("/schedule/med/new"); }}>Add {first}’s medicines</Btn>
            <Btn variant="ghost" block onClick={done}>Not now</Btn>
          </div>
        </Modal>
      )}
      {leave && (
        <Modal onClose={() => setLeave(false)}>
          <h3 className="t-h3">Discard your changes?</h3>
          <p className="t-body-s text-center text-muted">{existing ? "What you changed for this person will not be saved." : "This person has not been added yet."}</p>
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => setLeave(false)}>Keep editing</Btn>
            <Btn variant="danger" block onClick={() => { setLeave(false); leaveTo(); }}>Discard</Btn>
          </div>
        </Modal>
      )}
      <ActionBar><Btn size={52} block onClick={save}>{existing ? "Save changes" : first ? `Add ${first} to family` : "Add to family"}</Btn></ActionBar>
    </main>
  );
}

export default function Member_() {
  return <Guard needAddress={false}><MemberScreen /></Guard>;
}
