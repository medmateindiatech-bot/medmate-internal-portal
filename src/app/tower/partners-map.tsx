"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Button, Chip, field, type Snap } from "./kit";
import { bizAct, useBiz } from "./business";
import { KIND_STYLE, SOFTWARE_LABEL, type MapPartner, type Software } from "./map-kinds";
import { Box, Err, Table } from "./ops";

const LiveMap = dynamic(() => import("./live-map"), { ssr: false, loading: () => <p className="t-caption text-muted">Loading map…</p> });

/**
 * Map tab: live orders and riders, plus every partner onboarded with MedMate (pharmacies, hospitals, clinics) with
 * filters, sorting, a list, counts by area and by MedMate software (Pharmacy CRM, doctor e-prescription, or both), and
 * adding or changing hospitals, nursing homes and doctor clinics (shift lead or city manager).
 */
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Kind = MapPartner["kind"];
const KINDS: Kind[] = ["pharmacy", "hospital", "nursing_home", "clinic"];
const SOFTWARES: Software[] = ["crm", "erx", "both", "none"];
// "Uses the Pharmacy CRM" includes partners on both; same for e-prescription.
const SW_FILTER = [["", "Any software"], ["crm", "Uses Pharmacy CRM"], ["erx", "Uses doctor e-prescription"], ["both", "Uses both"], ["crm_only", "Pharmacy CRM only"], ["erx_only", "e-prescription only"], ["none", "Not using yet"]] as const;
const swMatch = (f: string, s: Software) => !f || (f === "crm" ? s === "crm" || s === "both" : f === "erx" ? s === "erx" || s === "both" : f === "crm_only" ? s === "crm" : f === "erx_only" ? s === "erx" : s === f);
const SORTS = [["name", "Name A–Z"], ["area", "Area"], ["kind", "Type"], ["software", "Software"], ["newest", "Newest with us"], ["oldest", "Longest with us"]] as const;
const EMPTY = { id: "", kind: "clinic", software: "erx", name: "", area: "", address: "", lat: "", lng: "", phone: "", contact: "", specialities: "", beds: "", hours: "", since: "", note: "" };
type Draft = typeof EMPTY;

