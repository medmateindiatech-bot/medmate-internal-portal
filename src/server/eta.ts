import { dbGet, dbSet } from "./db";
import { HttpError } from "./http";
import { orderRows } from "./user";
import { PHARMACIES, pharmacy } from "@/lib/data";

/**
 * Delivery times learned from real orders (Tier 2, item 8). For each pharmacy and part of the day it looks at orders
 * delivered in the last four weeks: how long the pharmacy took to hand over, how long the ride took per km, the total,
 * and how often the promise was kept. The suggested promise is the time 80% of orders made it in, rounded up to five
 * minutes, once there are at least 10 orders. A city manager applies suggestions; the customer app then promises those
 * times (`/api/stores`), plus the rain allowance while a lead has rain mode on.
 *
 * Weather isn't read automatically yet (no weather provider is set up); rain mode is the manual switch for it.
 */
export { PARTS, etaStats, type EtaStat, type Part } from "./ops-math";
import { etaStats } from "./ops-math";
type Ord = Parameters<typeof etaStats>[0][number]["o"];

export async function learnedEta(days = 28) {
  const rows = (await orderRows({ placedSince: Date.now() - days * 864e5 })).map((r) => ({ o: r.data as unknown as Ord, drop: (() => { const a = r.addr as { lat?: number; lng?: number } | null; return a && typeof a.lat === "number" && typeof a.lng === "number" ? { lat: a.lat, lng: a.lng } : null; })() }));
  return etaStats(rows, pharmacy);
}

/** Promised minutes per pharmacy, as applied by a city manager. Missing = the catalogue's own time. */
export type EtaApplied = { times: Record<string, number>; at: number; by: string };
export const appliedEta = async () => (await dbGet<EtaApplied>("dispatch", "eta")) ?? { times: {}, at: 0, by: "" };

export async function applyEta(times: unknown, by: string) {
  const known = new Set(PHARMACIES.map((p) => p.id));
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries((times ?? {}) as Record<string, unknown>)) {
    if (!known.has(k)) continue;
    if (v === null) continue; // back to the catalogue time
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 8 || n > 120) throw new HttpError(400, "Promised times must be 8 to 120 minutes");
    out[k] = n;
  }
  const doc: EtaApplied = { times: out, at: Date.now(), by };
  await dbSet("dispatch", "eta", doc);
  return doc;
}
