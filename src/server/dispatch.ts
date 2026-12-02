import { dbGetMany, dbKeys, dbSet } from "./db";
import { HttpError } from "./http";
import { orderRows, updateUser } from "./user";
import { pharmacy } from "@/lib/data";

/**
 * Automatic rider assignment (Tier 2, item 7). Once a pharmacy starts packing, the order is offered to one rider at a
 * time, best first, for `offerSec` seconds; after `tries` riders it is open to every rider on duty (the old way).
 *
 * Best rider = on duty, seen recently, not over the cash limit for a cash order, carrying fewer than `maxActive`
 * trips, and lowest score: km to the pharmacy + 1.5 per trip already carried − 3 when the rider is already collecting
 * from the same pharmacy and this drop is within `groupKm` of theirs (two orders, one trip).
 *
 * The choice is stored on the order (`dispatch`), so the control tower sees who has it and since when, and the rider
 * app shows the trip only to that rider until the time is up. Runs inside the offer sweep (at most every 10 s).
 */
export type Dispatch = { phone: string; name: string; at: number; until: number; tried: string[]; km: number; grouped?: string; open?: boolean; openedBy?: string };
type RiderDoc = { name: string; phone: string; onDuty: boolean; seen?: number; lat?: number; lng?: number; suspended?: boolean };
type Ord = { id: string; at: number; stage?: number; status?: string; parcels?: unknown[]; rider?: { name: string; phone: string }; pay?: string; total?: number; phId?: string; via?: string; dispatch?: Dispatch; cash?: { amount: number; by?: { phone: string } } };

export { km, rankRiders, type Candidate } from "./ops-math";
import { km, rankRiders } from "./ops-math";
const pt = (v: unknown) => { const a = v as { lat?: unknown; lng?: unknown } | null; return a && typeof a.lat === "number" && typeof a.lng === "number" ? { lat: a.lat, lng: a.lng } : null; };

