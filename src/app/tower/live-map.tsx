"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LMap } from "leaflet";
import type { Snap, TowerOrder } from "./kit";

import { KIND_STYLE, SOFTWARE_LABEL, SOFTWARE_SHORT, type MapPartner } from "./map-kinds";
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const box = (bg: string, fg: string, text: string, ring = "#fff") =>
  `<div style="position:absolute;transform:translate(-50%,-50%);min-width:30px;height:30px;padding:0 6px;border-radius:9px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;font:700 12px var(--font-outfit),sans-serif;border:2px solid ${ring};box-shadow:0 2px 6px rgb(20 32 26 / .3);white-space:nowrap">${text}</div>`;
const STAGE_COLOUR = ["#D9A648", "#2F7D52", "#1B3D29"];

/**
 * S4 · Map. Partners (pharmacies as white tiles, hospitals red "H", clinics purple "C"; faded when paused or closed
 * today), live orders at the customer's address (coloured by stage, red ring when something is urgent) and riders at
 * their last shared position. Click an order to open it, a partner for its details. While `onPick` is set, a click on
 * the map reports that spot (to place a new hospital or clinic).
 */
export default function LiveMap({ snap, open, partners, showLive = true, orders, routes = true, riders = true, fitKey = 0, focus, onPick, pick }: {
  snap: Snap; open: (id: string) => void; partners?: MapPartner[]; showLive?: boolean;
  /** The live orders to draw (already filtered); defaults to every live order. */
  orders?: TowerOrder[]; routes?: boolean; riders?: boolean;
  /** Change this number to fit the map to what is shown now. */
  fitKey?: number;
  /** A partner id, or "order:<id>" for a live order. */
  focus?: { id: string; n: number } | null; onPick?: ((lat: number, lng: number) => void) | null; pick?: { lat: number; lng: number } | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ map?: LMap; layer?: LayerGroup; fitted?: boolean; L?: typeof import("leaflet") }>({});
  const openRef = useRef(open);
  const pickRef = useRef(onPick);
  const marks = useRef(new Map<string, import("leaflet").Marker>());
  useEffect(() => { openRef.current = open; pickRef.current = onPick; });

  useEffect(() => {
    let dead = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (dead || !el.current || st.current.map) return;
      const map = L.map(el.current, { zoomControl: true, scrollWheelZoom: true }).setView([12.925, 77.61], 13);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      st.current = { map, layer: L.layerGroup().addTo(map), L };
      map.on("click", (e) => pickRef.current?.(e.latlng.lat, e.latlng.lng));
      draw();
    })();
    return () => { dead = true; st.current.map?.remove(); st.current = {}; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = () => {
    const { L, layer, map } = st.current;
    if (!L || !layer || !map) return;
    layer.clearLayers();
    const pts: [number, number][] = [];
    const icon = (html: string) => L.divIcon({ html, className: "", iconSize: [0, 0], iconAnchor: [0, 0] });
    // Orders to the same address would sit exactly on top of each other: fan them out a little.
    const seen = new Map<string, number>();
    const spread = (lat: number, lng: number): [number, number] => { const k = `${lat.toFixed(4)},${lng.toFixed(4)}`; const i = seen.get(k) ?? 0; seen.set(k, i + 1); return i ? [lat + 0.0011 * Math.cos(i * 2.1), lng + 0.0014 * Math.sin(i * 2.1)] : [lat, lng]; };
    marks.current.clear();
    const list: MapPartner[] = partners ?? snap.pharmacies.map((ph) => ({ id: ph.id, kind: "pharmacy" as const, software: "none" as const, name: ph.name, area: ph.area, lat: ph.lat, lng: ph.lng, since: null, status: "active" as const, detail: "", initials: ph.initials }));
    for (const p of list) {
      const k = KIND_STYLE[p.kind];
      const off = p.status === "paused" || (p.kind === "pharmacy" && !!snap.closed[p.id]);
      const sw = SOFTWARE_SHORT[p.software] ? `<span style="font-weight:600;font-size:10px;opacity:.85;margin-left:3px">${SOFTWARE_SHORT[p.software]}</span>` : "";
      const text = (p.kind === "pharmacy" ? esc(p.initials) : k.letter) + sw;
      const m = L.marker([p.lat, p.lng], { icon: icon(`<div style="opacity:${off ? 0.45 : 1}">${box(k.bg, k.fg, text, p.kind === "pharmacy" ? "#1B3D29" : "#fff")}</div>`), title: `${p.name}${off ? (p.kind === "pharmacy" && snap.closed[p.id] ? " (closed today)" : " (paused)") : ""}`, zIndexOffset: p.kind === "pharmacy" ? 0 : 100 }).addTo(layer);
      m.bindPopup(`<b>${esc(p.name)}</b>${p.sample ? " <i>(sample)</i>" : ""}<br>${k.label} · ${esc(p.area)}<br>MedMate software: <b>${SOFTWARE_LABEL[p.software]}</b>${p.address ? `<br>${esc(p.address)}` : ""}${p.detail ? `<br>${esc(p.detail)}` : ""}${p.since ? `<br>With MedMate since ${p.since}` : ""}${off ? `<br><b>${p.kind === "pharmacy" && snap.closed[p.id] ? "Closed today" : "Paused"}</b>` : ""}`);
      marks.current.set(p.id, m);
      pts.push([p.lat, p.lng]);
    }
    if (pick) L.circleMarker([pick.lat, pick.lng], { radius: 9, color: "#2563EB", weight: 3, fillOpacity: 0.3 }).addTo(layer);
    for (const o of showLive ? orders ?? snap.orders : []) {
      if (o.status === "cancelled" || o.stage >= 3) continue;
      const urgent = snap.problems.some((p) => p.orderId === o.id && p.level === "red");
      const a = o.address;
      if (a && typeof a.lat === "number" && typeof a.lng === "number") {
        const at = spread(a.lat, a.lng);
        const m = L.marker(at, { icon: icon(box(STAGE_COLOUR[o.stage] ?? "#1B3D29", "#fff", `#${o.id.slice(-4)}`, urgent ? "#D64545" : "#fff")), zIndexOffset: urgent ? 300 : 200 }).addTo(layer);
        m.bindTooltip(`<b>#${esc(o.id)}</b> · ${["Placed", "Packing", "Out for delivery"][o.stage]}<br>${esc(o.phName)}${o.rider ? ` · ${esc(o.rider.name)}` : ""}${urgent ? "<br><b>Urgent problem</b>" : ""}<br>Click to open`, { direction: "top", offset: [0, -16] });
        m.on("click", () => openRef.current(o.id));
        marks.current.set(`order:${o.id}`, m);
        pts.push(at);
        const ph = snap.pharmacies.find((x) => x.id === o.phId);
        if (ph && routes) L.polyline([[ph.lat, ph.lng], at], { color: STAGE_COLOUR[o.stage] ?? "#1B3D29", weight: 2, opacity: 0.5, dashArray: "4 6" }).addTo(layer);
      }
      if (o.riderLoc && riders) {
        const stale = snap.now - o.riderLoc.at > 5 * 60000;
        const r = L.marker([o.riderLoc.lat, o.riderLoc.lng], { icon: icon(box(stale ? "#9CA3AF" : "#2563EB", "#fff", `🛵 ${o.rider?.name.split(" ")[0] ?? ""}`)), title: `${o.rider?.name ?? "Rider"} · #${o.id}` }).addTo(layer);
        r.on("click", () => openRef.current(o.id));
      }
    }
    if (!st.current.fitted && pts.length) { map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 }); st.current.fitted = true; }
  };
  useEffect(draw, [snap, partners, showLive, orders, routes, riders, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (fitKey) { st.current.fitted = false; draw(); } }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const m = focus && marks.current.get(focus.id);
    if (!m || !st.current.map) return;
    st.current.map.setView(m.getLatLng(), Math.max(st.current.map.getZoom(), 15));
    if (m.getPopup()) m.openPopup(); else m.openTooltip();
  }, [focus]);

  return (
    <div className="space-y-2">
      {/* Leaflet adds its own classes to the map element, so anything that changes goes on this wrapper instead. */}
      {/* isolate: Leaflet's panes use z-index 400+, which would otherwise slide over the tower's sticky header. */}
      <div className={`isolate ${onPick ? "[&_.leaflet-grab]:!cursor-crosshair [&_.leaflet-interactive]:!cursor-crosshair" : ""}`}>
        <div ref={el} className="h-[calc(100dvh-15rem)] min-h-[420px] w-full overflow-hidden rounded-2xl border border-line" />
      </div>
      <p className="t-caption flex flex-wrap gap-4 text-muted">
        <span>White tiles: pharmacies</span><span><b style={{ color: KIND_STYLE.hospital.bg }}>■ H</b> hospitals</span><span><b style={{ color: KIND_STYLE.nursing_home.bg }}>■ N</b> nursing homes</span><span><b style={{ color: KIND_STYLE.clinic.bg }}>■ C</b> doctor clinics</span><span>CRM · e-Rx · Both: MedMate software in use</span><span>Faded: paused or closed today</span>
        {showLive && <><span><b className="text-gold-ink">■</b> Placed</span><span><b className="text-green">■</b> Packing</span><span><b className="text-forest">■</b> Out for delivery</span>
        <span>Red ring: urgent problem</span><span>🛵 blue: rider live · grey: no location for 5+ min</span></>}
      </p>
    </div>
  );
}