export function MapTab({ snap, open }: { snap: Snap; open: (id: string) => void }) {
  const { d, err, reload } = useBiz("view=map");
  const [show, setShow] = useState<Record<Kind | "live", boolean>>({ live: true, pharmacy: true, hospital: true, nursing_home: true, clinic: true });
  const [area, setArea] = useState("");
  const [status, setStatus] = useState<"" | "active" | "off">("");
  const [q, setQ] = useState("");
  const [sw, setSw] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("name");
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const [form, setForm] = useState<Draft | null>(null);
  const [picking, setPicking] = useState(false);
  const [msg, setMsg] = useState("");
  const [sure, setSure] = useState("");

  const all: MapPartner[] = useMemo(() => d?.partners ?? [], [d]);
  const loc = (p: MapPartner) => p.locality || p.area;
  const off = (p: MapPartner) => p.status === "paused" || (p.kind === "pharmacy" && !!snap.closed[p.id]);
  const stateOf = (p: MapPartner) => (p.status === "paused" ? "Paused" : p.kind === "pharmacy" && snap.closed[p.id] ? "Closed today" : "Active");
  const areas = useMemo(() => [...new Set(all.map(loc))].sort((a, b) => a.localeCompare(b)), [all]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const rows = all.filter((p) => show[p.kind] && (!area || loc(p) === area) && (!status || (status === "off") === off(p)) && swMatch(sw, p.software) && (!t || `${p.name} ${p.area} ${p.detail}`.toLowerCase().includes(t)));
    const by = { name: (a: MapPartner, b: MapPartner) => a.name.localeCompare(b.name), area: (a: MapPartner, b: MapPartner) => loc(a).localeCompare(loc(b)) || a.area.localeCompare(b.area) || a.name.localeCompare(b.name), kind: (a: MapPartner, b: MapPartner) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name), software: (a: MapPartner, b: MapPartner) => SOFTWARES.indexOf(a.software) - SOFTWARES.indexOf(b.software) || a.name.localeCompare(b.name), newest: (a: MapPartner, b: MapPartner) => (b.since ?? "").localeCompare(a.since ?? ""), oldest: (a: MapPartner, b: MapPartner) => (a.since ?? "9999").localeCompare(b.since ?? "9999") };
    return rows.sort(by[sort]);
  }, [all, show, area, status, sw, q, sort, snap.closed]); // eslint-disable-line react-hooks/exhaustive-deps
  const byArea = useMemo(() => {
    const m = new Map<string, Record<Kind, number>>();
    for (const p of all) { const r = m.get(loc(p)) ?? { pharmacy: 0, hospital: 0, nursing_home: 0, clinic: 0 }; r[p.kind]++; m.set(loc(p), r); }
    return [...m.entries()].map(([a, r]) => ({ area: a, ...r, total: r.pharmacy + r.hospital + r.nursing_home + r.clinic })).sort((a, b) => b.total - a.total || a.area.localeCompare(b.area));
  }, [all]);
  const count = (k: Kind) => all.filter((p) => p.kind === k).length;
  // Software use by category: how many of each are on the Pharmacy CRM, e-prescription, both, or neither.
  const bySoftware = KINDS.map((k) => ({ k, ...(Object.fromEntries(SOFTWARES.map((x) => [x, all.filter((p) => p.kind === k && p.software === x).length])) as Record<Software, number>) }));

  const edit = (p?: MapPartner) => {
    setMsg("");
    if (!p) { setForm({ ...EMPTY }); setPicking(true); return; }
    const x = (d?.places as Any[]).find((y) => y.id === p.id);
    if (!x) return;
    setForm({ ...EMPTY, ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)])) } as Draft);
    setPicking(false);
  };
  const save = async () => {
    if (!form) return;
    const r = await bizAct({ action: "place_save", ...form, lat: Number(form.lat), lng: Number(form.lng), beds: form.beds === "" ? null : Number(form.beds) });
    if (r.error) { setMsg(r.error); return; }
    setMsg(form.id ? "Saved" : `${form.name} is on the map`); setForm(null); setPicking(false); reload();
  };
  const setPlace = async (id: string, st: string) => { setSure(""); const r = await bizAct({ action: "place_status", id, status: st }); setMsg(r.error ?? ""); reload(); };
  const pick = form && form.lat !== "" && form.lng !== "" && Number.isFinite(Number(form.lat)) && Number.isFinite(Number(form.lng)) ? { lat: Number(form.lat), lng: Number(form.lng) } : null;
  const toggle = (k: Kind | "live") => setShow({ ...show, [k]: !show[k] });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="t-caption text-ink-2">Show:</span>
        {([["live", `Live orders and riders`], ...KINDS.map((k) => [k, `${KIND_STYLE[k].plural} · ${count(k)}`])] as [Kind | "live", string][]).map(([k, t]) => (
          <button key={k} type="button" aria-pressed={show[k]} onClick={() => toggle(k)} className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${show[k] ? "bg-forest text-white ring-forest" : "bg-surface text-ink-2 ring-line"}`}>
            {k !== "live" && <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle ring-1 ring-line" style={{ background: KIND_STYLE[k].bg }} />}{t}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={`${field} h-8`} value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area"><option value="">All areas</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>
        <select className={`${field} h-8`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="off">Paused or closed today</option></select>
        <select className={`${field} h-8`} value={sw} onChange={(e) => setSw(e.target.value)} aria-label="MedMate software">{SW_FILTER.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">{SORTS.map(([k, t]) => <option key={k} value={k}>Sort: {t}</option>)}</select>
        <input className={`${field} h-8 w-52`} placeholder="Search name, area, speciality" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search partners" />
        {(area || status || sw || q) && <Button small tone="secondary" onClick={() => { setArea(""); setStatus(""); setSw(""); setQ(""); }}>Clear filters</Button>}
        {d?.canEdit && !form && <Button small onClick={() => edit()}>Add hospital, nursing home or clinic</Button>}
        <Err e={err} />
      </div>

      {form && (
        <Box title={form.id ? `Change ${form.name}` : "Add a hospital, nursing home or doctor clinic"} note={picking ? "Click the map where it is. You can also type the latitude and longitude." : undefined}
          right={<Button small tone="secondary" onClick={() => { setForm(null); setPicking(false); setMsg(""); }}>Cancel</Button>}>
          <div className="grid gap-2 sm:grid-cols-4">
            <F label="Type"><select className={field} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="hospital">Hospital</option><option value="nursing_home">Nursing home</option><option value="clinic">Doctor clinic</option></select></F>
            <F label="MedMate software they use"><select className={field} value={form.software} onChange={(e) => setForm({ ...form, software: e.target.value })}>{SOFTWARES.map((x) => <option key={x} value={x}>{SOFTWARE_LABEL[x]}</option>)}</select></F>
            <F label="Name"><input className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></F>
            <F label="Area"><input className={field} list="map-areas" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /><datalist id="map-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist></F>
            <F label="Address" wide><input className={field} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></F>
            <F label="Specialities"><input className={field} value={form.specialities} onChange={(e) => setForm({ ...form, specialities: e.target.value })} placeholder="e.g. Paediatrics" /></F>
            <F label="Hours"><input className={field} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} placeholder="e.g. 24×7" /></F>
            {form.kind !== "clinic" && <F label="Beds"><input className={field} inputMode="numeric" value={form.beds} onChange={(e) => setForm({ ...form, beds: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></F>}
            <F label="Contact person"><input className={field} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></F>
            <F label="Phone"><input className={field} inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></F>
            <F label="With MedMate since"><input type="date" className={field} value={form.since} onChange={(e) => setForm({ ...form, since: e.target.value })} /></F>
            <F label="Latitude"><input className={field} inputMode="decimal" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} /></F>
            <F label="Longitude"><input className={field} inputMode="decimal" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} /></F>
            <F label="Note" wide><input className={field} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></F>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={save}>{form.id ? "Save changes" : "Add to map"}</Button>
            <Button tone="secondary" onClick={() => setPicking(!picking)}>{picking ? "Stop placing on the map" : "Place it on the map"}</Button>
            <Err e={msg} />
          </div>
        </Box>
      )}
      {!form && msg && <p className="t-caption font-semibold text-green-700" role="status">{msg}</p>}

      <LiveMap snap={snap} open={open} partners={list} showLive={show.live} focus={focus}
        onPick={form && picking ? (lat, lng) => setForm((f) => (f ? { ...f, lat: lat.toFixed(6), lng: lng.toFixed(6) } : f)) : null} pick={pick} />

      <Box title={`Partners · ${list.length}${list.length !== all.length ? ` of ${all.length}` : ""}`} note="Click a name to find it on the map. Pharmacies are changed in Pharmacy business and Operations → Pharmacy partners.">
        {list.length === 0 ? <p className="t-caption text-muted">Nothing matches these filters.</p> : <Table head={["Type", "Name", "Area", "MedMate software", "Details", "With us since", "Status", ""]} rows={list.map((p) => [
          <span key="k" className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm ring-1 ring-line" style={{ background: KIND_STYLE[p.kind].bg }} />{KIND_STYLE[p.kind].label}</span>,
          <button key="n" type="button" className="text-left font-semibold text-green-700 underline" onClick={() => setFocus({ id: p.id, n: Date.now() })}>{p.name}</button>,
          p.area, <Chip key="sw" tone={p.software === "both" ? "forest" : p.software === "none" ? "plain" : "green"}>{SOFTWARE_LABEL[p.software]}</Chip>, <span key="d" className="t-caption">{p.detail || "–"}{p.sample && <span className="ml-1"><Chip>Sample</Chip></span>}</span>, p.since ?? "–",
          <Chip key="s" tone={off(p) ? "amber" : "green"}>{stateOf(p)}</Chip>,
          p.kind !== "pharmacy" && d?.canEdit ? <span key="a" className="flex flex-wrap gap-1">
            <Button small tone="secondary" onClick={() => edit(p)}>Change</Button>
            <Button small tone="secondary" onClick={() => setPlace(p.id, p.status === "paused" ? "active" : "paused")}>{p.status === "paused" ? "Make active" : "Pause"}</Button>
            {(p.sample || d?.isManager) && (sure === p.id ? <Button small tone="danger" onClick={() => setPlace(p.id, "remove")}>Yes, remove</Button> : <Button small tone="secondary" onClick={() => setSure(p.id)}>Remove</Button>)}
          </span> : ""])} />}
      </Box>

      <Box title="MedMate software in use" note="Each partner counted by the MedMate software it uses. Pharmacies on the pharmacy dashboard count as Pharmacy CRM. Click a number to show those partners.">
        <Table head={["Category", ...SOFTWARES.map((x) => SOFTWARE_LABEL[x]), "Total"]} rows={bySoftware.map((r) => [
          <b key="k">{KIND_STYLE[r.k].plural}</b>,
          ...SOFTWARES.map((x) => r[x] ? <button key={x} type="button" className="font-semibold text-green-700 underline" onClick={() => { setShow({ live: show.live, pharmacy: r.k === "pharmacy", hospital: r.k === "hospital", nursing_home: r.k === "nursing_home", clinic: r.k === "clinic" }); setSw(x === "crm" ? "crm_only" : x === "erx" ? "erx_only" : x); }}>{r[x]}</button> : "–"),
          <b key="t">{SOFTWARES.reduce((n, x) => n + r[x], 0)}</b>])} />
      </Box>

      <Box title="Partners by area" note="How many pharmacies, hospitals, nursing homes and doctor clinics are with MedMate in each area. Click an area to show only it.">
        <Table head={["Area", "Pharmacies", "Hospitals", "Nursing homes", "Doctor clinics", "Total"]} rows={byArea.map((r) => [
          <button key="a" type="button" className={`text-left font-semibold underline ${area === r.area ? "text-forest" : "text-green-700"}`} onClick={() => setArea(area === r.area ? "" : r.area)}>{r.area}</button>,
          r.pharmacy || "–", r.hospital || "–", r.nursing_home || "–", r.clinic || "–", <b key="t">{r.total}</b>])} />
      </Box>
    </div>
  );
}

const F = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => <label className={`flex flex-col gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}><span className="text-ink-2">{label}</span>{children}</label>;
