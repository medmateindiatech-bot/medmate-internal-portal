"use client";

import { useEffect } from "react";
import { PHARMACIES } from "@/lib/data";

const BASE = new Map(PHARMACIES.map((p) => [p.id, p.open]));

/**
 * Keeps the app's pharmacy list in step with which stores are closed today: closed by the pharmacy on its dashboard,
 * by MedMate staff in the control tower, or paused automatically for missing orders. A closed store is not offered
 * for new orders. Checked on start and every two minutes; screens opened after a change use the new state.
 */
export function StoreStatus() {
  useEffect(() => {
    let dead = false;
    const check = () => fetch("/api/stores").then((r) => (r.ok ? r.json() : null)).then((d: { closed?: string[] } | null) => {
      if (dead || !d?.closed) return;
      const closed = new Set(d.closed);
      for (const p of PHARMACIES) p.open = !!BASE.get(p.id) && !closed.has(p.id);
    }).catch(() => {});
    void check();
    const t = setInterval(check, 120_000);
    return () => { dead = true; clearInterval(t); };
  }, []);
  return null;
}
