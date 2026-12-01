"use client";

import { ASSISTANT_ENABLED } from "@/lib/assistant";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Chips, inputCls } from "@/components/form";
import { ActionBar, BrandHeader, Btn, CheckBox, Guard, Icon, ProductArt } from "@/components/ui";
import { product } from "@/lib/data";
import { dateKey, fmtTime, newId, type Food } from "@/lib/family";
import { defaultLine, type RxLine } from "@/lib/rx";
import { useApp } from "@/lib/store";

type Row = RxLine & { on: boolean; stock: number };
const plusDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n - 1); return dateKey(d); };

function FromRxScreen() {
  const app = useApp();
  const router = useRouter();
  const rx = app.rx;
  const people: [string, string][] = [["self", app.profile.name.trim().split(" ")[0] || "Me"], ...app.family.map((m): [string, string] => [m.id, m.name.split(" ")[0]])];
  const [who, setWho] = useState(app.activeMember === "all" ? "self" : app.activeMember);
  const start = useMemo<Row[]>(() => (rx ? (rx.lines ?? rx.meds.map(defaultLine)) : []).filter((l) => product(l.productId)).map((l) => ({ ...l, on: true, stock: l.days * l.times.length })), [rx]);
  const [rows, setRows] = useState<Row[]>(start);
  const [add, setAdd] = useState<Record<number, string>>({});
  if (!rx) return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <BrandHeader title="From a prescription" back="/schedule" overlap><p className="t-hero mt-5">No prescription <span className="text-gold">yet</span></p></BrandHeader>
      <section className="-mt-16 px-4"><div className="flex flex-col items-center gap-3 rounded-3xl bg-surface p-6 text-center shadow-sh2"><p className="text-muted">Upload a prescription, or order a medicine and a doctor will verify it. Its medicines can then become reminders.</p><Btn href="/upload-rx" icon="rx-up">Upload prescription</Btn></div></section>
    </main>
  );

  const up = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const already = (productId: string) => app.meds.some((m) => m.rxId === rx.id && m.productId === productId && m.memberId === who);
  const chosen = rows.filter((r) => r.on && r.times.length > 0 && !already(r.productId));
  const e = rx.kind === "e";
  const confirm = () => {
    chosen.forEach((r) => {
      const p = product(r.productId)!;
      app.upsertMed({ id: newId("m"), memberId: who, name: p.name, productId: p.id, dose: r.dose, times: [...r.times].sort(), food: r.food, days: [], start: dateKey(), end: plusDays(r.days), left: r.stock, perDose: 1, note: "", rxId: rx.id });
    });
    app.set({ activeMember: who });
    app.notify(`${chosen.length} medicine${chosen.length === 1 ? "" : "s"} added to the schedule`);
    router.replace(ASSISTANT_ENABLED && app.assistant.devices.length ? "/assistant" : "/schedule");
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title="Reminders from prescription" back="/schedule" overlap>
        <p className="t-hero mt-5">Turn it into <span className="text-gold">a schedule</span></p>
        <p className="t-body-s mt-1 text-mint-200">{e ? `From ${rx.by}, ${new Date(rx.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}. Check each line, then confirm.` : "We cannot read photos yet, so these are suggestions. Please check every line against your prescription."}</p>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-3">
        <section className="mx-4 flex flex-col gap-2 rounded-2xl bg-surface p-4 shadow-sh2">
          <p className="t-title">Whose medicines are these?</p>
          <Chips value={who} onChange={setWho} options={people} />
        </section>
        {!e && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-gold-ink"><Icon name="info" size={16} className="mt-px shrink-0" />Doses and times below are a starting point only. Reminders repeat what is written on your prescription; they never replace it.</p>}
        {rows.map((r, i) => {
          const p = product(r.productId)!;
          const dup = already(r.productId);
          return (
            <section key={r.productId} className={`mx-4 flex flex-col gap-3 rounded-2xl border bg-surface p-4 ${r.on && !dup ? "border-green" : "border-mint-200"}`}>
              <div className="flex items-center gap-3">
                <span className="art-bg flex size-12 shrink-0 overflow-hidden rounded-xl border border-mint-200 p-1"><ProductArt p={p} scale={0.45} className="size-full" /></span>
                <div className="min-w-0 flex-1"><p className="t-title truncate">{p.name}</p><p className="t-caption truncate text-muted">{dup ? "Already in this schedule" : r.label}</p></div>
                {!dup && <CheckBox on={r.on} onChange={(v) => up(i, { on: v })}>{""}</CheckBox>}
              </div>
              {r.on && !dup && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1"><span className="t-caption text-ink-2">Dose</span><input className={inputCls} value={r.dose} onChange={(ev) => up(i, { dose: ev.target.value.slice(0, 40) })} /></label>
                    <label className="flex flex-col gap-1"><span className="t-caption text-ink-2">For how many days</span><input className={inputCls} inputMode="numeric" value={r.days} onChange={(ev) => { const d = Math.min(365, Number(ev.target.value.replace(/\D/g, "")) || 0); up(i, { days: d, stock: d * r.times.length }); }} /></label>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="t-caption text-ink-2">Times each day</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.times.map((t) => <button key={t} type="button" onClick={() => up(i, { times: r.times.filter((x) => x !== t), stock: r.days * (r.times.length - 1) })} className="press t-btn-s flex h-9 items-center gap-1 rounded-full bg-forest px-3 text-white">{fmtTime(t)}<Icon name="x" size={12} className="text-gold" /></button>)}
                      <input type="time" aria-label="Add a time" className={`${inputCls} !h-9 !w-[120px] !px-2`} value={add[i] ?? ""} onChange={(ev) => { const v = ev.target.value; if (v && !r.times.includes(v)) { up(i, { times: [...r.times, v].sort(), stock: r.days * (r.times.length + 1) }); setAdd({ ...add, [i]: "" }); } else setAdd({ ...add, [i]: v }); }} />
                    </div>
                  </div>
                  <Chips small value={r.food} onChange={(v) => up(i, { food: v as Food })} options={[["before", "Before food"], ["after", "After food"], ["any", "Any time"]]} />
                  <label className="flex items-center gap-3"><span className="t-caption flex-1 text-ink-2">Tablets or doses you have for this course</span><input className={`${inputCls} !w-20 text-center`} inputMode="numeric" value={r.stock} onChange={(ev) => up(i, { stock: Math.min(9999, Number(ev.target.value.replace(/\D/g, "")) || 0) })} /></label>
                </>
              )}
            </section>
          );
        })}
        <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0" /><span className="min-w-0">Nothing starts until you tap Confirm. You can change or stop any reminder later in <Link href="/schedule" className="font-bold text-green underline">Medicine schedule</Link>.</span></p>
      </div>
      <ActionBar><Btn size={52} block disabled={chosen.length === 0} onClick={confirm}>{chosen.length ? `Confirm ${chosen.length} medicine${chosen.length === 1 ? "" : "s"} and start reminders` : "Nothing to add"}</Btn></ActionBar>
    </main>
  );
}

export default function FromRx() {
  return <Guard needAddress={false}><FromRxScreen /></Guard>;
}
