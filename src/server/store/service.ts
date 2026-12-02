import { randomInt } from "crypto";
import { dbDel, dbGet, dbList, dbSet, dbAdd } from "../db";
import { HttpError } from "../http";
import { loadRxFile } from "../rx";
import { orderRows, updateUser, type UserDoc } from "../user";
import { LIMITS, PHARMACIES, PRODUCTS, needsCold, pharmacy, priceAt, product, stocks, substitutes } from "@/lib/data";
import { importStock, setOut, stockOf } from "../stock";
import { expiryEnd, maxQtyFor, parseExpiry } from "@/lib/schedule";
import type { Order } from "@/lib/store";
import { stageOf } from "../tower/rules";
import { getSettings } from "../tower/settings";
import { writeLog } from "../tower/service";
import type { StoreUser } from "./auth";
import { STORE_ROLE_NAME } from "./auth";

/**
 * The pharmacy side of an order (spec item 6, "Pharmacy dashboard"):
 *
 *  1. Offer. Each pharmacy on an order gets an offer with a timer (90 s for the first, 60 s for the next; Settings).
 *     It accepts, declines with a reason, or says an item is short. No answer in time counts as a miss.
 *  2. Decline or miss. The customer is asked to choose another pharmacy, with the new total shown first (the
 *     customer app's existing "pharmacy not responding" choice). Nothing changes price without the customer.
 *  3. Packing. Once every pharmacy on the delivery has accepted, and any prescription is verified, the order moves to
 *     packing by itself. The pharmacy packs and seals; prescription items need a registered pharmacist's sign-off.
 *  4. Hand-over. Packing done shows a 4-digit pickup code; the rider enters it at the counter to take the parcel.
 *
 * Timers run without a scheduled job: `sweep` checks them whenever a pharmacy, rider or staff screen asks for data
 * (at most every 10 seconds), so no extra Netlify function runs are used. A pharmacy that misses several offers in a
 * short time is paused (marked closed for today) and the control tower is told (E14).
 */

type Off = { round: number; sentAt: number; until: number; answer?: "accepted" | "declined" | "timeout"; reason?: string; at?: number; by?: string };
type Pack = { at: number; by: string; rxChecked?: boolean };
/** Batch and expiry of each line, recorded at packing (for recalls and the H1 register). */
export type BatchLine = { id: string; qty: number; batch: string; exp: string; gtin?: string };
/** Cold-chain temperatures: at packing, any logger readings, and at hand-over to the customer. */
export type ColdReading = { at: number; temp: number; by: string; where: "pack" | "pickup" | "device" | "delivery"; box?: string };
type Ord = Order & { offers?: Record<string, Off>; packed?: Record<string, Pack>; pickupCode?: string; mmMsg?: unknown; batches?: Record<string, BatchLine[]>; cold?: ColdReading[] };
type Unit = { n: number; stage: number; stops: string[]; rx: boolean };

const MIN = 60_000;
const dayKey = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const hasRx = (o: Ord, ph?: string) => o.lines.some((l) => (!ph || (l.ph ?? o.phId) === ph) && !!product(l.id)?.rx);

export function unitsOf(o: Ord): Unit[] {
  if (o.parcels?.length) return o.parcels.filter((p) => !p.cancelled).map((p) => ({ n: p.n, stage: p.stage, stops: p.stops, rx: p.rx }));
  return [{ n: 0, stage: o.stage ?? 0, stops: [o.phId, ...(o.via ? o.via.split(",") : [])].filter(Boolean), rx: hasRx(o) }];
}
const stopsOf = (o: Ord) => [...new Set(unitsOf(o).flatMap((u) => u.stops))];
const linesFor = (o: Ord, ph: string) => o.lines.filter((l) => (l.ph ?? o.phId) === ph);
const sysLog = (line: Parameters<typeof writeLog>[1]) => writeLog({ id: "system", name: "MedMate", role: "Automatic" }, line);

