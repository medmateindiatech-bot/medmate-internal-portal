"use client";

import { useEffect, useState } from "react";
import type { Settings } from "@/server/tower/settings";
import { Button, Chip, field } from "./kit";

type Staff = { id: string; name: string; role: string; roleName: string };
type Ph = { id: string; name: string; area: string };
type Data = { settings: Settings; canEdit: boolean; staff: Staff[]; pharmacies: Ph[]; demoAvailable?: boolean };

/** Plain names for each timer, grouped the way the spec lists them. Minutes unless marked. */
const TIMER_GROUPS: { title: string; items: [keyof Settings["timers"], string][] }[] = [
  { title: "Pharmacy", items: [["offerFirstSec", "First pharmacy has (seconds) to accept"], ["offerNextSec", "Each next pharmacy has (seconds)"], ["confirmAmber", "Not confirmed: amber after"], ["confirmRed", "Not confirmed: red after"], ["confirmFastAmber", "Express not confirmed: amber after"], ["confirmFastRed", "Express not confirmed: red after"], ["quietMisses", "Missed offers before a store counts as quiet"], ["quietWindow", "…within this many minutes"]] },
  { title: "Customer and prescription", items: [["customerAmber", "Customer hasn't answered: amber after"], ["rxAmber", "Prescription not verified: amber after"], ["promiseWarn", "Warn this long before the promise"], ["unreachableWait", "Customer unreachable: wait before return"]] },
  { title: "Rider", items: [["riderAmber", "No rider: amber after"], ["riderRed", "No rider: red after"], ["riderFastAmber", "Express no rider: amber after"], ["riderFastRed", "Express no rider: red after"], ["pickupAmber", "Not picked up: amber after"], ["gpsStale", "No live location for"], ["coldWarn", "Cold-chain: warn after pickup"], ["coldLimit", "Cold-chain: limit after pickup"], ["otpMaxTries", "Wrong delivery codes before lock"]] },
  { title: "Clean-up", items: [["stuckHours", "Unfinished order counts as stuck after (hours)"]] },
];