/** One pass: offer each waiting packed order to its next-best rider, or open it to all. */
export async function dispatchSweep(settings: { ops: { autoDispatch: boolean; offerSec: number; tries: number; groupKm: number; maxActive: number }; riderCashLimit: number }, log: (orderId: string, detail: string) => Promise<void>) {
  if (!settings.ops.autoDispatch) return;
  const now = Date.now();
  const rows = (await orderRows({ live: true })).map((r) => ({ key: r.user_key, o: r.data as unknown as Ord, drop: pt(r.addr) }));
  const waiting = rows.filter(({ o }) => o.status !== "cancelled" && !o.parcels?.length && (o.stage ?? 0) === 1 && !o.rider && !o.dispatch?.open && !(o.dispatch && o.dispatch.until > now));
  if (!waiting.length) return;
  const docs = (await dbGetMany<RiderDoc>("riders", await dbKeys("riders"))).map((x) => x.value);
  const { cashHeld } = await import("./fulfil");
  const riders = [];
  for (const d of docs) {
    if (!d.onDuty || d.suspended || !d.seen || now - d.seen > 30 * 60_000 || typeof d.lat !== "number" || typeof d.lng !== "number") continue;
    const active = rows.filter(({ o }) => o.rider?.phone === d.phone && o.status !== "cancelled" && ((o.stage ?? 0) === 1 || (o.stage ?? 0) === 2)).map(({ o, drop }) => ({ id: o.id, phId: o.phId ?? "", stage: o.stage ?? 0, drop }));
    riders.push({ phone: d.phone, name: d.name, at: { lat: d.lat, lng: d.lng! }, active, cashOk: (await cashHeld(d.phone, d as never)) <= settings.riderCashLimit });
  }
  for (const { key, o, drop } of waiting) {
    const tried = o.dispatch?.tried ?? [];
    const best = tried.length >= settings.ops.tries ? undefined
      : rankRiders({ id: o.id, phId: o.phId ?? "", at: pharmacy(o.phId ?? ""), drop, cash: o.pay === "cod" ? Number(o.total) || 0 : 0 }, riders, { maxActive: settings.ops.maxActive, groupKm: settings.ops.groupKm, exclude: tried })[0];
    const next: Dispatch = best
      ? { phone: best.phone, name: best.name, at: now, until: now + settings.ops.offerSec * 1000, tried: [...tried, best.phone], km: best.km, grouped: best.grouped }
      : { ...(o.dispatch ?? { phone: "", name: "", at: now, until: now, tried, km: 0 }), open: true, openedBy: "MedMate (no rider took it)" };
    let saved = false;
    await updateUser(key, (u) => {
      const orders = (u.data.orders ?? []) as Ord[];
      const cur = orders.find((x) => x.id === o.id);
      if (!cur || cur.rider || (cur.stage ?? 0) !== 1) return;
      u.data.orders = orders.map((x) => (x === cur ? { ...cur, dispatch: next } : x));
      saved = true;
    }).catch(() => {});
    if (!saved) continue;
    if (best) {
      // Count this order against the rider for the rest of this pass, so one rider isn't offered everything at once.
      riders.find((r) => r.phone === best.phone)?.active.push({ id: o.id, phId: o.phId ?? "", stage: 1, drop });
      await log(o.id, `Offered to ${best.name} (${best.km} km from ${pharmacy(o.phId ?? "").name}${best.grouped ? `, grouped with #${best.grouped}` : ""}), try ${tried.length + 1} of ${settings.ops.tries}`);
    } else await log(o.id, tried.length ? `No rider took it after ${tried.length} offers: open to every rider on duty` : "No rider nearby: open to every rider on duty");
  }
}

/** May this rider see and accept this packed order now? */
export function offeredTo(o: { dispatch?: Dispatch }, phone: string, now = Date.now()) {
  const d = o.dispatch;
  if (!d || d.open) return true;
  return d.phone === phone && d.until > now;
}

/** The control tower opens an order to every rider at once (a lead decides not to wait). */
export async function openToAll(key: string, orderId: string, by: string) {
  let ok = false;
  await updateUser(key, (u) => {
    const orders = (u.data.orders ?? []) as Ord[];
    const cur = orders.find((x) => x.id === orderId);
    if (!cur || cur.rider || (cur.stage ?? 0) !== 1) return;
    u.data.orders = orders.map((x) => (x === cur ? { ...cur, dispatch: { ...(cur.dispatch ?? { phone: "", name: "", at: Date.now(), until: 0, tried: [], km: 0 }), open: true, openedBy: by } } : x));
    ok = true;
  });
  if (!ok) throw new HttpError(409, "This order isn't waiting for a rider");
}

/** For the tower's Dispatch screen: packed orders waiting for a rider and riders on duty. */
export async function dispatchBoard() {
  const now = Date.now();
  const rows = await orderRows({ live: true });
  const docs = (await dbGetMany<RiderDoc>("riders", await dbKeys("riders"))).map((x) => x.value);
  const waiting = rows.map((r) => ({ ref: r.user_key, o: r.data as unknown as Ord })).filter(({ o }) => o.status !== "cancelled" && !o.parcels?.length && (o.stage ?? 0) === 1 && !o.rider)
    .map(({ ref, o }) => ({ ref, id: o.id, at: o.at, packedAt: (o as { stageAt?: number[] }).stageAt?.[1] ?? null, total: Number((o as { total?: number }).total) || 0, speed: (o as { speed?: string }).speed ?? "standard", pharmacy: pharmacy(o.phId ?? "").name, pay: o.pay, dispatch: o.dispatch ?? null, secondsLeft: o.dispatch && !o.dispatch.open ? Math.max(0, Math.round((o.dispatch.until - now) / 1000)) : null }));
  const riders = docs.filter((d) => d.onDuty).map((d) => ({
    name: d.name, phone: d.phone.slice(-4), seenMinAgo: d.seen ? Math.round((now - d.seen) / 60000) : null, located: typeof d.lat === "number", suspended: !!d.suspended,
    trips: rows.filter((r) => { const o = r.data as unknown as Ord; return o.rider?.phone === d.phone && o.status !== "cancelled" && [1, 2].includes(o.stage ?? 0); }).map((r) => (r.data as unknown as Ord).id),
  }));
  return { waiting, riders };
}

/** Keeps a rider's last position on their record (from duty changes and live location while delivering). */
export async function noteRiderPosition(phone: string, lat: number, lng: number) {
  const { loadRider } = await import("./fulfil");
  const d = await loadRider(phone);
  if (d) await dbSet("riders", phone, { ...d, lat, lng, seen: Date.now() });
}