/** Moves every delivery whose pharmacies have all accepted (and whose prescription is verified) to packing. */
function advance(o: Ord, now: number): Ord {
  const accepted = (ph: string) => o.offers?.[ph]?.answer === "accepted";
  const code = o.pickupCode ?? String(randomInt(1000, 10000));
  if (o.parcels?.length) {
    let moved = false;
    const parcels = o.parcels.map((p) => {
      if (p.cancelled || p.stage !== 0 || !p.stops.every(accepted) || (p.rx && o.rxPending) || o.issue) return p;
      moved = true;
      const stageAt = [...(p.stageAt ?? [o.at])]; stageAt[1] = now;
      return { ...p, stage: 1 as const, stageAt };
    });
    if (!moved) return o;
    const next = { ...o, parcels, pickupCode: code };
    const st = stageOf(next) as 0 | 1 | 2 | 3;
    const stageAt = [...(o.stageAt ?? [o.at])];
    if (st > (o.stage ?? 0)) stageAt[st] = now;
    return { ...next, stage: st, stageAt };
  }
  const u = unitsOf(o)[0];
  if ((o.stage ?? 0) !== 0 || !u.stops.every(accepted) || o.rxPending || o.issue) return o;
  const stageAt = [...(o.stageAt ?? [o.at])]; stageAt[1] = now;
  return { ...o, stage: 1, stageAt, pickupCode: code };
}

let lastSweep = 0;
/**
 * Starts offers, times out unanswered ones and moves fully-accepted orders to packing. Safe to call often and from
 * several places at once: it runs at most every 10 seconds per server, and every write is a checked save.
 */
export async function sweep(force = false) {
  // Pharmacies made live from the tower, and monthly plan bills (each throttled on its own).
  const biz = await import("../business");
  await biz.syncStores().catch(() => {});
  await biz.billingSweep().catch(() => {});
  const now = Date.now();
  if (!force && now - lastSweep < 10_000) return;
  lastSweep = now;
  const settings = await getSettings();
  try { await offerSweep(settings, now); } finally {
    // Then offer packed orders to riders, one at a time, best first (dispatch.ts).
    const { dispatchSweep } = await import("../dispatch");
    await dispatchSweep(settings, (orderId, detail) => sysLog({ action: "auto_dispatch", orderId, detail })).catch(() => {});
  }
}

async function offerSweep(settings: Awaited<ReturnType<typeof getSettings>>, now: number) {
  const T = settings.timers;
  const onDash = new Set(settings.dashboardStores);
  for (const r of await orderRows({ live: true })) {
    const o0 = r.data as unknown as Ord;
    if (o0.status === "cancelled" || stageOf(o0) > 0 && !(o0.parcels ?? []).some((p) => !p.cancelled && p.stage === 0)) continue;
    const plan = (o: Ord) => {
      let next = o;
      const misses: string[] = [];
      if (!o.issue) {
        const offers = { ...(o.offers ?? {}) };
        let changed = false;
        for (const u of unitsOf(o)) {
          // Only deliveries whose pharmacies all use the dashboard get offers; the rest stay with MedMate staff.
          if (u.stage !== 0 || !u.stops.every((ph) => onDash.has(ph))) continue;
          for (const ph of u.stops) {
            const off = offers[ph];
            if (!off) {
              const round = Object.keys(offers).length + 1;
              const sentAt = round === 1 ? Math.min(now, o.stageAt?.[0] ?? o.at) : now;
              offers[ph] = { round, sentAt, until: sentAt + (round === 1 ? T.offerFirstSec : T.offerNextSec) * 1000 };
              changed = true;
            } else if (!off.answer && now > off.until) {
              offers[ph] = { ...off, answer: "timeout", at: now };
              misses.push(ph);
              changed = true;
            }
          }
        }
        if (changed) next = { ...next, offers };
        // A miss sends the customer to choose another pharmacy (the customer app shows the next-best options).
        if (misses.length && !next.issue) next = { ...next, issue: { kind: "pharmacy" as const, ph: misses[0], at: now } };
      }
      const moved = advance(next, now);
      return { next: moved, misses, changed: moved !== o };
    };
    if (!plan(o0).changed) continue;
    let missed: string[] = [];
    await updateUser(r.user_key, (u: UserDoc) => {
      const orders = (u.data.orders ?? []) as Ord[];
      const o = orders.find((x) => x.id === o0.id);
      if (!o) return;
      const p = plan(o);
      missed = p.misses;
      u.data.orders = orders.map((x) => (x === o ? p.next : x));
    }).catch(() => {});
    for (const ph of missed) {
      await sysLog({ action: "offer_missed", orderId: o0.id, detail: `${pharmacy(ph).name} did not answer in time; customer asked to choose another pharmacy` });
      await dbAdd("tower", `miss:${ph}:${now.toString(36)}-${o0.id}`, { at: now, orderId: o0.id });
      await pauseIfQuiet(ph, T.quietMisses, T.quietWindow);
    }
  }
}

