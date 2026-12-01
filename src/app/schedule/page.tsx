"use client";

import { ASSISTANT_ENABLED } from "@/lib/assistant";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, Guard, Icon, Note } from "@/components/ui";
import { useBack } from "@/components/nav";
import { LOW_DAYS, SLOT_ICON, dateKey, daysLeft, doseKey, dosesOn, fmtTime, initials, slotOf, type Slot } from "@/lib/family";
import { today, useApp } from "@/lib/store";
import { plural } from "@/lib/data";

const SLOTS: Slot[] = ["Morning", "Afternoon", "Evening"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function ScheduleScreen() {
  const app = useApp();
  const router = useRouter();
  const back = useBack("/account");
  const [now, setNow] = useState(() => new Date());
  /** A past day picked in the week strip, to look back and mark doses. Null shows today. */
  const [picked, setPicked] = useState<string | null>(null);
  // Keep "due now" and "not marked" honest while the screen stays open.
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const date = today();
  const people = [{ id: "self", name: app.profile.name.trim() || "Me" }, ...app.family.map((m) => ({ id: m.id, name: m.name }))];
  const who = app.activeMember === "all" || people.some((p) => p.id === app.activeMember) ? app.activeMember : "self";
  const mine = app.meds.filter((m) => who === "all" || m.memberId === who);
  const doses = dosesOn(app.meds, who, date);
  const view = picked && picked < date ? picked : date;
  const isToday = view === date;
  const viewDoses = isToday ? doses : dosesOn(app.meds, who, view);
  const viewLabel = new Date(`${view}T12:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
  const status = (k: string) => app.medLog[k];
  const taken = doses.filter((d) => status(d.key) === "taken").length;
  const pct = doses.length ? Math.round((taken / doses.length) * 100) : 0;
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  // A dose more than an hour past its time and not marked counts as missed; one that is due now counts as due.
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const lateBy = (t: string) => mins(hm) - mins(t);
  const missed = doses.filter((d) => !status(d.key) && lateBy(d.time) > 60);
  const next = doses.find((d) => !status(d.key) && lateBy(d.time) <= 60);
  const low = mine.map((m) => ({ m, d: daysLeft(m) })).filter((x) => x.d !== null && x.d <= LOW_DAYS).sort((a, b) => (a.d ?? 0) - (b.d ?? 0));
  const nameOf = (id: string) => (id === "self" ? "Me" : app.family.find((f) => f.id === id)?.name.split(" ")[0] ?? "");

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now); d.setDate(d.getDate() - (6 - i));
    const k = dateKey(d);
    const ds = dosesOn(app.meds, who, k);
    const t = ds.filter((x) => app.medLog[doseKey(x.med.id, k, x.time)] === "taken").length;
    const st = k === date ? "today" : ds.length === 0 ? "none" : t === ds.length ? "done" : t > 0 ? "part" : "miss";
    return { k, label: DAY[d.getDay()], date: d.getDate(), st };
  });
  const completeDays = week.filter((w) => w.st === "done").length;
  const countedDays = week.filter((w) => w.st !== "none" && w.st !== "today").length;

  const refill = (productId?: string, name?: string) => {
    // At the per-item limit the store explains it; the cart still opens so the customer can see what is there.
    if (productId) { if (app.add(productId) === "ok") app.notify(`${name} added to cart`); router.push("/cart"); }
    else { app.notify(`Search for ${name} to refill`); router.push("/search"); }
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-16 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">Medicine dosage reminder</h1>
          <Link href="/family" className="press t-btn-s flex h-11 items-center gap-1 rounded-xl border border-white/30 px-3"><Icon name="user" size={16} />Family</Link>
        </div>
        <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
          {[...(app.family.length ? [{ id: "all", name: "Everyone" }] : []), ...people].map((p) => (
            <button key={p.id} type="button" onClick={() => app.set({ activeMember: p.id })} aria-pressed={who === p.id} className={`press t-btn-s flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 ${who === p.id ? "border-gold bg-gold text-forest" : "border-white/25 text-white"}`}>
              {p.id !== "all" && <span aria-hidden className={`t-micro flex size-6 items-center justify-center rounded-full ${who === p.id ? "bg-forest text-gold" : "bg-white/15"}`}>{initials(p.name)[0]}</span>}{p.name.split(" ")[0]}
            </button>
          ))}
          <Link href="/family/new?next=/schedule" aria-label="Add a family member" className="press t-btn-s flex h-11 shrink-0 items-center gap-1 rounded-full border border-dashed border-white/40 px-3.5 text-mint-200"><Icon name="plus" size={16} />Add</Link>
        </div>
        <div className="mt-5 flex items-center gap-4">
          <span className="flex size-[88px] shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(var(--color-gold) ${pct}%, rgb(255 255 255 / 0.15) 0)` }}>
            <span className="flex size-[70px] flex-col items-center justify-center rounded-full bg-forest"><span className="t-h2 text-gold">{pct}%</span><span className="t-micro text-mint-200">today</span></span>
          </span>
          <div className="min-w-0">
            <p className="t-eyebrow text-gold">Today</p>
            <p className="t-hero">{doses.length ? `${taken} of ${doses.length} doses taken` : "No doses today"}</p>
            <p className="t-body-s text-mint-200">{!doses.length ? (mine.length ? "Nothing scheduled for today" : "Add a medicine to start reminders") : next ? `${lateBy(next.time) >= 0 ? "Due now" : "Next"}: ${next.med.name} · ${fmtTime(next.time)}` : missed.length ? `${plural(missed.length, "dose")} not marked yet` : "Every dose marked for today"}</p>
          </div>
        </div>
      </section>

      <section className="-mt-14 px-4">
        <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
          <div className="flex items-center"><p className="t-title flex-1">This week</p>{countedDays > 0 && <span className="t-micro rounded-md bg-mint-100 px-2 py-0.5 text-green-700">{completeDays} of {countedDays} days complete</span>}</div>
          <div className="flex">
            {week.map((w) => {
              const sel = w.k === view;
              const name = new Date(`${w.k}T12:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
              const word = { today: "today", done: "all doses taken", part: "some doses taken", miss: "doses not marked", none: "no doses" }[w.st];
              return (
                <button key={w.k} type="button" aria-pressed={sel} aria-label={`${name}, ${word}. Show this day`} onClick={() => setPicked(w.st === "today" ? null : w.k)} className="press flex min-h-11 flex-1 flex-col items-center gap-1.5 rounded-xl py-1">
                  {w.st === "done" ? <span className={`flex size-8 items-center justify-center rounded-full bg-forest text-gold ${sel ? "ring-2 ring-green ring-offset-2" : ""}`}><Icon name="check" size={14} /></span>
                    : w.st === "today" ? <span className={`t-micro flex size-8 items-center justify-center rounded-full bg-gold text-forest ${sel ? "ring-2 ring-gold ring-offset-2" : ""}`}>{pct}</span>
                      : <span className={`size-8 rounded-full ${w.st === "miss" ? "border border-dashed border-red/40 bg-red-bg" : w.st === "part" ? "bg-gold-100" : "bg-surface-3"} ${sel ? "ring-2 ring-green ring-offset-2" : ""}`} />}
                  <span className={`t-micro text-center leading-tight ${sel ? "text-forest" : "text-muted"}`}>{w.st === "today" ? "Today" : w.label}<br />{w.date}</span>
                </button>
              );
            })}
          </div>
          <p className="t-caption text-muted">Tap an earlier day to see it and mark doses you took.</p>
        </div>
      </section>

      {!isToday && (
        <section className="mx-4 flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface px-4 py-2" aria-live="polite">
          <Icon name="clock" size={18} className="shrink-0 text-green-700" />
          <p className="t-title min-w-0 flex-1">{viewLabel}</p>
          <button type="button" onClick={() => setPicked(null)} className="press t-btn-s flex h-11 shrink-0 items-center rounded-xl bg-mint-100 px-3 text-green-700">Back to today</button>
        </section>
      )}
      {!isToday && viewDoses.length === 0 && <p className="t-body-s mx-4 text-center text-muted">No doses were scheduled on this day.</p>}

      {isToday && missed.length > 0 && (
        <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-gold-100 bg-gold-50 p-3.5 text-gold-ink" aria-label="Missed doses">
          <p className="t-title flex items-center gap-2 text-forest"><Icon name="alert" size={20} className="text-gold-ink" />{plural(missed.length, "dose")} not marked today</p>
          <p className="t-caption">{missed.slice(0, 3).map((d) => `${d.med.name} at ${fmtTime(d.time)}`).join(", ")}{missed.length > 3 ? ` and ${missed.length - 3} more` : ""}.</p>
          <p className="t-caption">If you took it, tap the circle. If you missed it, ask a pharmacist before taking a missed dose late, and don’t take two doses together to make up for it.</p>
        </section>
      )}

      {low.slice(0, 2).map(({ m, d }) => (
        <section key={m.id} className="mx-4 flex flex-col gap-2.5 rounded-2xl bg-gradient-to-r from-gold to-gold-200 p-3.5 text-forest">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="refill" /></span>
            <div className="min-w-0 flex-1"><p className="t-title truncate">{m.name}{who === "all" ? ` · ${nameOf(m.memberId)}` : ""} · {m.left} left</p><p className="t-caption">{m.left <= 0 ? "None left. Refill or update the stock." : d === 0 ? "Less than a day of supply" : `About ${d} ${d === 1 ? "day" : "days"} of supply`}</p></div>
            <Btn variant="forest" size={48} chevron onClick={() => refill(m.productId, m.name)}>{m.productId ? "Refill" : "Find"}</Btn>
          </div>
          <div className="h-1.5 rounded-full bg-forest/15" role="progressbar" aria-label={`${m.name} supply`} aria-valuenow={d ?? 0} aria-valuemin={0} aria-valuemax={10}><div className="h-full rounded-full bg-forest" style={{ width: `${Math.min(100, ((d ?? 0) / 10) * 100 + 6)}%` }} /></div>
        </section>
      ))}

      {mine.length === 0 && (
        <section className="mx-4 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-mint-300 bg-surface px-6 py-8 text-center">
          <span className="art-bg flex size-14 items-center justify-center rounded-full text-green"><Icon name="pill" size={24} /></span>
          <p className="t-title">No medicines scheduled yet</p>
          <p className="t-caption text-muted">Add a medicine and pick the times. The app reminds you at dose time while it is open, and tracks your stock.</p>
          {ASSISTANT_ENABLED && app.rx && <Link href="/schedule/from-rx" className="t-btn-s mt-1 flex items-center gap-1 text-green"><Icon name="rx-doc" size={14} />Start from your prescription</Link>}
        </section>
      )}

      {SLOTS.map((slot) => {
        const list = viewDoses.filter((d) => slotOf(d.time) === slot);
        if (!list.length) return null;
        const n = list.filter((d) => status(d.key) === "taken").length;
        const full = n === list.length;
        return (
          <section key={slot} className="mx-4 rounded-2xl border border-mint-200 bg-surface px-4 pb-1.5 pt-3.5">
            <div className="flex items-center gap-2.5">
              <span className={`flex size-9 items-center justify-center rounded-xl ${full ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}><Icon name={SLOT_ICON[slot]} size={18} fill={slot !== "Afternoon"} /></span>
              <h2 className="t-h3 flex-1">{slot}</h2>
              <span className={`t-micro rounded-md px-2 py-0.5 ${full ? "bg-forest text-gold" : "bg-mint-100 text-green-700"}`}>{n} of {list.length} taken</span>
            </div>
            <div className="mt-1 divide-y divide-line">
              {list.map((d) => {
                const st = status(d.key);
                const late = !st && (!isToday || lateBy(d.time) > 60);
                const nowDue = isToday && !st && !late && lateBy(d.time) >= 0;
                const how = [d.med.dose, d.med.food === "before" ? "before food" : d.med.food === "after" ? "after food" : ""].filter(Boolean).join(" · ");
                return (
                  <div key={d.key} className="flex items-center gap-3 py-3">
                    <button type="button" aria-pressed={st === "taken"} aria-label={`${d.med.name} at ${fmtTime(d.time)}: ${st === "taken" ? "taken. Tap to undo" : "mark as taken"}`} onClick={() => app.logDose(d.med.id, view, d.time, st === "taken" ? null : "taken")} className="press -m-1.5 flex size-11 shrink-0 items-center justify-center rounded-full">
                      <span className={`flex size-8 items-center justify-center rounded-full transition-colors duration-200 ${st === "taken" ? "bg-green text-white" : st === "skipped" ? "bg-surface-3 text-muted" : late ? "border-[1.5px] border-red/60" : nowDue ? "border-[1.5px] border-green" : "border-[1.5px] border-line-2"}`}>
                        {st === "taken" && <Icon name="check" size={16} />}{st === "skipped" && <Icon name="x" size={14} />}
                      </span>
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className={`t-title block truncate ${st ? "text-muted line-through" : ""}`}>{d.med.name}{who === "all" ? <span className="t-caption no-underline"> · {nameOf(d.med.memberId)}</span> : null}</span>
                      <span className="t-caption block truncate text-muted">{how}{st === "skipped" ? " · skipped" : ""}{d.med.note && !st ? ` · ${d.med.note}` : ""}</span>
                      {late && <span className="t-micro text-red">{isToday ? `Not marked · ${fmtTime(d.time)} has passed` : "Not marked"}</span>}
                      {nowDue && <span className="t-micro text-green-700">Due now</span>}
                    </span>
                    {!st && <button type="button" aria-label={`Skip ${d.med.name} at ${fmtTime(d.time)}`} onClick={() => app.logDose(d.med.id, view, d.time, "skipped")} className="press t-btn-s flex h-11 shrink-0 items-center rounded-xl border-[1.5px] border-line-2 bg-surface px-3 text-ink-2">Skip</button>}
                    {st === "skipped" && <button type="button" aria-label={`Undo skip for ${d.med.name}`} onClick={() => app.logDose(d.med.id, view, d.time, null)} className="press t-btn-s flex h-11 shrink-0 items-center rounded-xl border-[1.5px] border-green bg-surface px-3 text-green">Undo</button>}
                    <span className={`t-btn-s rounded-lg px-2 py-1 ${st ? "bg-surface-2 text-muted" : "bg-mint-100 text-green-700"}`}>{fmtTime(d.time)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {mine.length > 0 && (
        <section className="mx-4 rounded-2xl border border-mint-200 bg-surface px-4 py-3.5">
          <h2 className="t-h3 mb-1">All medicines</h2>
          <div className="divide-y divide-line">
            {mine.map((m) => {
              const d = daysLeft(m);
              const ended = !!m.end && m.end < date;
              const later = !!m.start && m.start > date;
              const days = m.days.length && m.days.length < 7 ? m.days.map((x) => DAY[x]).join(", ") : "Every day";
              return (
                <Link key={m.id} href={`/schedule/med/${m.id}`} className="press flex items-center gap-3 py-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="pill" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="t-title block truncate">{m.name}{who === "all" ? <span className="t-caption"> · {nameOf(m.memberId)}</span> : null}</span>
                    <span className="t-caption block truncate text-muted">{m.dose} · {m.times.map(fmtTime).join(", ")} · {days}</span>
                    {ended ? <span className="t-micro text-muted">Course ended {new Date(`${m.end}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                      : later ? <span className="t-micro text-gold-ink">Starts {new Date(`${m.start}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                        : m.left > 0 || d !== null ? <span className={`t-micro ${d !== null && d <= LOW_DAYS ? "text-red" : "text-green-700"}`}>{m.left} left{d !== null ? ` · about ${d} ${d === 1 ? "day" : "days"}` : ""}{d !== null && d <= LOW_DAYS ? " · refill soon" : ""}</span> : null}
                  </span>
                  <Icon name="chev-r" size={18} className="text-faint" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="px-4"><Btn variant={mine.length ? "secondary" : "primary"} block icon="plus" onClick={() => router.push("/schedule/med/new")}>Add medicine</Btn></div>
      <div className="mx-4 flex flex-col gap-2">
        <Note icon="info">Tap the circle when you take a dose. Reminders show in the app at dose time while MedMate is open, with a phone notification too if you allow it. They can’t reach you when the app is closed. Your schedule is saved to your account, so it is on every device you sign in on.</Note>
        <p className="t-caption px-1 text-muted">This schedule is a reminder you set yourself. Always follow your doctor’s or pharmacist’s instructions, and ask them before you change a dose.</p>
      </div>
    </main>
  );
}

export default function Schedule() {
  return <Guard needAddress={false}><ScheduleScreen /></Guard>;
}
