"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { km } from "@/server/ops-math";
import { Button, Chip, field, inr, SPEED, type Snap, type TowerOrder } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Tiles, Toggle, textMatch, useUrlState, type Col } from "./grid";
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
const EMPTY = { id: "", kind: "clinic", software: "erx", name: "", area: "", address: "", lat: "", lng: "", phone: "", contact: "", specialities: "", beds: "", hours: "", since: "", note: "" };
type Draft = typeof EMPTY;

export function MapTab({ snap, open }: { snap: Snap; open: (id: string) => void }) {
  const { d, err, reload } = useBiz("view=map");
  const [show, setShow] = useUrlState<Record<Kind | "live", boolean>>("layers", { live: true, pharmacy: true, hospital: true, nursing_home: true, clinic: true });
  const [area, setArea] = useUrlState("area", "");
  const [status, setStatus] = useUrlState<"" | "active" | "off">("status", "");
  const [q, setQ] = useUrlState("q", "");
  const [sw, setSw] = useUrlState("sw", "");
  // Live orders on the map.
  const [stage, setStage] = useUrlState("stage", "all");
  const [oq, setOq] = useUrlState("oq", "");
  const [oph, setOph] = useUrlState("oph", "");
  const [ozone, setOzone] = useUrlState("ozone", "");
  const [urgent, setUrgent] = useUrlState("urgent", false);
  const [late, setLate] = useUrlState("late", false);
  const [express, setExpress] = useUrlState("express", false);
  const [cold, setCold] = useUrlState("cold", false);
  const [cod, setCod] = useUrlState("cod", false);
  const [noRider, setNoRider] = useUrlState("noRider", false);
  const [routes, setRoutes] = useUrlState("routes", true);
  const [riders, setRiders] = useUrlState("riders", true);
  const [fitKey, setFitKey] = useState(0);
  const [filters, setFilters] = useState(false);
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
    return all.filter((p) => show[p.kind] && (!area || loc(p) === area) && (!status || (status === "off") === off(p)) && swMatch(sw, p.software) && (!t || `${p.name} ${p.area} ${p.detail} ${p.address ?? ""} ${p.locality ?? ""} ${p.phone ?? ""}`.toLowerCase().includes(t)));
  }, [all, show, area, status, sw, q, snap.closed]); // eslint-disable-line react-hooks/exhaustive-deps
  const byArea = useMemo(() => {
    const m = new Map<string, Record<Kind, number>>();
    for (const p of all) { const r = m.get(loc(p)) ?? { pharmacy: 0, hospital: 0, nursing_home: 0, clinic: 0 }; r[p.kind]++; m.set(loc(p), r); }
    return [...m.entries()].map(([a, r]) => ({ area: a, ...r, total: r.pharmacy + r.hospital + r.nursing_home + r.clinic })).sort((a, b) => b.total - a.total || a.area.localeCompare(b.area));
  }, [all]);
  const count = (k: Kind) => all.filter((p) => p.kind === k).length;
  // Software use by category: how many of each are on the Pharmacy CRM, e-prescription, both, or neither.
  const bySoftware = KINDS.map((k) => ({ k, ...(Object.fromEntries(SOFTWARES.map((x) => [x, all.filter((p) => p.kind === k && p.software === x).length])) as Record<Software, number>) }));

  // ---- live orders
  type L = TowerOrder & { urgentTitle: string | null; problem: string | null; problemRed: boolean; isLate: boolean; minsLeft: number | null; noRider: boolean; dist: number | null; zone: string; area: string; onMap: boolean; locAge: number | null };
  const zoneOfPh = (id: string) => snap.zones.find((z) => z.pharmacies.includes(id))?.name ?? "No zone";
  const liveAll: L[] = useMemo(() => snap.orders.filter((o) => o.status !== "cancelled" && o.stage < 3).map((o) => {
    const red = snap.problems.find((p) => p.orderId === o.id && p.level === "red");
    const any = red ?? snap.problems.find((p) => p.orderId === o.id && p.level === "amber");
    const ph = snap.pharmacies.find((x) => x.id === o.phId);
    const a = o.address;
    const onMap = !!a && typeof a.lat === "number" && typeof a.lng === "number";
    return { ...o, urgentTitle: red?.title ?? null, problem: any?.title ?? null, problemRed: !!red, isLate: !!o.deadline && snap.now > o.deadline, minsLeft: o.deadline ? Math.round((o.deadline - snap.now) / 60000) : null,
      noRider: o.stage === 1 && !o.rider && !o.parcels.some((p) => p.rider), dist: ph && onMap ? Math.round(km(ph, { lat: a!.lat as number, lng: a!.lng as number }) * 10) / 10 : null,
      zone: zoneOfPh(o.phId), area: a ? [a.line, a.pin].filter(Boolean).join(" ") : "", onMap, locAge: o.riderLoc ? Math.round((snap.now - o.riderLoc.at) / 60000) : null };
  }), [snap]);
  const liveBase = liveAll.filter((o) => (!oph || o.phId === oph) && (!ozone || o.zone === ozone) && (!urgent || !!o.urgentTitle) && (!late || o.isLate) && (!express || o.speed === "express") && (!cold || o.coldChain) && (!cod || o.pay === "cod") && (!noRider || o.noRider)
    && textMatch(oq, o.id, o.name, o.phName, o.rider?.name, o.address?.line, o.address?.pin, o.area, o.urgentTitle));
  const liveShown = liveBase.filter((o) => stage === "all" || String(o.stage) === stage);
  const liveActive = stage !== "all" || !!(oq || oph || ozone) || urgent || late || express || cold || cod || noRider;
  const clearLive = () => { setStage("all"); setOq(""); setOph(""); setOzone(""); setUrgent(false); setLate(false); setExpress(false); setCold(false); setCod(false); setNoRider(false); };
  const ridersLive = liveAll.filter((o) => o.locAge !== null);
  const idle = snap.riders.filter((r) => r.onDuty && !r.onTrip);
  const mins = (m: number) => (Math.abs(m) < 60 ? `${Math.abs(m)} min` : `${Math.floor(Math.abs(m) / 60)} h ${Math.abs(m) % 60} min`);
  const lcols: Col<L>[] = [
    { key: "id", label: "Order", sort: (o) => o.id, render: (o) => <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(o.id)}>#{o.id}</button> },
    { key: "stage", label: "Stage", sort: (o) => o.stage, csv: (o) => ["Placed", "Packing", "Out for delivery"][o.stage], render: (o) => <Chip tone={o.stage === 2 ? "forest" : o.stage === 1 ? "green" : "amber"}>{["Placed", "Packing", "Out for delivery"][o.stage]}</Chip> },
    { key: "urgent", label: "Problem", sort: (o) => (o.problem ? `${o.problemRed ? 0 : 1}${o.problem}` : null), csv: (o) => o.problem, render: (o) => (o.problem ? <span className={`t-caption font-semibold ${o.problemRed ? "text-red" : "text-gold-ink"}`}>{o.problem}</span> : "") },
    { key: "left", label: "Promise", sort: (o) => o.minsLeft, csv: (o) => o.minsLeft, render: (o) => (o.minsLeft === null ? <span className="t-caption text-muted">Scheduled</span> : <span className={`t-caption font-semibold ${o.minsLeft < 0 ? "text-red" : o.minsLeft <= 10 ? "text-gold-ink" : ""}`}>{o.minsLeft < 0 ? `${mins(o.minsLeft)} late` : `${mins(o.minsLeft)} left`}</span>) },
    { key: "speed", label: "Speed", sort: (o) => SPEED[o.speed] ?? o.speed, render: (o) => SPEED[o.speed] ?? o.speed },
    { key: "ph", label: "Pharmacy", sort: (o) => o.phName, render: (o) => <><p>{o.phName}</p><p className="t-micro text-muted">{o.zone}</p></> },
    { key: "drop", label: "Drop", sort: (o) => o.area || o.address?.pin || "", render: (o) => <span className="t-caption">{o.address ? `${o.address.line?.slice(0, 40) ?? ""}${o.address.pin ? ` · ${o.address.pin}` : ""}` : "–"}</span> },
    { key: "km", label: "Km", sort: (o) => o.dist, render: (o) => (o.dist === null ? "–" : o.dist) },
    { key: "rider", label: "Rider", sort: (o) => o.rider?.name ?? "", render: (o) => (o.rider ? o.rider.name : o.noRider ? <span className="t-caption font-semibold text-gold-ink">No rider yet</span> : "–") },
    { key: "loc", label: "Rider location", sort: (o) => o.locAge, render: (o) => (o.locAge === null ? (o.stage === 2 ? <span className="t-caption text-red">None</span> : "") : <span className={`t-caption ${o.locAge > 5 ? "text-red" : ""}`}>{o.locAge < 1 ? "Now" : `${mins(o.locAge)} ago`}</span>) },
    { key: "pay", label: "Pay", sort: (o) => o.pay, render: (o) => <span className="t-caption">{o.pay === "cod" ? `Cash ${inr(o.total)}` : inr(o.total)}{o.coldChain ? " · Cold" : ""}</span> },
    { key: "map", label: "", render: (o) => (o.onMap ? <Button small tone="ghost" onClick={() => { setShow((s) => ({ ...s, live: true })); setFocus({ id: `order:${o.id}`, n: Date.now() }); }}>Find on map</Button> : <span className="t-caption text-red">No map location</span>) },
  ];
  const pcols: Col<MapPartner>[] = [
    { key: "kind", label: "Type", sort: (p) => KINDS.indexOf(p.kind), csv: (p) => KIND_STYLE[p.kind].label, render: (p) => <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm ring-1 ring-line" style={{ background: KIND_STYLE[p.kind].bg }} />{KIND_STYLE[p.kind].label}</span> },
    { key: "name", label: "Name", sort: (p) => p.name, render: (p) => <button type="button" className="text-left font-semibold text-green-700 underline" onClick={() => setFocus({ id: p.id, n: Date.now() })}>{p.name}</button> },
    { key: "area", label: "Area", sort: (p) => `${loc(p)} ${p.area}`, csv: (p) => p.area, render: (p) => <><p>{p.area}</p>{loc(p) !== p.area && <p className="t-micro text-muted">{loc(p)}</p>}</> },
    { key: "sw", label: "MedMate software", sort: (p) => SOFTWARES.indexOf(p.software), csv: (p) => SOFTWARE_LABEL[p.software], render: (p) => <Chip tone={p.software === "both" ? "forest" : p.software === "none" ? "plain" : "green"}>{SOFTWARE_LABEL[p.software]}</Chip> },
    { key: "detail", label: "Details", sort: (p) => p.detail, render: (p) => <span className="t-caption">{p.detail || "–"}{p.sample && <span className="ml-1"><Chip>Sample</Chip></span>}</span> },
    { key: "address", label: "Address", sort: (p) => p.address ?? "", render: (p) => <span className="t-caption text-ink-2">{p.address ?? ""}</span> },
    { key: "since", label: "With us since", sort: (p) => p.since ?? null, render: (p) => p.since ?? "–" },
    { key: "live", label: "Live orders", sort: (p) => (p.kind === "pharmacy" ? liveAll.filter((o) => o.phId === p.id).length : null), render: (p) => (p.kind === "pharmacy" ? liveAll.filter((o) => o.phId === p.id).length || "–" : "") },
    { key: "status", label: "Status", sort: (p) => stateOf(p), render: (p) => <Chip tone={off(p) ? "amber" : "green"}>{stateOf(p)}</Chip> },
    { key: "act", label: "", render: (p) => (p.kind !== "pharmacy" && d?.canEdit ? <span className="flex flex-wrap gap-1">
      <Button small tone="secondary" onClick={() => edit(p)}>Change</Button>
      <Button small tone="secondary" onClick={() => setPlace(p.id, p.status === "paused" ? "active" : "paused")}>{p.status === "paused" ? "Make active" : "Pause"}</Button>
      {(p.sample || d?.isManager) && (sure === p.id ? <Button small tone="danger" onClick={() => setPlace(p.id, "remove")}>Yes, remove</Button> : <Button small tone="secondary" onClick={() => setSure(p.id)}>Remove</Button>)}
    </span> : "") },
  ];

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
      <Tiles cols="lg:grid-cols-5" items={[
        ["Live orders", liveAll.length], ["Urgent", liveAll.filter((o) => o.urgentTitle).length, liveAll.some((o) => o.urgentTitle)],
        ["Late", liveAll.filter((o) => o.isLate).length, liveAll.some((o) => o.isLate)], ["Out for delivery", liveAll.filter((o) => o.stage === 2).length],
        ["Packing, no rider", liveAll.filter((o) => o.noRider).length, liveAll.some((o) => o.noRider)],
        ["Riders sharing location", ridersLive.filter((o) => (o.locAge ?? 99) <= 5).length], ["Rider location old (5+ min)", ridersLive.filter((o) => (o.locAge ?? 0) > 5).length + liveAll.filter((o) => o.stage === 2 && o.locAge === null).length, ridersLive.some((o) => (o.locAge ?? 0) > 5)],
        ["Riders on duty, no trip", idle.length], ["Orders with no map location", liveAll.filter((o) => !o.onMap).length, liveAll.some((o) => !o.onMap)],
        ["Partners paused or closed", all.filter(off).length],
      ]} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="t-caption text-ink-2">Show:</span>
        {([["live", `Live orders · ${liveShown.length}`], ...KINDS.map((k) => [k, `${KIND_STYLE[k].plural} · ${count(k)}`])] as [Kind | "live", string][]).map(([k, t]) => (
          <button key={k} type="button" aria-pressed={show[k]} onClick={() => toggle(k)} className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${show[k] ? "bg-forest text-white ring-forest" : "bg-surface text-ink-2 ring-line"}`}>
            {k !== "live" && <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle ring-1 ring-line" style={{ background: KIND_STYLE[k].bg }} />}{t}
          </button>
        ))}
        <Toggle on={riders} set={setRiders}>Riders</Toggle>
        <Toggle on={routes} set={setRoutes}>Pharmacy-to-door lines</Toggle>
        <Button small tone="ghost" onClick={() => setFitKey((n) => n + 1)}>Fit map to what is shown</Button>
        <span className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={() => setFilters(!filters)} aria-expanded={filters} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${liveActive || stage !== "all" || area || status || sw || q ? "bg-gold-100 text-gold-ink ring-1 ring-gold" : "border border-line-2 bg-surface text-ink-2 hover:border-green"}`}>
            {filters ? "Hide map filters" : liveActive || stage !== "all" || area || status || sw || q ? "Map filters · on" : "Map filters"}
          </button>
          {d?.canEdit && !form && <Button small onClick={() => edit()}>Add hospital, nursing home or clinic</Button>}
        </span>
      </div>
      {(filters || liveActive || stage !== "all" || (area || status || sw || q)) && <div className="space-y-2">
      {show.live && (
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-3">
          <p className="t-caption font-bold text-ink-2">Live orders on the map</p>
          <Pills label="Stage" value={stage} set={setStage} options={[["all", "All", liveBase.length], ["0", "Placed", liveBase.filter((o) => o.stage === 0).length], ["1", "Packing", liveBase.filter((o) => o.stage === 1).length], ["2", "Out for delivery", liveBase.filter((o) => o.stage === 2).length]]} />
          <FilterBar active={liveActive} clear={clearLive}>
            <Search value={oq} set={setOq} placeholder="Order, customer, rider, address, PIN" width="w-64" />
            <Sel label="Pharmacy" all="Any pharmacy" value={oph} set={setOph} options={countBy(liveAll, (o) => o.phId, (id) => snap.pharmacies.find((p) => p.id === id)?.name ?? id)} />
            {snap.zones.length > 1 && <Sel label="Zone" all="Any zone" value={ozone} set={setOzone} options={countBy(liveAll, (o) => o.zone)} />}
            <Toggle on={urgent} set={setUrgent}>Urgent</Toggle>
            <Toggle on={late} set={setLate}>Late</Toggle>
            <Toggle on={noRider} set={setNoRider}>No rider yet</Toggle>
            <Toggle on={express} set={setExpress}>Express</Toggle>
            <Toggle on={cold} set={setCold}>Cold chain</Toggle>
            <Toggle on={cod} set={setCod}>Cash on delivery</Toggle>
          </FilterBar>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3">
        <span className="t-caption font-bold text-ink-2">Hospitals, nursing homes and clinics:</span>
        <select className={`${field} h-8`} value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area"><option value="">All areas</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>
        <select className={`${field} h-8`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="off">Paused or closed today</option></select>
        <select className={`${field} h-8`} value={sw} onChange={(e) => setSw(e.target.value)} aria-label="MedMate software">{SW_FILTER.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <input className={`${field} h-8 w-60`} placeholder="Search name, area, address, speciality" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search partners" />
        {(area || status || sw || q) && <Button small tone="secondary" onClick={() => { setArea(""); setStatus(""); setSw(""); setQ(""); }}>Clear filters</Button>}
        <Err e={err} />
      </div>
      </div>}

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

      <LiveMap snap={snap} open={open} partners={list} showLive={show.live} orders={liveShown} routes={routes} riders={riders} fitKey={fitKey} focus={focus}
        onPick={form && picking ? (lat, lng) => setForm((f) => (f ? { ...f, lat: lat.toFixed(6), lng: lng.toFixed(6) } : f)) : null} pick={pick} />

      {show.live && (
        <Box title={`Live orders · ${liveShown.length}${liveShown.length !== liveAll.length ? ` of ${liveAll.length}` : ""}`} note="The orders drawn on the map. Click an order to open it, or Find on map to zoom to it. Orders without a map location are missing from the map: check the address.">
          <DataTable rows={liveShown} cols={lcols} rowKey={(o) => o.id} initialSort={["left", "asc"]} csvName="map-live-orders" rowClass={(o) => (o.urgentTitle ? "bg-red-bg/40" : "")} empty={liveAll.length ? "No live order matches these filters." : "No live orders right now."} />
          {idle.length > 0 && <p className="t-caption mt-2 text-ink-2">On duty with no trip (no location shared until they take one): {idle.map((r) => r.name).join(", ")}</p>}
        </Box>
      )}

      <Box title={`Partners · ${list.length}${list.length !== all.length ? ` of ${all.length}` : ""}`} note="Click a name to find it on the map. Pharmacies are changed in Pharmacy business and Operations → Pharmacy partners.">
        <DataTable rows={list} cols={pcols} rowKey={(p) => p.id} initialSort={["name", "asc"]} csvName="map-partners" empty="Nothing matches these filters." />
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