/** A pharmacy that misses `n` offers within `windowMin` minutes is paused for today (spec E14). */
async function pauseIfQuiet(ph: string, n: number, windowMin: number) {
  const since = Date.now() - windowMin * MIN;
  const recent = (await dbList("tower", `miss:${ph}:`)).filter((k) => parseInt(k.split(":")[2].split("-")[0], 36) >= since);
  if (recent.length < n || (await dbGet("tower", `closed:${ph}`)) === dayKey()) return;
  await dbSet("tower", `closed:${ph}`, dayKey());
  await dbSet("tower", `pause:${ph}`, { at: Date.now(), misses: recent.length, reason: `Missed ${recent.length} offers in ${windowMin} min` });
  await sysLog({ action: "store_paused", detail: `${pharmacy(ph).name} paused: missed ${recent.length} offers in ${windowMin} min. Call the store before reopening.` });
}

/** Pharmacies closed for today (by the store itself, the control tower, or an automatic pause). Public: the app uses it. */
export async function closedStores(): Promise<{ id: string; paused?: { at: number; reason: string } }[]> {
  const out = [];
  // A pharmacy whose drug licence has expired takes no orders until a manager updates its record.
  const { licenceExpired } = await import("../partners");
  for (const id of await licenceExpired()) out.push({ id, paused: { at: Date.now(), reason: "Drug licence expired" } });
  for (const k of await dbList("tower", "closed:")) {
    if ((await dbGet<string>("tower", k)) !== dayKey()) continue;
    const id = k.slice(7);
    out.push({ id, paused: (await dbGet<{ at: number; reason: string }>("tower", `pause:${id}`)) ?? undefined });
  }
  return out;
}

// ------------------------------------------------------------------ what one pharmacy sees
const area = (a: { line?: string; pin?: string } | null) => (a?.line ? a.line.split(",").slice(-2).join(",").trim() : a?.pin ?? "Nearby");

