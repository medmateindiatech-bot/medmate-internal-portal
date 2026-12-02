"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Settings } from "@/server/tower/settings";
import { flatten, getPath, PLAN_FIELDS, SECTIONS, setPath, settingsChanges, type Change, type FieldDef, type Names } from "@/lib/tower-settings-fields";
import { Button, Chip, field } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Tiles, Toggle, textMatch, useUrlState, type Col } from "./grid";
import { Err, iso } from "./ops";

type Staff = { id: string; name: string; role: string; roleName: string };
type Ph = { id: string; name: string; area: string };
type Data = { settings: Settings; defaults: Settings; canEdit: boolean; staff: Staff[]; pharmacies: Ph[]; demo?: { last: { at: number; by: string } | null } | null };
type Version = { key: string; at: number; by: string; name: string; role: string; changes: Change[]; note?: string };
const STRUCTURE = new Set(["Cities and zones", "Pharmacies on the dashboard", "Who works where"]);
const when = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const show = (v: unknown, kind?: string) => (kind === "bool" ? (v ? "On" : "Off") : v === undefined || v === null || v === "" ? "–" : String(v));

function useHistory(from: string, to: string, bump: number) {
  const [d, setD] = useState<Version[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/tower/settings?view=history&from=${from}&to=${to}`, { cache: "no-store" }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); if (live) { setD(j.items); setErr(""); } }).catch((e) => live && setErr(String(e.message ?? "Could not load")));
    return () => { live = false; };
  }, [from, to, bump]);
  return { d, err };
}

export function SettingsView({ onDone }: { onDone: (msg: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useUrlState("mode", "settings");
  const [q, setQ] = useUrlState("q", "");
  const [sec, setSec] = useUrlState("sec", "");
  const [onlyDiff, setOnlyDiff] = useUrlState("onlyDiff", false);
  const [onlyUnsaved, setOnlyUnsaved] = useState(false);
  const [note, setNote] = useState("");
  const [review, setReview] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [bump, setBump] = useState(0);
  const load = useCallback(() => fetch("/api/tower/settings", { cache: "no-store" }).then((r) => r.json()).then((x: Data) => { setD(x); setS(x.settings); }).catch(() => setErr("Could not load settings")), []);
  useEffect(() => { void load(); }, [load]);
  const now = Date.now();
  const recent = useHistory(iso(now - 29 * 864e5), iso(now), bump);
  const names: Names = useMemo(() => ({ pharmacies: Object.fromEntries((d?.pharmacies ?? []).map((p) => [p.id, p.name])), staff: Object.fromEntries((d?.staff ?? []).map((p) => [p.id, p.name])) }), [d]);
  const pending = useMemo(() => (d && s ? settingsChanges(d.settings, s, names) : []), [d, s, names]);
  const offDefault = useMemo(() => (d && s ? settingsChanges(d.defaults, s, names).filter((c) => !STRUCTURE.has(c.section)) : []), [d, s, names]);
  if (!d || !s) return <p className="t-caption text-muted">{err || "Loading settings…"}</p>;
  const ro = !d.canEdit;
  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const unsavedKeys = new Set(pending.map((c) => c.key));
  const defaultKeys = new Set(offDefault.map((c) => c.key));
  const unsavedIn = (title: string) => pending.filter((c) => c.section === title).length;
  const save = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/tower/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...s, note }) }).catch(() => null);
    const x = (await r?.json().catch(() => ({}))) as { error?: string; settings?: Settings; changes?: Change[] };
    setBusy(false);
    if (!r?.ok || !x.settings) { setErr(x?.error ?? "Could not save"); return; }
    setD({ ...d, settings: x.settings }); setS(x.settings); setNote(""); setReview(false); setLoaded(""); setOnlyUnsaved(false); setBump((b) => b + 1);
    onDone(`Settings saved (${x.changes?.length ?? 0} change${x.changes?.length === 1 ? "" : "s"})`);
  };
  const n = (v: string) => Number(v.replace(/\D/g, "") || 0);
  const zoneOf = (ph: string) => s.cities.flatMap((c) => c.zones).find((z) => z.pharmacies.includes(ph));
  const moveTo = (ph: string, cityIdx: number, zoneIdx: number, on: boolean) => {
    const cities = s.cities.map((c, ci) => ({ ...c, zones: c.zones.map((z, zi) => ({ ...z, pharmacies: (ci === cityIdx && zi === zoneIdx && on) ? [...z.pharmacies.filter((p) => p !== ph), ph] : z.pharmacies.filter((p) => p !== ph) })) }));
    set({ cities });
  };
  const loadVersion = async (v: Version) => {
    const r = await fetch(`/api/tower/settings?view=version&key=${encodeURIComponent(v.key)}`, { cache: "no-store" }).catch(() => null);
    const x = (await r?.json().catch(() => ({}))) as { settings?: Settings; error?: string };
    if (!r?.ok || !x.settings) { setErr(x.error ?? "Could not load that version"); return; }
    setS({ ...x.settings, ops: { ...x.settings.ops, rain: d.settings.ops.rain }, updatedAt: d.settings.updatedAt, updatedBy: d.settings.updatedBy }); // rain mode stays as the shift has it
    setLoaded(`the version saved by ${v.name} on ${when(v.at)}`); setNote(`Back to the version of ${when(v.at)}`);
    setMode("settings"); setOnlyUnsaved(true); setReview(true);
  };

  const flat = flatten(s, names);
  const valueOf = new Map(flat.map((x) => [x.key, x.value]));
  const fieldShown = (secTitle: string, f: FieldDef) => (!onlyDiff || defaultKeys.has(f.path)) && (!onlyUnsaved || unsavedKeys.has(f.path)) && textMatch(q, f.label, secTitle, valueOf.get(f.path));
  const secOn = (id: string) => !sec || sec === id;
  const Field = (f: FieldDef) => {
    const v = getPath(s, f.path), was = getPath(d.settings, f.path), def = getPath(d.defaults, f.path);
    const changed = v !== was, notDef = v !== def;
    const put = (x: unknown) => setS(setPath(s, f.path, x));
    return (
      <div key={f.path} className={`rounded-lg px-2 py-1.5 ${changed ? "bg-gold-50 ring-1 ring-gold" : ""}`}>
        {f.kind === "bool"
          ? <label className="flex items-center gap-2 text-sm"><input disabled={ro} type="checkbox" checked={!!v} onChange={(e) => put(e.target.checked)} /><span className="text-ink-2">{f.label}</span></label>
          : <label className="flex items-center gap-3 text-sm"><span className="flex-1 text-ink-2">{f.label}</span>
              <input disabled={ro} className={`${field} w-24 text-right`} inputMode={f.kind === "decimal" ? "decimal" : "numeric"} value={v ?? ""} aria-label={f.label}
                onChange={(e) => put(f.kind === "decimal" ? Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 : n(e.target.value))} /></label>}
        {(changed || notDef) && (
          <p className="t-micro mt-0.5 text-right text-muted">
            {changed && <>Saved value {show(was, f.kind)}{was === def ? " (the default)" : ""}{notDef && was !== def ? " · " : ""}</>}
            {notDef && (!changed || was !== def) && <>Default {show(def, f.kind)}{!ro && <> · <button type="button" className="font-semibold underline" onClick={() => put(def)}>use default</button></>}</>}
          </p>
        )}
      </div>
    );
  };
  const Unsaved = ({ title }: { title: string }) => (unsavedIn(title) ? <Chip tone="amber">{unsavedIn(title)} unsaved</Chip> : null);

  // Search across the special sections too.
  const plansShown = secOn("business") && !onlyDiff && s.business.plans.some((p) => textMatch(q, "plan", p.name, p.perks, ...PLAN_FIELDS.map((x) => x[1]), "Pharmacy business")) && (!onlyUnsaved || [...unsavedKeys].some((k) => k.startsWith("plan.")));
  const phMatch = (p: Ph) => textMatch(q, p.name, p.area, p.id);
  const citiesShown = secOn("cities") && !onlyDiff && (!onlyUnsaved || unsavedIn("Cities and zones") > 0) && (textMatch(q, "cities zones", ...s.cities.flatMap((c) => [c.name, ...c.zones.map((z) => z.name)])) || d.pharmacies.some(phMatch));
  const dashShown = secOn("dashboard") && !onlyDiff && (!onlyUnsaved || unsavedIn("Pharmacies on the dashboard") > 0) && (textMatch(q, "pharmacies on the dashboard") || d.pharmacies.some(phMatch));
  const staffMatch = (p: Staff) => textMatch(q, p.name, p.roleName, "who works where", valueOf.get(`scope.${p.id}`));
  const scopesShown = secOn("scopes") && !onlyDiff && d.staff.some((p) => staffMatch(p) && (!onlyUnsaved || unsavedKeys.has(`scope.${p.id}`)));
  const plainSections = SECTIONS.filter((x) => x.fields.length && secOn(x.id)).map((x) => ({ ...x, shown: x.fields.filter((f) => fieldShown(x.title, f)) })).filter((x) => x.shown.length);
  const noZone = d.pharmacies.filter((p) => !zoneOf(p.id));
  const nothing = !plainSections.length && !plansShown && !citiesShown && !dashShown && !scopesShown;
  const active = !!(q || sec) || onlyDiff || onlyUnsaved;

  return (
    <div className="space-y-4 pb-28">
      <div className="flex flex-wrap items-center gap-2">
        <Pills label="Show" value={mode} set={setMode} options={[["settings", "Settings"], ["history", "Change history", recent.d?.length]]} />
        {ro && <p className="t-caption rounded-lg bg-surface-2 px-3 py-1.5 text-ink-2">Only a city manager can change settings. You can see what is set and its history.</p>}
      </div>
      {d.demo && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-gold bg-gold-50 p-4">
          <div className="min-w-0 flex-1">
            <p className="t-title">Demo data</p>
            <p className="t-caption text-ink-2">Fills every tab with sample customers, orders, riders, cases, chats, offers, plans, leads and compliance records, with times moved to now, so each screen and action can be tried. Reload any time to reset the demo items; real data is never touched. Only on a test site or a local copy, never on the live site.</p>
            {d.demo.last && <p className="t-caption mt-1 text-ink-2">Last loaded {new Date(d.demo.last.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} by {d.demo.last.by}</p>}
          </div>
          <Button disabled={busy} onClick={async () => { setBusy(true); const r = await fetch("/api/tower/demo", { method: "POST" }).catch(() => null); const x = (await r?.json().catch(() => ({}))) as { error?: string; summary?: string }; setBusy(false); if (r?.ok) { onDone(`Demo data loaded: ${x.summary}`); void load(); } else setErr(x?.error ?? "Could not load demo data"); }}>{d.demo.last ? "Reload demo data" : "Load demo data"}</Button>
        </section>
      )}

      {mode === "history" ? <History onLoad={ro ? null : loadVersion} bump={bump} /> : <>
        <Tiles cols="lg:grid-cols-4" items={[
          ["Different from the starting values", offDefault.length],
          ["Unsaved changes", pending.length, pending.length > 0],
          ["Last saved", d.settings.updatedBy ? `${d.settings.updatedBy}, ${when(d.settings.updatedAt ?? 0)}` : "Never changed"],
          ["Changes in the last 30 days", recent.d ? recent.d.reduce((t, v) => t + v.changes.length, 0) : "–"],
          ["Pharmacies on the dashboard", `${s.dashboardStores.length} of ${d.pharmacies.length}`],
          ["Pharmacies in no zone", noZone.length, noZone.length > 0],
          ["Cities and zones", `${s.cities.length} cities · ${s.cities.reduce((t, c) => t + c.zones.length, 0)} zones`],
          ["Rain mode", s.ops.rain ? `On (+${s.ops.rainExtraMin} min)` : "Off", s.ops.rain],
        ]} />
        {loaded && <p className="t-caption rounded-lg bg-gold-50 px-3 py-2 text-ink">Loaded {loaded} into the form. Nothing has changed yet: review the differences below and save to go back to it, or press Undo changes.</p>}
        <FilterBar active={active} clear={() => { setQ(""); setSec(""); setOnlyDiff(false); setOnlyUnsaved(false); }}>
          <Search value={q} set={setQ} placeholder="Find a setting, pharmacy or person" width="w-72" />
          <Sel label="Section" all="All sections" value={sec} set={setSec} options={SECTIONS.map((x) => [x.id, x.title] as [string, string])} />
          <Toggle on={onlyDiff} set={setOnlyDiff}>Different from the starting values</Toggle>
          <Toggle on={onlyUnsaved} set={setOnlyUnsaved}>Unsaved changes only</Toggle>
        </FilterBar>
        {nothing && <p className="t-caption text-muted">No setting matches these filters.</p>}

        {plainSections.length > 0 && (
          <section className="grid gap-4 lg:grid-cols-2">
            {plainSections.map((x) => (
              <div key={x.id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="mb-1 flex items-center gap-2"><h3 className="t-title flex-1">{x.title}</h3><Unsaved title={x.title} /></div>
                {x.note && <p className="t-caption mb-2 text-muted">{x.note}</p>}
                <div className="space-y-0.5">{x.shown.map(Field)}</div>
              </div>
            ))}
          </section>
        )}

        {plansShown && (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-1 flex items-center gap-2"><h3 className="t-title flex-1">Pharmacy plans</h3></div>
            <p className="t-caption mb-3 text-muted">Plan prices are placeholders until MedMate sets real ones.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {s.business.plans.map((p, pi) => {
                const was = d.settings.business.plans[pi] ?? p;
                const def = d.defaults.business.plans.find((x) => x.id === p.id) ?? p;
                const ring = (k: keyof typeof p) => (p[k] !== was[k] ? "bg-gold-50 ring-1 ring-gold" : "");
                const put = (k: string, v: unknown) => set({ business: { ...s.business, plans: s.business.plans.map((x, i) => (i === pi ? { ...x, [k]: v } : x)) } });
                return (
                  <div key={p.id} className="space-y-1.5 rounded-xl border border-line p-3">
                    <div className={`rounded-lg ${ring("name")}`}><input disabled={ro} className={`${field} w-full font-semibold`} value={p.name} onChange={(e) => put("name", e.target.value)} aria-label="Plan name" /></div>
                    {PLAN_FIELDS.map(([k, label]) => (
                      <label key={k} className={`flex flex-col gap-1 rounded-lg px-1 py-0.5 text-sm ${ring(k)}`}><span className="text-ink-2">{label}</span>
                        <input disabled={ro} className={field} inputMode={k === "perks" ? undefined : "numeric"} value={p[k]} onChange={(e) => put(k, k === "perks" ? e.target.value : n(e.target.value))} />
                        {p[k] !== def[k] && <span className="t-micro text-right text-muted">Default {String(def[k])}{!ro && <> · <button type="button" className="font-semibold underline" onClick={() => put(k, def[k])}>use default</button></>}</span>}
                      </label>
                    ))}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {citiesShown && (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2"><h3 className="t-title flex-1">Cities and zones</h3><Unsaved title="Cities and zones" />{!ro && <Button small tone="secondary" onClick={() => set({ cities: [...s.cities, { id: "", name: "New city", zones: [] }] })}>Add city</Button>}</div>
            <p className="t-caption mb-3 text-muted">Each pharmacy belongs to one zone. Desk agents see only the zones they work; leads and managers see their whole city.</p>
            {noZone.length > 0 && <p className="t-caption mb-3 font-semibold text-red">In no zone, so nobody sees their orders: {noZone.map((p) => p.name).join(", ")}</p>}
            <div className="space-y-4">
              {s.cities.map((c, ci) => (
                <div key={ci} className="rounded-xl border border-line p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <input disabled={ro} className={`${field} w-48 font-semibold`} value={c.name} onChange={(e) => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, name: e.target.value } : x)) })} aria-label="City name" />
                    <Chip>{c.zones.length} zones · {c.zones.reduce((t, z) => t + z.pharmacies.length, 0)} pharmacies</Chip>
                    {!ro && <Button small tone="ghost" onClick={() => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, zones: [...x.zones, { id: "", name: "New zone", pharmacies: [] }] } : x)) })}>Add zone</Button>}
                    {!ro && s.cities.length > 1 && <Button small tone="ghost" onClick={() => set({ cities: s.cities.filter((_, i) => i !== ci) })}>Remove city</Button>}
                  </div>
                  {c.zones.length === 0 && <p className="t-caption text-muted">No zones yet. Add a zone and tick its pharmacies to start this city.</p>}
                  <div className="grid gap-2 md:grid-cols-2">
                    {c.zones.map((z, zi) => (
                      <div key={zi} className={`rounded-lg p-2.5 ${unsavedKeys.has(`zone.${z.id || `${c.id}-${z.name}`}`) ? "bg-gold-50 ring-1 ring-gold" : "bg-surface-2"}`}>
                        <div className="mb-1.5 flex items-center gap-2"><input disabled={ro} className={`${field} flex-1`} value={z.name} onChange={(e) => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, zones: x.zones.map((y, j) => (j === zi ? { ...y, name: e.target.value } : y)) } : x)) })} aria-label="Zone name" />
                          <span className="t-caption text-muted">{z.pharmacies.length}</span>
                          {!ro && <Button small tone="ghost" onClick={() => set({ cities: s.cities.map((x, i) => (i === ci ? { ...x, zones: x.zones.filter((_, j) => j !== zi) } : x)) })}>Remove</Button>}</div>
                        {d.pharmacies.filter((p) => !q || phMatch(p) || z.pharmacies.includes(p.id)).map((p) => {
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
        )}

        {dashShown && (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-1 flex flex-wrap items-center gap-2"><h3 className="t-title flex-1">Pharmacies on the dashboard · {s.dashboardStores.length} of {d.pharmacies.length}</h3><Unsaved title="Pharmacies on the dashboard" />
              {!ro && <><Button small tone="ghost" onClick={() => set({ dashboardStores: d.pharmacies.map((p) => p.id) })}>Tick all</Button><Button small tone="ghost" onClick={() => set({ dashboardStores: [] })}>Untick all</Button></>}</div>
            <p className="t-caption mb-2 text-muted">Ticked pharmacies get orders on the pharmacy dashboard, with offer timers: if they don&apos;t answer in time, the customer is asked to choose another pharmacy. Leave a pharmacy unticked until its staff are trained; MedMate staff keep confirming its orders by phone.</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {d.pharmacies.filter((p) => !q || phMatch(p) || textMatch(q, "pharmacies on the dashboard")).map((p) => {
                const on = s.dashboardStores.includes(p.id), was = d.settings.dashboardStores.includes(p.id);
                return <label key={p.id} className={`flex items-center gap-2 rounded px-1 text-sm ${on !== was ? "bg-gold-50 ring-1 ring-gold" : ""}`}><input disabled={ro} type="checkbox" checked={on} onChange={(e) => set({ dashboardStores: e.target.checked ? [...s.dashboardStores, p.id] : s.dashboardStores.filter((x) => x !== p.id) })} /> {p.name} <span className="t-caption text-muted">{p.area}{zoneOf(p.id) ? ` · ${zoneOf(p.id)!.name}` : " · no zone"}</span></label>;
              })}
            </div>
          </section>
        )}

        {scopesShown && (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-2 flex items-center gap-2"><h3 className="t-title flex-1">Who works where</h3><Unsaved title="Who works where" /></div>
            <table className="w-full text-sm">
              <thead className="text-left text-ink-2"><tr><th className="t-caption py-1.5 font-bold">Person</th><th className="t-caption font-bold">City</th><th className="t-caption font-bold">Zones (desk agents and support)</th></tr></thead>
              <tbody>
                {d.staff.filter((p) => staffMatch(p) && (!onlyUnsaved || unsavedKeys.has(`scope.${p.id}`))).map((p) => {
                  const sc = s.scopes[p.id] ?? {};
                  const city = s.cities.find((c) => c.id === sc.city);
                  const setSc = (v: { city?: string; zones?: string[] }) => set({ scopes: { ...s.scopes, [p.id]: v } });
                  return (
                    <tr key={p.id} className={`border-t border-line align-top ${unsavedKeys.has(`scope.${p.id}`) ? "bg-gold-50" : ""}`}>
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
        )}
      </>}

      {!ro && mode === "settings" && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-surface px-5 py-3 shadow-sh3">
          {review && pending.length > 0 && (
            <div className="mb-2 max-h-56 overflow-y-auto rounded-lg border border-line p-2">
              <ul className="space-y-0.5 text-sm">{pending.map((c) => <li key={c.key}><span className="text-ink-2">{c.label}:</span> <s className="text-muted">{c.from}</s> → <b>{c.to}</b></li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {err ? <div className="flex-1"><Err e={err} /></div> : pending.length ? (
              <><button type="button" className="t-caption font-semibold underline" onClick={() => setReview(!review)}>{pending.length} unsaved change{pending.length === 1 ? "" : "s"} · {review ? "hide" : "review"}</button>
                <input className={`${field} h-9 min-w-40 flex-1`} placeholder="Why (optional, kept in the change history)" value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} aria-label="Reason for the change" /></>
            ) : <p className="t-caption flex-1 text-muted">No unsaved changes. Changes apply to everyone as soon as you save, and are kept in the change history and activity log.</p>}
            <Button tone="secondary" disabled={!pending.length} onClick={() => { setS(d.settings); setErr(""); setLoaded(""); setNote(""); setReview(false); setOnlyUnsaved(false); }}>Undo changes</Button>
            <Button disabled={busy || !pending.length} onClick={save}>Save settings</Button>
          </div>
        </div>
      )}
    </div>
  );
}

type Row = Change & { vkey: string; at: number; name: string; role: string; note?: string };
function History({ onLoad, bump }: { onLoad: ((v: Version) => void) | null; bump: number }) {
  const now = Date.now();
  const [period, setPeriod] = useUrlState("h_period", "90");
  const [custom, setCustom] = useUrlState("h_dates", { from: iso(now - 89 * 864e5), to: iso(now) });
  const [from, to] = period === "custom" ? [custom.from, custom.to] : [iso(now - (Number(period) - 1) * 864e5), iso(now)];
  const { d, err } = useHistory(from, to, bump);
  const [q, setQ] = useUrlState("h_q", "");
  const [who, setWho] = useUrlState("h_who", "");
  const [area, setArea] = useUrlState("h_area", "");
  const [as, setAs] = useUrlState("h_as", "saves");
  const items = d ?? [];
  const rows: Row[] = items.flatMap((v) => v.changes.map((c) => ({ ...c, vkey: v.key, at: v.at, name: v.name, role: v.role, note: v.note })));
  const rowOk = (r: Row) => (!who || r.name === who) && (!area || r.section === area) && textMatch(q, r.label, r.from, r.to, r.name, r.note, r.section);
  const shownRows = rows.filter(rowOk);
  const saves = items.map((v) => ({ ...v, changes: v.changes.filter((c) => rowOk({ ...c, vkey: v.key, at: v.at, name: v.name, role: v.role, note: v.note })) })).filter((v) => v.changes.length);
  const topArea = countBy(rows, (r) => r.section).sort((a, b) => b[2] - a[2])[0];
  const topSetting = countBy(rows, (r) => r.label).sort((a, b) => b[2] - a[2])[0];
  const cols: Col<Row>[] = [
    { key: "at", label: "When", sort: (r) => r.at, csv: (r) => new Date(r.at).toISOString(), render: (r) => <span className="t-caption whitespace-nowrap">{when(r.at)}</span> },
    { key: "who", label: "Who", sort: (r) => r.name, render: (r) => <><p className="font-semibold">{r.name}</p><p className="t-micro text-muted">{r.role}</p></> },
    { key: "section", label: "Section", sort: (r) => r.section, render: (r) => <span className="t-caption text-ink-2">{r.section}</span> },
    { key: "label", label: "Setting", sort: (r) => r.label, render: (r) => r.label },
    { key: "from", label: "Was", sort: (r) => r.from, render: (r) => <span className="text-muted">{r.from}</span> },
    { key: "to", label: "Now", sort: (r) => r.to, render: (r) => <b>{r.to}</b> },
    { key: "note", label: "Why", sort: (r) => r.note ?? "", render: (r) => <span className="t-caption text-ink-2">{r.note ?? ""}</span> },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pills label="Period" value={period} set={setPeriod} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "A year"], ["custom", "Choose dates"]]} />
        {period === "custom" && <span className="flex items-center gap-1.5 text-sm"><input type="date" className={`${field} h-8`} value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />to<input type="date" className={`${field} h-8`} value={custom.to} min={custom.from} max={iso(now)} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></span>}
      </div>
      <Err e={err} />
      {!d ? <p className="t-caption text-muted">Loading…</p> : <>
        <Tiles cols="lg:grid-cols-6" items={[
          ["Saves", items.length], ["Settings changed", rows.length], ["People", new Set(items.map((v) => v.by)).size],
          ["Most changed section", topArea ? `${topArea[1]} (${topArea[2]})` : "–"], ["Most changed setting", topSetting ? `${topSetting[1]} (${topSetting[2]})` : "–"],
          ["Last change", items[0] ? `${items[0].name}, ${when(items[0].at)}` : "–"],
        ]} />
        <FilterBar active={!!(q || who || area)} clear={() => { setQ(""); setWho(""); setArea(""); }}>
          <Search value={q} set={setQ} placeholder="Setting, value, person or reason" width="w-64" />
          <Sel label="Person" all="Anyone" value={who} set={setWho} options={countBy(rows, (r) => r.name)} />
          <Sel label="Section" all="Any section" value={area} set={setArea} options={countBy(rows, (r) => r.section)} />
        </FilterBar>
        <Pills label="Show as" value={as} set={setAs} options={[["saves", "Each save", saves.length], ["changes", "Each setting changed", shownRows.length]]} />
        {as === "changes" ? <DataTable rows={shownRows} cols={cols} rowKey={(r) => `${r.vkey}-${r.key}`} initialSort={["at", "desc"]} csvName="settings-changes" empty={rows.length ? "No change matches these filters." : "No settings were changed in these dates."} /> : (
          <div className="space-y-2">
            {saves.length === 0 && <p className="t-caption text-muted">{items.length ? "No change matches these filters." : "No settings were changed in these dates."}</p>}
            {saves.map((v) => (
              <article key={v.key} className="rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="t-caption flex-1"><b className="text-ink">{when(v.at)}</b> · {v.name} <span className="text-muted">({v.role})</span> · {v.changes.length} change{v.changes.length === 1 ? "" : "s"}</p>
                  {onLoad && <Button small tone="ghost" onClick={() => onLoad(v)}>Load this version into the form</Button>}
                </div>
                {v.note && <p className="t-caption mt-1 text-ink-2">Why: {v.note}</p>}
                <ul className="mt-1.5 space-y-0.5 text-sm">{v.changes.map((c) => <li key={c.key}><span className="text-ink-2">{c.label}:</span> <s className="text-muted">{c.from}</s> → <b>{c.to}</b></li>)}</ul>
              </article>
            ))}
          </div>
        )}
        <p className="t-caption text-muted">Every save keeps the whole set of settings, so an old version can be loaded back into the form; it only takes effect when a city manager saves it. Changes made before this history began appear in the Activity log as “Changed settings”.</p>
      </>}
    </div>
  );
}
