"use client";

import { useEffect } from "react";
import { PHARMACIES } from "@/lib/data";

const BASE = new Map(PHARMACIES.map((p) => [p.id, p.open]));
const BASE_ETA = new Map(PHARMACIES.map((p) => [p.id, p.eta]));

/**
 * Keeps the app's pharmacy list in step with which stores are closed today: closed by the pharmacy on its dashboard,
 * by MedMate staff in the control tower, or paused automatically for missing orders. A closed store is not offered
 * for new orders. It also carries each pharmacy's out-of-stock list, so an order isn't planned at a pharmacy that has
 * run out of one of its items, and the delivery times MedMate learned from real orders (plus extra minutes while it
 * rains). Checked on start and every two minutes; screens opened after a change use the new state.
 */
export function StoreStatus() {
  useEffect(() => {
    let dead = false;
    const check = () => fetch("/api/stores").then((r) => (r.ok ? r.json() : null)).then((d: { closed?: string[]; out?: Record<string, string[]>; eta?: Record<string, number>; extraMin?: number } | null) => {
      if (dead || !d?.closed) return;
      const closed = new Set(d.closed);
      for (const p of PHARMACIES) { p.open = !!BASE.get(p.id) && !closed.has(p.id); p.out = d.out?.[p.id] ?? []; p.eta = (d.eta?.[p.id] ?? BASE_ETA.get(p.id) ?? p.eta) + (d.extraMin ?? 0); }
    }).catch(() => {});
    void check();
    const t = setInterval(check, 120_000);
    return () => { dead = true; clearInterval(t); };
  }, []);
  return null;
}