export async function storeView(me: StoreUser) {
  await sweep();
  const now = Date.now(), t0 = today0();
  const ph = me.ph;
  const rows = await orderRows({ live: true, since: t0 });
  const stock = await stockOf(ph);
  const inStock = (id: string) => stocks(pharmacy(ph), id) && !stock.out[id];
  /** Same-medicine brands this pharmacy can offer instead, cheapest first (shown when it reports an item short). */
  const subsFor = (id: string) => substitutes(id).filter((s) => inStock(s.id)).slice(0, 4).map((s) => ({ id: s.id, name: s.name, price: priceAt(s, pharmacy(ph)), pack: s.size ?? "" }));
  const orders = [];
  for (const r of rows) {
    const o = r.data as unknown as Ord;
    if (!stopsOf(o).includes(ph) && o.phId !== ph) continue;
    const unit = unitsOf(o).find((u) => u.stops.includes(ph));
    const off = o.offers?.[ph];
    const accepted = off?.answer === "accepted";
    const lines = linesFor(o, ph);
    const stage = unit?.stage ?? stageOf(o);
    const cancelled = o.status === "cancelled";
    const lane = cancelled ? "cancelled"
      : off?.answer === "declined" || off?.answer === "timeout" ? "lost"
      : stage === 0 && !accepted ? (o.issue ? "waiting" : "new")
      : stage === 0 ? "accepted"
      : stage === 1 && !o.packed?.[ph] ? "packing"
      : stage === 1 ? "ready"
      : stage === 2 ? "out" : "done";
    // Finished orders show only if they finished today (delivered, cancelled or lost today), not just touched today.
    const endedAt = lane === "done" ? o.stageAt?.[3] ?? 0 : lane === "cancelled" ? o.cancelledAt ?? 0 : lane === "lost" ? off?.at ?? 0 : now;
    if (endedAt < t0) continue;
    orders.push({
      ref: r.user_key, id: o.id, at: o.at, lane, speed: o.speed, stage,
      // Before accepting, a pharmacy sees the area only; the customer's first name appears once it has the order.
      customer: accepted ? String(r.cust_name ?? "Customer").split(" ")[0] : null, area: area(r.addr), note: accepted ? o.note ?? null : null,
      lines: lines.map((l) => { const p = product(l.id); return { id: l.id, name: p?.name ?? l.id, qty: l.qty, price: l.price ?? p?.price ?? 0, mrp: p?.mrp ?? 0, rx: !!p?.rx, sched: p?.sched ?? null, pack: (p as { size?: string } | undefined)?.size ?? "", subs: lane === "new" ? subsFor(l.id) : [] }; }),
      batches: o.batches?.[ph] ?? null, minShelfDays: LIMITS.minShelfDays,
      amount: lines.reduce((s, l) => s + (l.price ?? product(l.id)?.price ?? 0) * l.qty, 0),
      pay: o.pay, rx: hasRx(o, ph), rxPending: !!o.rxPending, rxFile: accepted && hasRx(o, ph) && me.role !== "counter",
      offer: off ? { until: off.until, answer: off.answer ?? null, reason: off.reason ?? null } : null,
      others: (unit?.stops ?? []).filter((x) => x !== ph).map((x) => ({ name: pharmacy(x).name, accepted: o.offers?.[x]?.answer === "accepted" })),
      issue: o.issue ? { kind: o.issue.kind, mine: o.issue.ph === ph, sub: o.issue.sub ? product(o.issue.sub.id)?.name ?? null : null } : null,
      packed: o.packed?.[ph] ?? null, pickupCode: o.packed?.[ph] ? o.pickupCode ?? null : null,
      rider: stage >= 1 ? (o.parcels?.find((p) => p.n === unit?.n)?.rider ?? o.rider ?? null)?.name ?? null : null,
      coldChain: needsCold(o),
    });
  }
  const closed = (await dbGet<string>("tower", `closed:${ph}`)) === dayKey();
  const pause = closed ? await dbGet<{ at: number; reason: string }>("tower", `pause:${ph}`) : null;
  const done = orders.filter((o) => o.lane === "out" || o.lane === "done");
  return {
    now, me: { ...me, roleName: STORE_ROLE_NAME[me.role] }, store: { id: ph, name: pharmacy(ph).name, area: pharmacy(ph).area, closed, pause, outCount: Object.keys(stock.out).length },
    orders: orders.sort((a, b) => a.at - b.at),
    today: {
      offers: orders.filter((o) => o.offer).length, accepted: orders.filter((o) => o.offer?.answer === "accepted").length,
      missed: orders.filter((o) => o.lane === "lost").length, handedOver: done.length,
      cashToCollect: done.filter((o) => o.pay === "cod").reduce((s, o) => s + o.amount, 0),
    },
  };
}

// ------------------------------------------------------------------ pharmacy actions
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
export const DECLINE_REASONS = ["Out of stock", "Too busy right now", "Closing soon", "Can't read the prescription", "Other"];

