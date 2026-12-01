"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LMap } from "leaflet";
import type { Snap } from "./kit";

const box = (bg: string, fg: string, text: string, ring = "#fff") =>
  `<div style="position:absolute;transform:translate(-50%,-50%);min-width:30px;height:30px;padding:0 6px;border-radius:9px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;font:700 12px var(--font-outfit),sans-serif;border:2px solid ${ring};box-shadow:0 2px 6px rgb(20 32 26 / .3);white-space:nowrap">${text}</div>`;
const STAGE_COLOUR = ["#D9A648", "#2F7D52", "#1B3D29"];

/**
 * S4 · Map. Pharmacies (white tiles), live orders at the customer's address (coloured by stage, red ring when
 * something is urgent) and riders at their last shared position. Click an order to open it.
 */
export default function LiveMap({ snap, open }: { snap: Snap; open: (id: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ map?: LMap; layer?: LayerGroup; fitted?: boolean; L?: typeof import("leaflet") }>({});
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; });

  useEffect(() => {
    let dead = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (dead || !el.current || st.current.map) return;
      const map = L.map(el.current, { zoomControl: true, scrollWheelZoom: true }).setView([12.925, 77.61], 13);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      st.current = { map, layer: L.layerGroup().addTo(map), L };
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
    for (const ph of snap.pharmacies) {
      const closed = !!snap.closed[ph.id];
      L.marker([ph.lat, ph.lng], { icon: icon(box(closed ? "#E5E7EB" : "#fff", "#1B3D29", ph.initials)), title: `${ph.name}${closed ? " (closed today)" : ""}` }).addTo(layer);
      pts.push([ph.lat, ph.lng]);
    }
    for (const o of snap.orders) {
      if (o.status === "cancelled" || o.stage >= 3) continue;
      const urgent = snap.problems.some((p) => p.orderId === o.id && p.level === "red");
      const a = o.address;
      if (a && typeof a.lat === "number" && typeof a.lng === "number") {
        const at = spread(a.lat, a.lng);
        const m = L.marker(at, { icon: icon(box(STAGE_COLOUR[o.stage] ?? "#1B3D29", "#fff", `#${o.id.slice(-4)}`, urgent ? "#D64545" : "#fff")), title: `#${o.id} · ${["Placed", "Packing", "Out for delivery"][o.stage]}` }).addTo(layer);
        m.on("click", () => openRef.current(o.id));
        pts.push(at);
        const ph = snap.pharmacies.find((x) => x.id === o.phId);
        if (ph) L.polyline([[ph.lat, ph.lng], at], { color: STAGE_COLOUR[o.stage] ?? "#1B3D29", weight: 2, opacity: 0.5, dashArray: "4 6" }).addTo(layer);
      }
      if (o.riderLoc) {
        const stale = snap.now - o.riderLoc.at > 5 * 60000;
        const r = L.marker([o.riderLoc.lat, o.riderLoc.lng], { icon: icon(box(stale ? "#9CA3AF" : "#2563EB", "#fff", `🛵 ${o.rider?.name.split(" ")[0] ?? ""}`)), title: `${o.rider?.name ?? "Rider"} · #${o.id}` }).addTo(layer);
        r.on("click", () => openRef.current(o.id));
      }
    }
    if (!st.current.fitted && pts.length) { map.fitBounds(L.latLngBounds(pts), { padding: [40, 40] }); st.current.fitted = true; }
  };
  useEffect(draw, [snap]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-2">
      <div ref={el} className="h-[calc(100dvh-230px)] min-h-[420px] w-full overflow-hidden rounded-2xl border border-line" />
      <p className="t-caption flex flex-wrap gap-4 text-muted">
        <span><b className="text-gold-ink">■</b> Placed</span><span><b className="text-green">■</b> Packing</span><span><b className="text-forest">■</b> Out for delivery</span>
        <span>Red ring: urgent problem</span><span>🛵 blue: rider live · grey: no location for 5+ min</span><span>White tiles: pharmacies</span>
      </p>
    </div>
  );
}
