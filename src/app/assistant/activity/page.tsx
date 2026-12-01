"use client";

import { BrandHeader, Guard, Icon } from "@/components/ui";
import type { EventType } from "@/lib/assistant";
import { dateKey, doseKey, dosesOn } from "@/lib/family";
import { useAssistantStatus } from "@/lib/useAssistant";
import { useApp } from "@/lib/store";

const ICON: Record<EventType, [string, string]> = {
  reminder: ["speaker", "bg-mint-100 text-green-700"], taken: ["check", "bg-forest text-gold"], later: ["clock", "bg-mint-100 text-green-700"], no_answer: ["info", "bg-gold-50 text-gold-ink"],
  escalation: ["bell", "bg-gold-50 text-gold-ink"], refill_due: ["refill", "bg-gold-50 text-gold-ink"], sos: ["alert", "bg-red-bg text-red"], sos_cancel: ["x", "bg-surface-3 text-muted"],
  sos_resolved: ["check", "bg-mint-100 text-green-700"], device_paired: ["plus", "bg-mint-100 text-green-700"], device_offline: ["info", "bg-red-bg text-red"], test: ["speaker", "bg-surface-3 text-muted"],
};
const when = (at: number) => {
  const d = new Date(at), t = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return dateKey(d) === dateKey() ? t : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${t}`;
};
const CH: Record<string, string> = { sms: "SMS", whatsapp: "WhatsApp", call: "Phone call", app: "App alert" };

function ActivityScreen() {
  const app = useApp();
  const { status } = useAssistantStatus(6000);
  const covered = [...new Set(app.assistant.devices.flatMap((d) => d.memberIds))];
  const name = (id: string) => (id === "self" ? app.profile.name.trim().split(" ")[0] || "Me" : app.family.find((m) => m.id === id)?.name.split(" ")[0] ?? "");
  const week = covered.map((id) => {
    let planned = 0, got = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = dateKey(d);
      for (const x of dosesOn(app.meds, id, k)) { if (i === 0 && x.time > new Date().toTimeString().slice(0, 5)) continue; planned++; if (app.medLog[doseKey(x.med.id, k, x.time)] === "taken") got++; }
    }
    return { id, planned, got, pct: planned ? Math.round((got / planned) * 100) : null };
  });

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="Activity" back="/assistant" overlap>
        <p className="t-hero mt-5">What the device <span className="text-gold">has done</span></p>
        <p className="t-body-s mt-1 text-mint-200">Reminders, answers, alerts and refills, newest first.</p>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-4 px-4">
        {week.length > 0 && (
          <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sh2">
            <h2 className="t-h3">Doses taken, <span className="text-green">last 7 days</span></h2>
            {week.map((w) => (
              <div key={w.id} className="flex items-center gap-3">
                <span className="t-title w-20 shrink-0 truncate">{name(w.id)}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-mint-200"><span className="block h-full rounded-full bg-green" style={{ width: `${w.pct ?? 0}%` }} /></span>
                <span className="t-btn-s w-24 shrink-0 text-right">{w.pct === null ? "No doses" : `${w.pct}% · ${w.got}/${w.planned}`}</span>
              </div>
            ))}
          </section>
        )}

        <section className="rounded-2xl border border-mint-200 bg-surface px-4 py-2">
          {!status ? <p className="py-6 text-center text-muted">Loading…</p> : status.events.length === 0 ? <p className="py-8 text-center text-muted">Nothing yet. Events appear once a device is connected.</p> : (
            <ol className="divide-y divide-line">
              {status.events.map((e) => {
                const [ic, cls] = ICON[e.type] ?? ICON.test;
                return (
                  <li key={e.id} className="flex items-start gap-3 py-3">
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${cls}`}><Icon name={ic} size={16} /></span>
                    <span className="min-w-0 flex-1"><span className="t-body-s block text-ink">{e.text}</span><span className="t-caption text-muted">{when(e.at)}{e.channel ? ` · ${CH[e.channel] ?? e.channel}` : ""}</span></span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {status && status.outbox.length > 0 && (
          <section className="flex flex-col gap-2 rounded-2xl border border-gold-100 bg-gold-50 p-4">
            <h2 className="t-h3">Alerts queued</h2>
            <p className="t-caption text-gold-ink">Demo build: these are recorded but not actually sent. WhatsApp, SMS and phone calls switch on when a messaging provider is connected.</p>
            <div className="divide-y divide-gold-100">
              {status.outbox.slice(0, 8).map((o) => (
                <div key={o.id} className="py-2"><p className="t-caption font-bold text-ink">{CH[o.channel] ?? o.channel} → {o.to === "family" ? "family app" : `+91 ${o.to}`}</p><p className="t-caption text-ink-2">{o.text}</p><p className="t-micro text-muted">{when(o.at)}</p></div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export default function Activity() {
  return <Guard><ActivityScreen /></Guard>;
}