export async function storeAct(me: StoreUser, b: Record<string, unknown>) {
  const action = clip(b.action, 20);
  const who = { id: `store:${me.id}`, name: `${me.name} · ${pharmacy(me.ph).name}`, role: STORE_ROLE_NAME[me.role] };
  if (action === "open" || action === "close") {
    if (me.role === "counter") throw new HttpError(403, "Only the owner or pharmacist opens and closes the store");
    if (action === "close") await dbSet("tower", `closed:${me.ph}`, dayKey());
    else { await dbDel("tower", `closed:${me.ph}`); await dbDel("tower", `pause:${me.ph}`); }
    await writeLog(who, { action: action === "close" ? "store_closed" : "store_opened", detail: `${pharmacy(me.ph).name} ${action === "close" ? "closed for today" : "open for orders"}` });
    return {};
  }
  if (action === "rx") return { file: await rxFor(me, clip(b.ref, 32), clip(b.orderId, 24)) };
  // Live stock: what this pharmacy has run out of. Anyone at the counter can mark it; the customer app stops offering it.
  if (action === "stock_list") {
    const d = await stockOf(me.ph);
    return { out: Object.entries(d.out).map(([id, e]) => ({ id, name: product(id)?.name ?? id, pack: product(id)?.size ?? "", ...e })).sort((a, b) => b.at - a.at), importedAt: d.importedAt ?? null };
  }
  if (action === "stock_find") {
    const q = clip(b.q, 40).toLowerCase();
    if (q.length < 2) return { items: [] };
    const d = await stockOf(me.ph);
    return { items: PRODUCTS.filter((p) => p.name.toLowerCase().includes(q) || p.comp.toLowerCase().includes(q)).slice(0, 12).map((p) => ({ id: p.id, name: p.name, pack: p.size ?? "", out: !!d.out[p.id] })) };
  }
  if (action === "stock") {
    const id = clip(b.id, 40);
    await setOut(me.ph, id, b.out === true, me.name);
    await writeLog(who, { action: "store_stock", detail: `${product(id)?.name ?? id} marked ${b.out === true ? "out of stock" : "back in stock"}` });
    return {};
  }
  if (action === "stock_file") {
    if (me.role === "counter") throw new HttpError(403, "Only the owner or pharmacist uploads the stock file");
    const r = await importStock(me.ph, typeof b.text === "string" ? b.text.slice(0, 400_000) : "", me.name);
    await writeLog(who, { action: "store_stock", detail: `Stock file: ${r.out} out, ${r.back} back in, ${r.unknownCount} not recognised` });
    return r;
  }

  const ref = clip(b.ref, 32), orderId = clip(b.orderId, 24);
  if (!/^[0-9a-f]{32}$/.test(ref) || !orderId) throw new HttpError(400, "ref and orderId are required");
  const now = Date.now();
  const onDash = (await getSettings()).dashboardStores.includes(me.ph);
  let detail = "", shortItem = "";
  await updateUser(ref, (u) => {
    const orders = (u.data.orders ?? []) as Ord[];
    const o = orders.find((x) => x.id === orderId);
    if (!o || !stopsOf(o).includes(me.ph)) throw new HttpError(404, "This order is not for your pharmacy");
    if (o.status === "cancelled") throw new HttpError(409, "The customer cancelled this order");
    const off = o.offers?.[me.ph];
    const unit = unitsOf(o).find((x) => x.stops.includes(me.ph))!;
    let next: Ord = o;
    if (action === "accept") {
      // The offer may not be recorded yet (timers start on the next check, up to 10 s later): accepting starts it.
      if (!off && !onDash) throw new HttpError(409, "Your pharmacy isn't on the dashboard yet. MedMate will confirm this order by phone.");
      if (unit.stage !== 0) throw new HttpError(409, "This order is already being packed");
      const offer: Off = off ?? { round: Object.keys(o.offers ?? {}).length + 1, sentAt: now, until: now + 60_000 };
      if (offer.answer) throw new HttpError(409, offer.answer === "accepted" ? "Already accepted" : "This offer has passed to another pharmacy");
      if (o.issue) throw new HttpError(409, "The customer is choosing what to do. Wait a moment.");
      next = advance({ ...o, offers: { ...(o.offers ?? {}), [me.ph]: { ...offer, answer: "accepted", at: now, by: me.name } } }, now);
      detail = "Accepted the order";
    } else if (action === "decline") {
      const reason = clip(b.reason, 80);
      if (!DECLINE_REASONS.includes(reason)) throw new HttpError(400, "Choose why you can't take it");
      if (!off || off.answer) throw new HttpError(409, "Nothing to decline");
      next = { ...o, offers: { ...o.offers, [me.ph]: { ...off, answer: "declined", reason, at: now, by: me.name } }, issue: o.issue ?? { kind: "pharmacy", ph: me.ph, at: now } };
      detail = `Declined: ${reason}`;
    } else if (action === "short") {
      const itemId = clip(b.itemId, 40);
      if (unit.stage !== 0) throw new HttpError(409, "Packing has started. Call MedMate to change items now.");
      if (o.parcels?.length) throw new HttpError(409, "For two-parcel orders, call MedMate about a short item");
      if (o.issue) throw new HttpError(409, "The customer is already answering a question on this order");
      const line = linesFor(o, me.ph).find((l) => l.id === itemId);
      if (!line) throw new HttpError(404, "That item isn't yours on this order");
      // Optionally the pharmacist offers the same medicine in another brand. The customer decides; nothing changes without them.
      const subId = clip(b.subId, 40);
      let sub: { id: string; price: number; by: string } | undefined;
      if (subId) {
        const s = substitutes(itemId).find((x) => x.id === subId);
        if (!s) throw new HttpError(400, "That isn't the same medicine (same ingredients, strength and form)");
        if ((product(itemId)?.rx || s.rx) && me.role !== "pharmacist") throw new HttpError(403, "Only the registered pharmacist can offer a substitute for a prescription medicine");
        sub = { id: s.id, price: priceAt(s, pharmacy(me.ph)), by: me.name };
      }
      next = { ...o, issue: { kind: "item", id: itemId, ph: me.ph, at: now, ...(sub ? { sub } : {}) } };
      detail = `Item short: ${product(itemId)?.name ?? itemId}${sub ? ` · offered ${product(sub.id)?.name} at ${sub.price}` : ""}`;
      shortItem = itemId;
    } else if (action === "packed") {
      if (unit.stage !== 1) throw new HttpError(409, "Packing hasn't started for this order");
      if (o.packed?.[me.ph]) throw new HttpError(409, "Already packed");
      const rx = hasRx(o, me.ph);
      if (rx && me.role !== "pharmacist") throw new HttpError(403, "Prescription items must be checked and signed off by the registered pharmacist");
      if (rx && b.rxChecked !== true) throw new HttpError(400, "Confirm you checked the prescription against the items");
      if (rx) {
        // The prescription must still be valid on the day it is dispensed.
        const cur = u.data.rx as { id?: string; status?: string; validUntil?: number } | null | undefined;
        if (o.rxId && cur?.id === o.rxId && cur.status === "verified" && cur.validUntil && cur.validUntil < now) throw new HttpError(409, "The prescription on this order has expired. Call MedMate before packing.");
      }
      const batches = checkBatches(linesFor(o, me.ph), b.batches, now);
      const cold = needsCold(o) ? [...(o.cold ?? []), checkColdPack(b.cold, me.name, now)] : o.cold;
      next = { ...o, packed: { ...(o.packed ?? {}), [me.ph]: { at: now, by: me.name, rxChecked: rx || undefined } }, batches: { ...(o.batches ?? {}), [me.ph]: batches }, ...(cold ? { cold } : {}) };
      detail = `${rx ? "Packed, sealed and prescription checked" : "Packed and sealed"} · batches ${batches.map((x) => `${product(x.id)?.name ?? x.id} ${x.batch} exp ${x.exp}`).join("; ")}${needsCold(o) ? ` · packed at ${cold?.at(-1)?.temp}°C` : ""}`;
    } else throw new HttpError(400, "Unknown action");
    u.data.orders = orders.map((x) => (x === o ? next : x));
  });
  await writeLog(who, { action: `store_${action}`, orderId, detail });
  // Reporting an item short also marks it out here, so the next customer isn't offered it from this pharmacy.
  if (shortItem) await setOut(me.ph, shortItem, true, me.name, "short").catch(() => {});
  return {};
}

