"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker, Polyline } from "leaflet";

type Pt = [number, number];
export type Stop = { at: Pt; label: string; kind: "store" | "store2" | "home" };

const pin = (bg: string, fg: string, text: string, size = 38) =>
  `<div style="width:${size}px;height:${size}px;border-radius:12px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;font:700 13px var(--font-outfit),sans-serif;box-shadow:0 3px 10px rgb(20 32 26 / .25);border:2px solid #fff">${text}</div>`;
const HOME = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/></svg>`;
const BIKE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6h2l3 8"/><path d="M5.5 17.5L9 10h6l3.5 7.5"/><path d="M9 10L7 6H4"/></svg>`;

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180));
/** Point at fraction t (0–1) along a polyline, plus the part already travelled. */
function along(path: Pt[], t: number): { at: Pt; done: Pt[] } {
  if (path.length < 2) return { at: path[0], done: path };
  const seg = path.slice(1).map((p, i) => dist(path[i], p));
  let left = seg.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, t));
  const done: Pt[] = [path[0]];
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i]) {
      const f = seg[i] ? left / seg[i] : 0;
      const at: Pt = [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f];
      return { at, done: [...done, at] };
    }
    left -= seg[i];
    done.push(path[i + 1]);
  }
  return { at: path[path.length - 1], done };
}

/** Live order map: pharmacy pickup(s), the delivery address, the road route and the rider moving along it. */
/** `fit` re-centres the map each time it changes; `padBottom` keeps the route clear of a panel covering the map's lower edge. */
/** `live`: the rider's real position from the rider app; without it the rider is placed along the route by elapsed time. */
export default function TrackMap({ stops, progress, riding, live = null, fit = 0, padBottom = 36 }: { stops: Stop[]; progress: number; riding: boolean; live?: Pt | null; fit?: number; padBottom?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const state = useRef<{ map?: LMap; rider?: Marker; done?: Polyline; path: Pt[]; refit?: () => void; liveFit?: boolean }>({ path: [] });
  const key = stops.map((s) => s.at.join(",")).join("|");

  useEffect(() => {
    let dead = false;
    const st = state.current;
    (async () => {
      const L = (await import("leaflet")).default;
      if (dead || !el.current) return;
      const map = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      st.map = map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      stops.forEach((s) => {
        const box = s.kind === "home" ? pin("#1B3D29", "#fff", HOME) : pin(s.kind === "store" ? "#fff" : "#D9A648", "#1B3D29", s.label);
        const tag = `<div style="margin-top:4px;padding:1px 7px;border-radius:999px;background:#fff;color:#14201A;font:600 11px var(--font-outfit),sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgb(20 32 26 / .2)">${s.kind === "home" ? s.label : s.kind === "store" ? "Pharmacy" : "Pickup " + (stops.filter((q) => q.kind !== "home").indexOf(s) + 1)}</div>`;
        const html = `<div style="display:flex;flex-direction:column;align-items:center;width:90px">${box}${tag}</div>`;
        L.marker(s.at, { icon: L.divIcon({ html, className: "", iconSize: [90, 60], iconAnchor: [45, 19] }), interactive: false }).addTo(map);
      });
      st.path = stops.map((s) => s.at);
      st.refit = () => map.fitBounds(L.latLngBounds(st.path), { paddingTopLeft: [40, 84], paddingBottomRight: [40, padBottom], animate: true });
      st.refit();
      const base = L.polyline(st.path, { color: "#2F7D52", weight: 4, opacity: 0.45, dashArray: "2 8" }).addTo(map);
      st.done = L.polyline([], { color: "#1B3D29", weight: 5 }).addTo(map);
      st.rider = L.marker(st.path[0], { icon: L.divIcon({ html: `<div class="rider-pulse">${pin("#D9A648", "#1B3D29", BIKE, 42).replace("border-radius:12px", "border-radius:999px")}</div>`, className: "", iconSize: [42, 42], iconAnchor: [21, 21] }), interactive: false, zIndexOffset: 500 }).addTo(map);
      // Follow real roads when the public routing service answers; otherwise keep the straight line.
      try {
        const q = stops.map((s) => `${s.at[1]},${s.at[0]}`).join(";");
        const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${q}?overview=full&geometries=geojson`);
        const j = await r.json();
        const coords: Pt[] | undefined = j?.routes?.[0]?.geometry?.coordinates?.map((c: number[]) => [c[1], c[0]]);
        if (!dead && coords && coords.length > 1) {
          st.path = coords;
          base.setLatLngs(coords);
          st.refit?.();
        }
      } catch {}
    })();
    return () => { dead = true; st.map?.remove(); st.map = undefined; st.rider = undefined; st.done = undefined; st.refit = undefined; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const st = state.current;
    if (!st.rider || !st.done || st.path.length < 2) return;
    const { at, done } = along(st.path, riding ? progress : progress >= 1 ? 1 : 0);
    st.rider.setLatLng(riding && live ? live : at);
    st.done.setLatLngs(done);
    // The first real position may be off the route view: widen the view once so the rider is on screen.
    if (riding && live && !st.liveFit && st.map) {
      st.liveFit = true;
      const b = st.map.getBounds();
      if (!b.contains(live)) st.map.fitBounds(b.extend(live), { paddingTopLeft: [40, 84], paddingBottomRight: [40, padBottom], animate: true });
    }
  });

  useEffect(() => { if (fit) state.current.refit?.(); }, [fit]);

  return <div ref={el} className="size-full" aria-label="Live map of your order" />;
}