export function SettingsView({ onDone }: { onDone: (msg: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => fetch("/api/tower/settings", { cache: "no-store" }).then((r) => r.json()).then((x: Data) => { setD(x); setS(x.settings); }).catch(() => setErr("Could not load settings"));
  useEffect(() => { void load(); }, []);
  if (!d || !s) return <p className="t-caption text-muted">{err || "Loading settings…"}</p>;
  const ro = !d.canEdit;
  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const save = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/tower/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) }).catch(() => null);
    const x = (await r?.json().catch(() => ({}))) as { error?: string; settings?: Settings };
    setBusy(false);
    if (!r?.ok || !x.settings) { setErr(x?.error ?? "Could not save"); return; }
    setS(x.settings); onDone("Settings saved");
  };
  const n = (v: string) => Number(v.replace(/\D/g, "") || 0);
  const zoneOf = (ph: string) => s.cities.flatMap((c) => c.zones).find((z) => z.pharmacies.includes(ph));
  const moveTo = (ph: string, cityIdx: number, zoneIdx: number, on: boolean) => {
    const cities = s.cities.map((c, ci) => ({ ...c, zones: c.zones.map((z, zi) => ({ ...z, pharmacies: (ci === cityIdx && zi === zoneIdx && on) ? [...z.pharmacies.filter((p) => p !== ph), ph] : z.pharmacies.filter((p) => p !== ph) })) }));
    set({ cities });
  };

  return (
    <div className="space-y-4 pb-24">
      {ro && <p className="t-caption rounded-lg bg-surface-2 px-3 py-2 text-ink-2">Only a city manager can change settings. You can see what is set.</p>}
      {d.demoAvailable && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-gold bg-gold-50 p-4">
          <div className="min-w-0 flex-1"><p className="t-title">Test site: load demo orders</p><p className="t-caption text-ink-2">Adds a demo customer (+91 9000000777) with 15 orders showing every problem type, so each action can be tried. Works once on this site. Never shown on the live site.</p></div>
          <Button disabled={busy} onClick={async () => { setBusy(true); const r = await fetch("/api/tower/demo", { method: "POST" }).catch(() => null); const x = (await r?.json().catch(() => ({}))) as { error?: string; orders?: number }; setBusy(false); if (r?.ok) { onDone(`Loaded ${x.orders} demo orders`); void load(); } else setErr(x?.error ?? "Could not load demo orders"); }}>Load demo orders</Button>
        </section>
      )}
      {s.updatedBy && <p className="t-caption text-muted">Last changed by {s.updatedBy} on {new Date(s.updatedAt ?? 0).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.</p>}

      <section className="grid gap-4 lg:grid-cols-2">
        {TIMER_GROUPS.map((g) => (
          <div key={g.title} className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="t-title mb-2">{g.title} timers</h3>
            <div className="space-y-1.5">
              {g.items.map(([k, label]) => (
                <label key={k} className="flex items-center gap-3 text-sm">
                  <span className="flex-1 text-ink-2">{label}</span>
                  <input disabled={ro} className={`${field} w-20 text-right`} inputMode="numeric" value={s.timers[k]} onChange={(e) => set({ timers: { ...s.timers, [k]: n(e.target.value) } })} aria-label={label} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-title mb-2">Money and approvals</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {(["agent", "lead", "manager"] as const).map((r) => (
            <label key={r} className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Goodwill credit limit · {{ agent: "Desk agent", lead: "Shift lead", manager: "City manager" }[r]} (₹)</span>
              <input disabled={ro} className={field} inputMode="numeric" value={s.creditLimit[r]} onChange={(e) => set({ creditLimit: { ...s.creditLimit, [r]: n(e.target.value) } })} /></label>
          ))}
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Refunds above this need a second person (₹)</span>
            <input disabled={ro} className={field} inputMode="numeric" value={s.approvals.refundAbove} onChange={(e) => set({ approvals: { ...s.approvals, refundAbove: n(e.target.value) } })} /></label>
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Rider cash limit before cash orders stop (₹)</span>
            <input disabled={ro} className={field} inputMode="numeric" value={s.riderCashLimit} onChange={(e) => set({ riderCashLimit: n(e.target.value) })} /></label>
          <label className="flex items-center gap-2 text-sm"><input disabled={ro} type="checkbox" checked={s.approvals.handDelivered} onChange={(e) => set({ approvals: { ...s.approvals, handDelivered: e.target.checked } })} /> Every "mark delivered by hand" needs a second person</label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-title mb-2">Compliance and riders</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Days to answer a customer privacy request (law: at most 90)</span>
            <input disabled={ro} className={field} inputMode="numeric" value={s.compliance.grievanceDays} onChange={(e) => set({ compliance: { ...s.compliance, grievanceDays: n(e.target.value) } })} /></label>
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Days to answer a rider concern</span>
            <input disabled={ro} className={field} inputMode="numeric" value={s.compliance.concernDays} onChange={(e) => set({ compliance: { ...s.compliance, concernDays: n(e.target.value) } })} /></label>
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Flag accounts unused for (years)</span>
            <input disabled={ro} className={field} inputMode="numeric" value={s.compliance.inactiveYears} onChange={(e) => set({ compliance: { ...s.compliance, inactiveYears: n(e.target.value) } })} /></label>
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Rider pay per delivered trip (₹), until real payouts exist</span>
            <input disabled={ro} className={field} inputMode="numeric" value={s.riderPay.perTrip} onChange={(e) => set({ riderPay: { ...s.riderPay, perTrip: n(e.target.value) } })} /></label>
          <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">Karnataka welfare fee (% of rider payout; confirm the notified rate)</span>
            <input disabled={ro} className={field} inputMode="decimal" value={s.riderPay.welfareFeePct} onChange={(e) => set({ riderPay: { ...s.riderPay, welfareFeePct: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 } })} /></label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-title mb-2">Dispatch, delivery times, cases and payouts</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={ro} checked={s.ops.autoDispatch} onChange={(e) => set({ ops: { ...s.ops, autoDispatch: e.target.checked } })} /><span className="text-ink-2">Offer packed orders to the best rider first (automatic dispatch)</span></label>
          {([
            ["offerSec", "Seconds each rider has to take an offered trip"], ["tries", "Riders tried before offering to all"], ["groupKm", "Group two orders when drops are within (km)"],
            ["maxActive", "Trips one rider may carry at once"], ["rainExtraMin", "Extra minutes promised in rain mode"], ["caseHours", "Hours to resolve a customer case"],
            ["autoRefundUpTo", "Refunds approved by rule up to (₹)"], ["commissionPct", "Default pharmacy commission (%)"], ["farDeliveryM", "Flag a delivery marked this far from the address (m)"],
          ] as const).map(([k, label]) => (
            <label key={k} className="flex flex-col gap-1 text-sm"><span className="text-ink-2">{label}</span>
              <input disabled={ro} className={field} inputMode="numeric" value={s.ops[k]} onChange={(e) => set({ ops: { ...s.ops, [k]: n(e.target.value) } })} /></label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-title mb-1">Pharmacy business and rider pay</h3>
        <p className="t-caption mb-3 text-muted">Plan prices are placeholders until MedMate sets real ones. Bills go out on the first of each month; promotion spend above a plan's free credit is taken from the payout.</p>
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          {s.business.plans.map((p, pi) => (
            <div key={p.id} className="space-y-2 rounded-xl border border-line p-3">
              <input disabled={ro} className={`${field} w-full font-semibold`} value={p.name} onChange={(e) => set({ business: { ...s.business, plans: s.business.plans.map((x, i) => (i === pi ? { ...x, name: e.target.value } : x)) } })} aria-label="Plan name" />
              {([["fee", "Monthly fee (₹)"], ["commissionPct", "Commission (%)"], ["promoCredit", "Free promotion credit a month (₹)"]] as const).map(([k, label]) => (
                <label key={k} className="flex flex-col gap-1 text-sm"><span className="text-ink-2">{label}</span>
                  <input disabled={ro} className={field} inputMode="numeric" value={p[k]} onChange={(e) => set({ business: { ...s.business, plans: s.business.plans.map((x, i) => (i === pi ? { ...x, [k]: n(e.target.value) } : x)) } })} /></label>
              ))}
              <label className="flex flex-col gap-1 text-sm"><span className="text-ink-2">What's included</span>
                <input disabled={ro} className={field} value={p.perks} onChange={(e) => set({ business: { ...s.business, plans: s.business.plans.map((x, i) => (i === pi ? { ...x, perks: e.target.value } : x)) } })} /></label>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {([["trialDays", "Free trial for a new pharmacy (days)"], ["promoMinCpo", "Lowest promotion cost per order (₹)"], ["promoMaxBoost", "A promoted pharmacy is recommended if at most this much dearer (₹)"], ["chatReplyMin", "Minutes before a waiting chat turns red"]] as const).map(([k, label]) => (
            <label key={k} className="flex flex-col gap-1 text-sm"><span className="text-ink-2">{label}</span>
              <input disabled={ro} className={field} inputMode="numeric" value={s.business[k]} onChange={(e) => set({ business: { ...s.business, [k]: n(e.target.value) } })} /></label>
          ))}
          {([["perKm", "Rider pay per km, pharmacy to door (₹)"], ["dailyTarget", "Trips in a day for the daily bonus (0 = no bonus)"], ["dailyBonus", "Daily bonus (₹)"]] as const).map(([k, label]) => (
            <label key={k} className="flex flex-col gap-1 text-sm"><span className="text-ink-2">{label}</span>
              <input disabled={ro} className={field} inputMode="numeric" value={s.riderPay[k]} onChange={(e) => set({ riderPay: { ...s.riderPay, [k]: n(e.target.value) } })} /></label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <div className="mb-2 flex items-center gap-2"><h3 className="t-title flex-1">Cities and zones</h3>{!ro && <Button small tone="secondary" onClick={() => set({ cities: [...s.cities, { id: "", name: "New city", zones: [] }] })}>Add city</Button>}</div>
        <p className="t-caption mb-3 text-muted">Each pharmacy belongs to one zone. Desk agents see only the zones they work; leads and managers see their whole city.</p>
        <div className="space-y-4">
          {s.cities.map((c, ci) => (
            <div key={ci} className="rounded-xl border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <input disabled={ro} className={`${field} w-48 font-semibold`} value={c.name} onChange={(e) => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, name: e.target.value } : x)) })} aria-label="City name" />
                <Chip>{c.zones.reduce((t, z) => t + z.pharmacies.length, 0)} pharmacies</Chip>
                {!ro && <Button small tone="ghost" onClick={() => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, zones: [...x.zones, { id: "", name: "New zone", pharmacies: [] }] } : x)) })}>Add zone</Button>}
                {!ro && s.cities.length > 1 && <Button small tone="ghost" onClick={() => set({ cities: s.cities.filter((_, i) => i !== ci) })}>Remove city</Button>}
              </div>
              {c.zones.length === 0 && <p className="t-caption text-muted">No zones yet. Add a zone and tick its pharmacies to start this city.</p>}
              <div className="grid gap-2 md:grid-cols-2">
                {c.zones.map((z, zi) => (
                  <div key={zi} className="rounded-lg bg-surface-2 p-2.5">
                    <div className="mb-1.5 flex gap-2"><input disabled={ro} className={`${field} flex-1`} value={z.name} onChange={(e) => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, zones: x.zones.map((y, j) => (j === zi ? { ...y, name: e.target.value } : y)) } : x)) })} aria-label="Zone name" />
                      {!ro && <Button small tone="ghost" onClick={() => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, zones: x.zones.filter((_, j) => j !== zi) } : x)) })}>Remove</Button>}</div>
                    {d.pharmacies.map((p) => {
                      const other = zoneOf(p.id);
                      return <label key={p.id} className="flex items-center gap-2 py-0.5 text-sm"><input disabled={ro} type="checkbox" checked={z.pharmacies.includes(p.id)} onChange={(e) => moveTo(p.id, ci, zi, e.target.checked)} /> {p.name} <span className="t-caption text-muted">{p.area}{other && other !== z ? ` · now in ${other.name}` : ""}</span></label>;
                    })}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-title mb-1">Pharmacies on the dashboard</h3>
        <p className="t-caption mb-2 text-muted">Ticked pharmacies get orders on the pharmacy dashboard, with offer timers: if they don't answer in time, the customer is asked to choose another pharmacy. Leave a pharmacy unticked until its staff are trained; MedMate staff keep confirming its orders by phone.</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {d.pharmacies.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm"><input disabled={ro} type="checkbox" checked={s.dashboardStores.includes(p.id)} onChange={(e) => set({ dashboardStores: e.target.checked ? [...s.dashboardStores, p.id] : s.dashboardStores.filter((x) => x !== p.id) })} /> {p.name} <span className="t-caption text-muted">{p.area}</span></label>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-title mb-2">Who works where</h3>
        <table className="w-full text-sm">
          <thead className="text-left text-ink-2"><tr><th className="t-caption py-1.5 font-bold">Person</th><th className="t-caption font-bold">City</th><th className="t-caption font-bold">Zones (desk agents and support)</th></tr></thead>
          <tbody>
            {d.staff.map((p) => {
              const sc = s.scopes[p.id] ?? {};
              const city = s.cities.find((c) => c.id === sc.city);
              const setSc = (v: { city?: string; zones?: string[] }) => set({ scopes: { ...s.scopes, [p.id]: v } });
              return (
                <tr key={p.id} className="border-t border-line align-top">
                  <td className="py-2"><p className="font-semibold">{p.name}</p><p className="t-micro text-muted">{p.roleName}</p></td>
                  <td className="py-2"><select disabled={ro} className={field} value={sc.city ?? ""} onChange={(e) => setSc({ city: e.target.value || undefined })}><option value="">Every city</option>{s.cities.filter((c) => c.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>
                  <td className="py-2">{(p.role === "agent" || p.role === "support") && city ? (
                    <div className="flex flex-wrap gap-3">{city.zones.map((z) => <label key={z.id} className="flex items-center gap-1.5"><input disabled={ro} type="checkbox" checked={!!sc.zones?.includes(z.id)} onChange={(e) => setSc({ ...sc, zones: e.target.checked ? [...(sc.zones ?? []), z.id] : (sc.zones ?? []).filter((x) => x !== z.id) })} />{z.name}</label>)}<span className="t-caption text-muted">{sc.zones?.length ? "" : "(none ticked = whole city)"}</span></div>
                  ) : <span className="t-caption text-muted">{p.role === "agent" || p.role === "support" ? "Choose a city first" : "Whole city"}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="t-caption mt-2 text-muted">People and their PINs are set by the administrator (TOWER_STAFF). New cities need their pharmacies added to the app before orders can come in.</p>
      </section>

      {!ro && (
        <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center gap-3 border-t border-line bg-surface px-5 py-3 shadow-sh3">
          {err ? <p role="alert" className="t-caption flex-1 font-semibold text-red">{err}</p> : <p className="t-caption flex-1 text-muted">Changes apply to everyone as soon as you save, and are recorded in the activity log.</p>}
          <Button tone="secondary" onClick={() => { setS(d.settings); setErr(""); }}>Undo changes</Button>
          <Button disabled={busy} onClick={save}>Save settings</Button>
        </div>
      )}
    </div>
  );
}