/**
 * Checks the batch and expiry recorded for every line at packing: one entry per line (from the pack's barcode or
 * typed), an expiry far enough away (compliance.json "limits.minShelfDays"), and no more packs than the schedule cap.
 */
function checkBatches(lines: { id: string; qty: number }[], raw: unknown, now: number): BatchLine[] {
  const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
  return lines.map((l) => {
    const name = product(l.id)?.name ?? l.id;
    const cap = maxQtyFor(product(l.id)?.sched ?? null, LIMITS);
    if (l.qty > cap) throw new HttpError(409, `${name}: ${l.qty} packs is above the limit of ${cap} for this medicine. Call MedMate before packing.`);
    const e = list.find((x) => x.id === l.id);
    const batch = clip(e?.batch, 20).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9/.-]{0,19}$/.test(batch)) throw new HttpError(400, `Scan or type the batch number for ${name}`);
    const exp = parseExpiry(clip(e?.exp, 10));
    if (!exp) throw new HttpError(400, `Enter the expiry for ${name} as MM/YY`);
    if (expiryEnd(exp) < now + LIMITS.minShelfDays * 864e5) throw new HttpError(409, `${name} (batch ${batch}) expires ${exp}: less than ${LIMITS.minShelfDays} days left. Use a fresher pack.`);
    const gtin = clip(e?.gtin, 14);
    return { id: l.id, qty: l.qty, batch, exp, ...(/^\d{8,14}$/.test(gtin) ? { gtin } : {}) };
  });
}

