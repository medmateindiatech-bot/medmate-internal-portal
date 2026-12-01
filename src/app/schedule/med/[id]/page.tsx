"use client";

import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { ActionBar, BrandHeader, Btn, Guard, Icon, Modal, Note } from "@/components/ui";
import { useBack } from "@/components/nav";
import { useAsk } from "@/components/permission";
import { PRODUCTS, product } from "@/lib/data";
import { LOW_DAYS, dateKey, daysLeft, fmtTime, newId, type Food, type Med } from "@/lib/family";
import { useApp } from "@/lib/store";

const TIMES: [string, string][] = [["08:00", "Morning 8:00 am"], ["13:00", "Afternoon 1:00 pm"], ["18:00", "Evening 6:00 pm"], ["21:00", "Night 9:00 pm"]];
/** Common doses, and how many units each one uses, so stock goes down by the right amount. */
const DOSES: [string, number][] = [["1 tablet", 1], ["2 tablets", 2], ["½ tablet", 0.5], ["1 capsule", 1], ["5 ml", 5], ["10 ml", 10], ["1 puff", 1], ["1 injection", 1]];
const WEEK: [string, string][] = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]];
const LENGTHS: [string, number][] = [["5 days", 5], ["1 week", 7], ["2 weeks", 14], ["1 month", 30], ["3 months", 90]];
const MAX_TIMES = 6;

const plusDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return dateKey(d); };
const nice = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const listOf = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function MedScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const router = useRouter();
  const ask = useAsk();
  const leaveTo = useBack("/schedule");
  const existing = app.meds.find((m) => m.id === id);
  const [m, setM] = useState<Med>(existing ?? { id: newId("m"), memberId: app.activeMember === "all" ? "self" : app.activeMember, name: "", dose: "1 tablet", times: ["08:00"], food: "after", days: [], start: dateKey(), end: "", left: 30, perDose: 1, note: "" });
  const [base] = useState(() => JSON.stringify(m));
  const [leave, setLeave] = useState(false);
  const [tried, setTried] = useState(false);
  const [del, setDel] = useState(false);
  const [custom, setCustom] = useState("");
  const [typing, setTyping] = useState(false);
  const [stockText, setStockText] = useState(String(existing?.left ?? 30));
  const [perText, setPerText] = useState(String(existing?.perDose ?? 1));
  const up = <K extends keyof Med>(k: K, v: Med[K]) => setM((x) => ({ ...x, [k]: v }));
  const people: [string, string][] = [["self", app.profile.name.trim().split(" ")[0] || "Me"], ...app.family.map((f): [string, string] => [f.id, f.name.split(" ")[0]])];
  const q = m.name.trim().toLowerCase();
  const hits = useMemo(() => (typing && q.length >= 2 ? PRODUCTS.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6) : []), [q, typing]);
  const allTimes = [...new Set([...TIMES.map(([t]) => t), ...m.times])].sort();
  const toggleTime = (t: string) => {
    if (!m.times.includes(t) && m.times.length >= MAX_TIMES) return app.notify(`Up to ${MAX_TIMES} times a day`);
    up("times", m.times.includes(t) ? m.times.filter((x) => x !== t) : [...m.times, t].sort());
  };
  const toggleDay = (d: string) => { const n = Number(d); up("days", (m.days.includes(n) ? m.days.filter((x) => x !== n) : [...m.days, n]).sort()); };
  if (id !== "new" && !existing) return <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"><span className="flex size-16 items-center justify-center rounded-full bg-surface-3 text-muted"><Icon name="pill" size={28} /></span><p className="t-title">That medicine is no longer on the schedule</p><p className="t-body-s text-muted">It may have been removed on another device.</p><Btn variant="secondary" href="/schedule">Open schedule</Btn></main>;

  const linked = m.productId ? product(m.productId) : undefined;
  const whoName = people.find(([k]) => k === m.memberId)?.[1] ?? "Me";
  const dup = !!q && app.meds.some((x) => x.id !== m.id && x.memberId === m.memberId && x.name.trim().toLowerCase() === q);
  const err = {
    name: !m.name.trim() ? "Please add the medicine name" : m.name.trim().length < 2 ? "Too short" : "",
    dose: !m.dose.trim() ? "Add the dose, for example 1 tablet" : "",
    times: m.times.length === 0 ? "Pick at least one time" : "",
    end: m.end && m.end < m.start ? "Must be on or after the start date" : "",
    per: !(m.perDose > 0) ? "At least ½ unit per dose" : m.perDose > 50 ? "That looks too high. Check the number." : "",
    stock: m.left < 0 ? "Cannot be negative" : "",
  };
  const pickDose = (v: string) => {
    const units = DOSES.find(([d]) => d === v)?.[1];
    setM((x) => ({ ...x, dose: v, perDose: units ?? x.perDose }));
    if (units) setPerText(String(units));
  };
  const supply = daysLeft({ ...m, times: m.times.length ? m.times : ["08:00"] });
  const runOut = supply !== null && m.left > 0 ? plusDays(dateKey(), supply) : null;
  const courseEndsFirst = runOut && m.end && m.end <= runOut;
  const freq = m.days.length === 0 || m.days.length === 7 ? "every day" : `on ${listOf(WEEK.filter(([k]) => m.days.includes(Number(k))).map(([, l]) => l))}`;
  const food = m.food === "before" ? "before food" : m.food === "after" ? "after food" : "";

  const dirty = JSON.stringify(m) !== base || custom !== "";
  const back = () => (dirty ? setLeave(true) : leaveTo());
  const save = async () => {
    setTried(true);
    const first = (Object.keys(err) as (keyof typeof err)[]).find((k) => err[k]);
    if (first) {
      const el = document.querySelector<HTMLElement>(`[data-field="${first}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    app.upsertMed({ ...m, name: m.name.trim(), dose: m.dose.trim(), note: m.note.trim(), days: m.days.length === 7 ? [] : m.days });
    app.notify(existing ? "Changes saved" : `${m.name.trim()} added to the schedule`);
    app.set({ activeMember: m.memberId });
    // First medicine added and notifications never asked: ask once, saying exactly what they are for.
    if (!existing && !app.perms.notifications) await ask("notifications", "To alert you at dose time while MedMate is open on this phone. Reminders also show on your schedule. They can’t reach you when the app is closed.");
    router.replace("/schedule");
  };
  const show = (k: keyof typeof err) => (tried || k === "end" || k === "per" || k === "stock" ? err[k] || undefined : undefined);
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title={existing ? "Edit medicine" : "Add medicine"} onBack={back} overlap>
        <p className="t-hero mt-5 truncate">{existing ? m.name || existing.name : <>What do you <span className="text-gold">take?</span></>}</p>
        <p className="t-body-s mt-1 text-mint-200">Set the times. Reminders show in the app at dose time while it is open, and we track how much is left.</p>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-4">
        <Card>
          {people.length > 1 && <Field label="For"><Chips value={m.memberId} onChange={(v) => up("memberId", v)} options={people} /></Field>}
          <Field label="Medicine name" error={show("name")} hint={dup ? `${m.name.trim()} is already on ${whoName === "Me" ? "your" : `${whoName}’s`} schedule. You can still add it.` : undefined}>
            <input data-field="name" className={inputCls} value={m.name} onChange={(e) => { setTyping(true); setM((x) => ({ ...x, name: e.target.value.slice(0, 80), productId: undefined })); }} placeholder="Search or type a name, as on the strip" autoComplete="off" role="combobox" aria-expanded={hits.length > 0} aria-controls="med-hits" aria-autocomplete="list" />
          </Field>
          {hits.length > 0 && (
            <div id="med-hits" role="listbox" className="-mt-1 divide-y divide-line overflow-hidden rounded-xl border border-mint-200">
              {hits.map((p) => (
                <button key={p.id} type="button" role="option" aria-selected={false} onClick={() => { setTyping(false); setM((x) => ({ ...x, name: p.name, productId: p.id })); }} className="press flex min-h-11 w-full items-center gap-2.5 bg-surface px-3 py-2.5 text-left">
                  <Icon name="pill" size={16} className="text-green-700" /><span className="min-w-0 flex-1"><span className="t-title block truncate">{p.name}</span><span className="t-caption block truncate text-muted">{p.sub}</span></span>
                  {p.rx && <span className="t-micro shrink-0 rounded-md bg-red-bg px-1.5 py-px text-red">Rx</span>}
                </button>
              ))}
              <button type="button" onClick={() => setTyping(false)} className="t-caption flex min-h-11 w-full items-center bg-mint-50 px-3 text-ink-2">Not listed? Keep “{m.name.trim()}” as typed</button>
            </div>
          )}
          {linked && <p className="t-caption -mt-1 flex items-start gap-1.5 text-green-700"><Icon name="check" size={14} className="shrink-0 mt-px" /><span className="min-w-0">Found in the MedMate catalogue, so you can refill in one tap.</span></p>}
          {linked?.rx && <Note tone="gold" icon="rx-doc">Prescription medicine. Take it only as your doctor prescribed. A refill needs a valid prescription.</Note>}
        </Card>

        <Card title="How much, and when">
          <Field label="Dose" error={show("dose")}>
            <Chips small value={DOSES.some(([d]) => d === m.dose) ? m.dose : ""} onChange={pickDose} options={DOSES.map(([d]) => [d, d])} />
            <input data-field="dose" className={`${inputCls} mt-1`} value={m.dose} onChange={(e) => up("dose", e.target.value.slice(0, 40))} placeholder="Or type your own, for example 2 tablets" />
          </Field>
          <Field label={`Times each day · ${m.times.length} of up to ${MAX_TIMES}`} error={show("times")}>
            <div data-field="times" tabIndex={-1} className="outline-none"><Chips multi small value={m.times} onChange={toggleTime} options={allTimes.map((t) => [t, TIMES.find(([x]) => x === t)?.[1] ?? fmtTime(t)])} /></div>
            <div className="mt-1 flex gap-2">
              <input type="time" className={`${inputCls} min-w-0 flex-1`} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Add another time" />
              <Btn variant="soft" size={48} disabled={!custom || m.times.includes(custom)} onClick={() => { if (custom && !m.times.includes(custom)) toggleTime(custom); setCustom(""); }}>{custom && m.times.includes(custom) ? "Added" : "Add time"}</Btn>
            </div>
          </Field>
          <Field label="With food"><Chips value={m.food} onChange={(v) => up("food", v as Food)} options={[["before", "Before food"], ["after", "After food"], ["any", "Any time"]]} /></Field>
          <Field label="Days" hint={m.days.length === 0 || m.days.length === 7 ? "Every day. Tap days to pick only some." : `Only ${freq.replace("on ", "")}`}>
            <Chips multi small value={m.days.map(String)} onChange={toggleDay} options={WEEK} />
            {m.days.length > 0 && m.days.length < 7 && <button type="button" onClick={() => up("days", [])} className="t-btn-s mt-1 flex min-h-11 items-center self-start text-green">Every day</button>}
          </Field>
        </Card>

        <Card title="Duration and stock">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts"><input type="date" className={inputCls} value={m.start} onChange={(e) => up("start", e.target.value || dateKey())} /></Field>
            <Field label="Ends (optional)" error={show("end")}><input data-field="end" type="date" className={inputCls} value={m.end} min={m.start} onChange={(e) => up("end", e.target.value)} /></Field>
          </div>
          <div className="-mt-1 flex flex-wrap gap-2" aria-label="Quick course length">
            {LENGTHS.map(([l, n]) => {
              const target = plusDays(m.start, n - 1);
              const on = m.end === target;
              return <button key={l} type="button" aria-pressed={on} onClick={() => up("end", on ? "" : target)} className={`press t-btn-s flex h-11 items-center rounded-full border-[1.5px] px-3 ${on ? "border-green bg-forest text-white" : "border-line-2 bg-surface text-ink-2"}`}>{l}</button>;
            })}
            <button type="button" aria-pressed={!m.end} onClick={() => up("end", "")} className={`press t-btn-s flex h-11 items-center rounded-full border-[1.5px] px-3 ${!m.end ? "border-green bg-forest text-white" : "border-line-2 bg-surface text-ink-2"}`}>Ongoing</button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Units in stock" error={show("stock")} hint="Tablets, capsules or ml you have now">
              <input data-field="stock" className={inputCls} inputMode="numeric" value={stockText} onChange={(e) => { const t = e.target.value.replace(/\D/g, "").slice(0, 4); setStockText(t); up("left", Number(t) || 0); }} />
            </Field>
            <Field label="Units per dose" error={show("per")} hint="Set by the dose you pick">
              <input data-field="per" className={inputCls} inputMode="decimal" value={perText} onChange={(e) => { const t = e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 4); setPerText(t); up("perDose", Number(t) || 0); }} />
            </Field>
          </div>
          {m.left === 0
            ? <p className="t-caption text-gold-ink">No stock entered, so we can’t tell you when to refill.</p>
            : runOut && !err.per && <p className="t-caption flex items-start gap-1.5 text-green-700"><Icon name="refill" size={14} className="shrink-0 mt-px" /><span className="min-w-0">{courseEndsFirst ? `Enough for the whole course (ends ${nice(m.end)}).` : `Lasts about ${supply} ${supply === 1 ? "day" : "days"}, until around ${nice(runOut)}. We’ll flag it ${LOW_DAYS} days before.`}</span></p>}
          <Field label="Note (optional)" hint={`${m.note.length}/120`}><input className={inputCls} value={m.note} onChange={(e) => up("note", e.target.value.slice(0, 120))} placeholder="For example take with a full glass of water" /></Field>
        </Card>

        {m.name.trim() && m.times.length > 0 && (
          <section className="mx-4 flex items-start gap-3 rounded-2xl bg-forest p-4 text-white" aria-label="Summary">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name="bell" size={20} /></span>
            <p className="t-body-s min-w-0 flex-1 text-mint-200">
              <b className="text-white">{whoName === "Me" ? "You" : whoName}</b>: <b className="text-white">{m.dose || "a dose"}</b> of <b className="text-white">{m.name.trim()}</b> at {listOf(m.times.map(fmtTime))}, {freq}{food ? `, ${food}` : ""}, from {nice(m.start)}{m.end ? ` to ${nice(m.end)}` : ""}. MedMate reminds you at these times while the app is open.
            </p>
          </section>
        )}
        <div className="mx-4"><Note icon="info">Missed a dose? Ask a pharmacist before taking a missed dose late, and never take two doses together to make up for it.</Note></div>
        {existing && <div className="px-4"><Btn variant="danger" block icon="trash" onClick={() => setDel(true)}>Remove this medicine</Btn></div>}
      </div>
      {del && (
        <Modal onClose={() => setDel(false)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={24} /></span>
          <h3 className="t-h3">Remove {existing?.name}?</h3>
          <p className="t-body-s text-center text-muted">Its reminders and dose history will be deleted. This cannot be undone. If the course has simply ended, you can set an end date instead.</p>
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => setDel(false)}>Keep</Btn>
            <Btn variant="danger" block onClick={() => { app.removeMed(m.id); app.notify("Medicine removed"); router.replace("/schedule"); }}>Remove</Btn>
          </div>
        </Modal>
      )}
      {leave && (
        <Modal onClose={() => setLeave(false)}>
          <h3 className="t-h3">Discard your changes?</h3>
          <p className="t-body-s text-center text-muted">{existing ? "What you changed for this medicine will not be saved." : "This medicine has not been added yet."}</p>
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => setLeave(false)}>Keep editing</Btn>
            <Btn variant="danger" block onClick={() => { setLeave(false); leaveTo(); }}>Discard</Btn>
          </div>
        </Modal>
      )}
      <ActionBar><Btn size={52} block onClick={() => void save()}>{existing ? "Save changes" : "Add to schedule"}</Btn></ActionBar>
    </main>
  );
}

export default function Med() {
  return <Guard needAddress={false}><MedScreen /></Guard>;
}