/** The parcel's temperature at packing (°C, from the cold box display or a probe). Must be within 2–8 °C. */
function checkColdPack(raw: unknown, by: string, now: number): ColdReading {
  const c = (raw ?? {}) as { temp?: unknown; box?: unknown };
  const temp = Number(c.temp);
  if (c.temp === "" || c.temp === undefined || !Number.isFinite(temp)) throw new HttpError(400, "Enter the cold box temperature at packing (°C)");
  if (temp < 2 || temp > 8) throw new HttpError(409, `${temp}°C is outside 2–8°C. Re-pack with a fresh gel pack before sealing.`);
  return { at: now, temp: Math.round(temp * 10) / 10, by, where: "pack", box: clip(c.box, 30) || undefined };
}

/** The prescription for an order this pharmacy accepted, as a data URL. Pharmacists and owners only. */
async function rxFor(me: StoreUser, ref: string, orderId: string) {
  if (me.role === "counter") throw new HttpError(403, "Only the pharmacist or owner can open prescriptions");
  const r = (await orderRows({ userKey: ref })).find((x) => x.id === orderId);
  const o = r?.data as unknown as Ord | undefined;
  if (!o || o.offers?.[me.ph]?.answer !== "accepted") throw new HttpError(403, "Accept the order first");
  const { loadUserByKey } = await import("../user");
  const u = await loadUserByKey(ref);
  const rx = u?.data.rx as { id?: string; fileId?: string; kind?: string; meds?: string[]; status?: string; doctor?: { name?: string; reg?: string } } | null | undefined;
  if (!rx || rx.id !== o.rxId) return { kind: "none" as const };
  if (rx.kind !== "e" && !rx.fileId) return { kind: "none" as const };
  if (rx.kind === "e") return { kind: "e" as const, status: rx.status ?? "pending", doctor: rx.doctor?.name ?? "", reg: rx.doctor?.reg ?? "", meds: (rx.meds ?? []).map((id) => product(id)?.name ?? id) };
  const f = rx.fileId ? await loadRxFile(rx.fileId) : null;
  if (!f) return { kind: "none" as const };
  await writeLog({ id: `store:${me.id}`, name: `${me.name} · ${pharmacy(me.ph).name}`, role: STORE_ROLE_NAME[me.role] }, { action: "store_rx_view", orderId, detail: "Opened the prescription" });
  return { kind: "file" as const, status: rx.status ?? "pending", url: `data:${f.mime};base64,${f.b64}` };
}

export const ALL_STORE_IDS = PHARMACIES.map((p) => p.id);
