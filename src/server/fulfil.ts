import { timingSafeEqual } from "crypto";
import { dbGet, dbKeys, dbSet, keyOf } from "./db";
import { HttpError } from "./http";
import { loadUser, loadUserByKey, orderRows, saveUser, updateUser, type UserDoc } from "./user";
import { needsCold, product } from "@/lib/data";
import { coldBreaches } from "./tower/rules";
import { noteRiderPosition, offeredTo, type Dispatch } from "./dispatch";

/**
 * Fulfilment after the pharmacy: the rider app (trips, pickup, live location, delivery code, cash), returns and
 * replacements after delivery, and ratings. Everything is written to the customer's own order record, so the
 * customer app, the rider app and the MedMate desk all see the same thing.
 */

type Rider = { name: string; phone: string };
export type OrderReturn = {
  id: string; at: number; items: { id: string; qty: number }[]; reason: ReturnReason; note?: string; want: "refund" | "replace";
  status: "reported" | "refunded" | "replacing" | "replaced" | "declined";
  amount?: number; refundTo?: "wallet" | "original"; pickup?: boolean; pickedAt?: number; pickedBy?: Rider; decidedAt?: number; decision?: string;
};
export const RETURN_REASONS = ["wrong", "damaged", "missing", "expired"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
type Line = { id: string; qty: number; price?: number };
type Ord = Record<string, unknown> & {
  id: string; at: number; stage?: number; stageAt?: number[]; status?: string; parcels?: unknown[]; rider?: Rider; code?: string;
  pay?: string; total?: number; lines?: Line[]; dest?: string; phId?: string; via?: string; delayed?: boolean; ret?: OrderReturn; rating?: unknown; cash?: { amount: number; at: number; by: Rider };
  walletUsed?: number; coldChain?: boolean; offers?: Record<string, { answer?: string }>; packed?: Record<string, unknown>; pickupCode?: string;
  otpFails?: number; otpLocked?: boolean; unreachable?: { at: number; calls?: number }; returning?: { at: number; by: string; reason?: string }; coldCleared?: { at: number; by: string; why: string; decision: "deliver" | "return" }; cold?: { at: number; temp: number; where: string; by?: string }[]; sos?: { at: number; by: string; lat?: number; lng?: number; cleared?: boolean };
  cancelledAt?: number; cancelledBy?: string; cancelReason?: string; dispatch?: Dispatch;
};

/** Days after delivery when a problem can still be reported. */
export const RETURN_DAYS = 2;

// ------------------------------------------------------------------ riders
/**
 * The signed-in rider: their own account (RIDER_STAFF, riderauth.ts), or, where still allowed, the old shared key
 * (RIDER_SECRET in `x-rider-key`, locally a fixed value works) with a typed name and phone.
 */
export async function requireRider(req: Request): Promise<Rider> {
  const r = await signedInRider(req);
  // A rider a city manager suspended can't take or work trips; they see the reason (Karnataka gig workers law).
  const { suspension } = await import("./partners");
  const why = await suspension(r.phone);
  if (why) throw new HttpError(403, `Your MedMate rider account is suspended: ${why} You can call MedMate ops about it.`);
  return r;
}

async function signedInRider(req: Request): Promise<Rider> {
  const { currentRider, riderKeyAllowed } = await import("./riderauth");
  const acct = await currentRider();
  if (acct) return { name: acct.name, phone: acct.phone };
  if (!riderKeyAllowed() || !req.headers.get("x-rider-key")) throw new HttpError(401, "Sign in with your rider ID and PIN");
  const want = process.env.RIDER_SECRET || (process.env.NETLIFY || process.env.NODE_ENV === "production" ? "" : "medmate-rider-dev");
  const got = req.headers.get("x-rider-key") ?? "";
  if (!want || want.length < 8) throw new HttpError(503, "Rider sign-in is not set up on this deployment (RIDER_SECRET)");
  const a = Buffer.from(want), b = Buffer.from(got);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "Wrong rider key");
  const name = (req.headers.get("x-rider-name") ?? "").trim().slice(0, 60);
  const phone = (req.headers.get("x-rider-phone") ?? "").replace(/\D/g, "").slice(-10);
  if (!name || phone.length !== 10) throw new HttpError(400, "Your name and 10-digit phone are needed");
  return { name, phone };
}

/** Live orders and any placed in the last 30 days (delivered ones for returns and the desk), from the orders table. */
async function allOrders() {
  return (await orderRows({ live: true, placedSince: Date.now() - 30 * 864e5 })).map((r) => ({ key: r.user_key, phone: r.phone, addr: (r.addr as Record<string, unknown> | null) ?? null, o: r.data as Ord }));
}
const mine = (o: Ord, r: Rider) => o.rider?.phone === r.phone;

/** A rider's own record: duty status, last position, SOS, and cash handed in to MedMate. Key: the rider's phone. */
export type RiderDoc = { name: string; phone: string; onDuty: boolean; since?: number; seen?: number; lat?: number; lng?: number; sos?: { at: number; lat?: number; lng?: number; cleared?: boolean }; deposits?: { at: number; amount: number; by: string }[] };
export const loadRider = (phone: string) => dbGet<RiderDoc>("riders", phone);

/** Cash this rider collected in the last 30 days, less what they handed in. */
export async function cashHeld(phone: string, doc?: RiderDoc | null) {
  const d = doc === undefined ? await loadRider(phone) : doc;
  let collected = 0;
  for (const { o } of await allOrders()) if (o.cash && o.cash.by?.phone === phone) collected += Number(o.cash.amount) || 0;
  const deposited = (d?.deposits ?? []).reduce((s, x) => s + x.amount, 0);
  return Math.max(0, collected - deposited);
}

/**
 * Trips a rider can take or is on: packed orders without a rider (only while on duty; no cash orders once the rider
 * holds more cash than the limit), their own active trips, return pickups, and parcels going back to a pharmacy.
 */
export async function riderTrips(r: Rider) {
  const trips: Record<string, unknown>[] = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const doc = await loadRider(r.phone);
  const { getSettings } = await import("./tower/settings");
  const settings = await getSettings();
  const held = await cashHeld(r.phone, doc);
  const overCash = held > settings.riderCashLimit;
  const summary = { delivered: 0, cash: held, cashLimit: settings.riderCashLimit, onDuty: !!doc?.onDuty, since: doc?.since ?? null, sos: doc?.sos && !doc.sos.cleared ? doc.sos : null, coldLimit: settings.timers.coldLimit, unreachableWait: settings.timers.unreachableWait };
  for (const { key, phone, addr, o } of await allOrders()) {
    if ((o.stage ?? 0) === 3 && mine(o, r) && (o.stageAt?.[3] ?? 0) >= today.getTime()) summary.delivered += 1;
    if (o.status === "cancelled" || o.parcels?.length) continue;
    const a = addr;
    // Offers show only the area; the full address and phone appear once the rider has the trip.
    const round = (v: unknown) => (typeof v === "number" ? Math.round(v * 100) / 100 : undefined); // about 1 km
    const area = a ? { pin: a.pin, area: String(a.line ?? "").split(",").slice(-2).join(",").trim(), lat: round(a.lat), lng: round(a.lng) } : null;
    // `ref` identifies the customer's account without revealing their number.
    const cold = needsCold(o);
    const base = {
      ref: key, phone, id: o.id, at: o.at, phId: o.phId, via: o.via, pay: o.pay, total: o.total, items: (o.lines ?? []).reduce((n, l) => n + l.qty, 0), address: a, delayed: !!o.delayed,
      cold, pickedAt: o.stageAt?.[2] ?? null, rx: o.lines?.some((l) => product(l.id)?.rx) ?? false,
      // With the pharmacy dashboard, the parcel is ready only once the pharmacy has packed and sealed it.
      ready: !o.offers || [o.phId ?? "", ...(o.via ? o.via.split(",") : [])].every((ph) => !!o.packed?.[ph]),
      needsPickupCode: !!o.pickupCode && !!o.offers, otpFails: o.otpFails ?? 0, otpLocked: !!o.otpLocked, coldHeld: coldBreaches(o).length > 0,
      unreachable: o.unreachable ?? null, returning: o.returning ?? null, sos: o.sos && !o.sos.cleared ? o.sos : null,
    };
    const st = o.stage ?? 0;
    const collect = o.pay === "cod" ? Number(o.total) || 0 : 0;
    if (st === 1 && !o.rider) { if (summary.onDuty && !(overCash && collect > 0) && offeredTo(o, r.phone)) trips.push({ ...base, phone: null, address: area, kind: "offer", collect }); }
    else if (st === 1 && mine(o, r)) trips.push({ ...base, kind: "pickup", collect });
    else if (st === 2 && mine(o, r) && o.returning) trips.push({ ...base, kind: "goback", collect: 0 });
    else if (st === 2 && mine(o, r)) trips.push({ ...base, kind: "deliver", collect });
    else if (o.ret && o.ret.pickup && !o.ret.pickedAt && (o.ret.status === "refunded" || o.ret.status === "replacing")) trips.push({ ...base, kind: "return", items: o.ret.items.reduce((n, l) => n + l.qty, 0), reason: o.ret.reason });
  }
  return { trips: trips.sort((x, y) => Number(x.at) - Number(y.at)), summary: { ...summary, overCash } };
}

export type RiderAction = "accept" | "pickup" | "deliver" | "fail" | "return" | "loc" | "duty" | "sos" | "unreachable" | "returned";

/** Rider actions that are about the rider, not one order: going on or off duty, and SOS without a trip. */
async function riderSelf(r: Rider, d: { action: RiderAction; on?: boolean; lat?: number; lng?: number }) {
  const now = Date.now();
  const doc: RiderDoc = (await loadRider(r.phone)) ?? { name: r.name, phone: r.phone, onDuty: false };
  doc.name = r.name; doc.seen = now;
  if (typeof d.lat === "number" && typeof d.lng === "number") { doc.lat = d.lat; doc.lng = d.lng; }
  if (d.action === "duty") {
    if (doc.onDuty !== !!d.on) { const { logDuty } = await import("./partners"); await logDuty(r.phone, !!d.on); }
    doc.onDuty = !!d.on; doc.since = now;
  }
  if (d.action === "sos") doc.sos = { at: now, lat: d.lat, lng: d.lng };
  await dbSet("riders", r.phone, doc);
  return doc;
}

export async function riderAct(r: Rider, d: { ref: string; orderId: string; action: RiderAction; code?: string; lat?: number; lng?: number; reason?: string; cash?: boolean; on?: boolean; temp?: number }) {
  if (d.action === "duty") { await riderSelf(r, d); return; }
  if (d.action === "sos") {
    await riderSelf(r, d);
    // Also mark every trip the rider is on, so the control tower shows it against the order and customer.
    for (const { key, o } of await allOrders()) {
      if (!mine(o, r) || o.status === "cancelled" || (o.stage ?? 0) >= 3) continue;
      await updateUser(key, (u) => {
        const orders = (u.data.orders ?? []) as Ord[];
        u.data.orders = orders.map((x) => (x.id === o.id ? { ...x, sos: { at: Date.now(), by: r.name, lat: d.lat, lng: d.lng } } : x));
      }).catch(() => {});
    }
    return;
  }
  const u = /^[0-9a-f]{32}$/.test(d.ref) ? await loadUserByKey(d.ref) : null;
  const orders = (Array.isArray(u?.data.orders) ? u!.data.orders : []) as Ord[];
  const o = orders.find((x) => x.id === d.orderId);
  if (!u || !o) throw new HttpError(404, "Order not found");
  if (o.status === "cancelled") throw new HttpError(409, "The customer cancelled this order");
  const st = o.stage ?? 0;
  const now = Date.now();
  if (d.action === "loc") {
    if (st !== 2 || !mine(o, r)) throw new HttpError(409, "Location is shared only while you are delivering this order");
    if (typeof d.lat !== "number" || typeof d.lng !== "number" || Math.abs(d.lat) > 90 || Math.abs(d.lng) > 180) throw new HttpError(400, "Bad location");
    await dbSet("riderloc", o.id, { lat: d.lat, lng: d.lng, at: now });
    await noteRiderPosition(r.phone, d.lat, d.lng).catch(() => {});
    return;
  }
  let next: Ord;
  let after: (() => never) | null = null;
  if (d.action === "accept") {
    if (st !== 1) throw new HttpError(409, "Only packed orders can be accepted");
    if (o.rider && !mine(o, r)) throw new HttpError(409, "Another rider already took this trip");
    if (!o.rider && !offeredTo(o, r.phone)) throw new HttpError(409, "This trip is offered to another rider right now");
    const doc = await loadRider(r.phone);
    if (!doc?.onDuty) throw new HttpError(409, "Go on duty first");
    const { getSettings } = await import("./tower/settings");
    if (o.pay === "cod" && (await cashHeld(r.phone, doc)) > (await getSettings()).riderCashLimit) throw new HttpError(409, "You're holding more cash than the limit. Deposit it before taking cash orders.");
    next = { ...o, rider: r, delayed: undefined };
  } else if (d.action === "pickup") {
    if (st !== 1 || !mine(o, r)) throw new HttpError(409, "Accept the trip first");
    const stops = [o.phId ?? "", ...(o.via ? o.via.split(",") : [])];
    if (o.offers && !stops.every((ph) => o.packed?.[ph])) throw new HttpError(409, "The pharmacy hasn't sealed the parcel yet. Wait at the counter.");
    if (o.offers && o.pickupCode && (d.code ?? "").trim() !== o.pickupCode) throw new HttpError(400, "That pickup code is not right. Ask the pharmacy to read it from their screen.");
    const stageAt = [...(o.stageAt ?? [o.at])]; stageAt[2] = now;
    next = { ...o, stage: 2, stageAt };
  } else if (d.action === "deliver") {
    if (st !== 2 || !mine(o, r)) throw new HttpError(409, "Pick the order up first");
    if (o.returning) throw new HttpError(409, "MedMate asked you to take this back to the pharmacy");
    if (o.otpLocked) throw new HttpError(423, "Delivery code locked after too many wrong tries. Call MedMate before handing over.");
    if (coldBreaches(o).length) throw new HttpError(423, "The cold box read outside 2–8°C. Keep the parcel sealed and don't hand over until MedMate tells you what to do.");
    if (o.code && (d.code ?? "").trim() !== o.code) {
      // Count wrong codes; after too many, lock the hand-over until MedMate checks who is at the door (spec E12).
      const { getSettings } = await import("./tower/settings");
      const max = (await getSettings()).timers.otpMaxTries;
      const fails = (o.otpFails ?? 0) + 1;
      next = { ...o, otpFails: fails, otpLocked: fails >= max || undefined };
      const msg = fails >= max ? "Wrong code again. Hand-over is locked: call MedMate now." : `That delivery code is not right (${max - fails} ${max - fails === 1 ? "try" : "tries"} left). Ask the customer to read it from their app.`;
      after = () => { throw new HttpError(400, msg); };
    } else if (needsCold(o) && !Number.isFinite(d.temp)) {
      throw new HttpError(400, "Read the cold box thermometer and enter the temperature before handing over");
    } else if (needsCold(o) && (d.temp! < 2 || d.temp! > 8)) {
      // Outside 2–8 °C: record it (the tower sees E17 at once) and stop the hand-over.
      next = { ...o, cold: [...(o.cold ?? []), { at: now, temp: Math.round(d.temp! * 10) / 10, by: r.name, where: "delivery" }] };
      after = () => { throw new HttpError(409, `The box reads ${d.temp}°C, outside 2–8°C. Don't hand it over: call MedMate now.`); };
    } else {
      if (o.pay === "cod" && !d.cash) throw new HttpError(400, "Confirm the cash you collected");
      const stageAt = [...(o.stageAt ?? [o.at])]; stageAt[3] = now;
      const cold = needsCold(o) ? { cold: [...(o.cold ?? []), { at: now, temp: Math.round(d.temp! * 10) / 10, by: r.name, where: "delivery" }] } : {};
      // Where the rider was when they marked it delivered, against the address (for the tower's fraud checks).
      const loc = await dbGet<{ lat: number; lng: number; at: number }>("riderloc", o.id);
      const addr = (Array.isArray(u.data.addresses) ? (u.data.addresses as { id?: string; lat?: number; lng?: number }[]) : []).find((a) => a.id === o.dest);
      const { km } = await import("./dispatch");
      const far = loc && now - loc.at < 3 * 60_000 && typeof addr?.lat === "number" && typeof addr?.lng === "number" ? Math.round(km(loc, { lat: addr.lat, lng: addr.lng! }) * 1000) : undefined;
      next = { ...o, ...cold, stage: 3, stageAt, delayed: undefined, unreachable: undefined, cash: o.pay === "cod" ? { amount: Number(o.total) || 0, at: now, by: r } : undefined, ...(far !== undefined ? { deliveredFarM: far } : {}) };
    }
  } else if (d.action === "unreachable") {
    if (st !== 2 || !mine(o, r)) throw new HttpError(409, "Only while delivering");
    next = { ...o, unreachable: o.unreachable ?? { at: now, calls: 2 } };
  } else if (d.action === "fail") {
    if (st !== 2 || !mine(o, r)) throw new HttpError(409, "Only while delivering");
    next = { ...o, delayed: true, failNote: (d.reason ?? "").slice(0, 120) || "Rider could not complete the delivery" };
  } else if (d.action === "returned") {
    if (st !== 2 || !mine(o, r) || !o.returning) throw new HttpError(409, "Nothing to take back");
    // Back at the pharmacy: the order ends, the customer isn't charged, and MedMate Money they used goes back.
    u.data.wallet = Math.max(0, (typeof u.data.wallet === "number" ? u.data.wallet : 0) + (o.walletUsed ?? 0) - 15);
    next = { ...o, status: "cancelled", cancelledAt: now, cancelledBy: "medmate", cancelReason: o.returning.reason ?? "Customer not reachable", returning: { ...o.returning, back: now } as Ord["returning"] };
  } else if (d.action === "return") {
    if (!o.ret || !o.ret.pickup || o.ret.pickedAt) throw new HttpError(409, "No return to collect");
    next = { ...o, ret: { ...o.ret, pickedAt: now, pickedBy: r } };
  } else throw new HttpError(400, "Unknown action");
  u.data.orders = orders.map((x) => (x.id === o.id ? next : x));
  u.rev += 1; u.updatedAt = now;
  await saveUser(u);
  if (after) after();
  // Tell the customer outside the app (WhatsApp or SMS; test mode until a provider is set up).
  const { notify } = await import("./notify");
  if (d.action === "pickup") await notify(u.phone, `MedMate: your order ${o.id} is on the way with ${r.name}.${o.code ? ` Share delivery code ${o.code} only when you have the parcel.` : ""}`, "on_the_way", o.id);
  if (d.action === "deliver" && (next.stage ?? 0) === 3) await notify(u.phone, `MedMate: order ${o.id} was delivered. Something wrong? Reply or call us within 2 days.`, "delivered", o.id);
}

/** The rider's last shared position for one of the customer's orders, if fresh (under 2 minutes). */
export async function riderLocation(phone: string, orderId: string) {
  const u = await loadUser(phone);
  const o = ((Array.isArray(u?.data.orders) ? u!.data.orders : []) as Ord[]).find((x) => x.id === orderId);
  if (!o || o.stage !== 2) return null;
  const loc = await dbGet<{ lat: number; lng: number; at: number }>("riderloc", orderId);
  return loc && Date.now() - loc.at < 120_000 ? loc : null;
}

// ------------------------------------------------------------------ returns and ratings (customer)
async function editOrder(phone: string, orderId: string, fn: (o: Ord, u: UserDoc) => Ord) {
  const u = await loadUser(phone);
  const orders = (Array.isArray(u?.data.orders) ? u!.data.orders : []) as Ord[];
  const o = orders.find((x) => x.id === orderId);
  if (!u || !o) throw new HttpError(404, "Order not found");
  const next = fn(o, u);
  u.data.orders = orders.map((x) => (x.id === orderId ? next : x));
  u.rev += 1; u.updatedAt = Date.now();
  await saveUser(u);
  return next;
}

export async function requestReturn(phone: string, d: { orderId: string; items: { id: string; qty: number }[]; reason: string; want: string; note?: string }) {
  if (!RETURN_REASONS.includes(d.reason as ReturnReason)) throw new HttpError(400, "Choose what went wrong");
  if (d.want !== "refund" && d.want !== "replace") throw new HttpError(400, "Choose a refund or a replacement");
  return editOrder(phone, d.orderId, (o) => {
    if ((o.stage ?? 0) !== 3) throw new HttpError(409, "You can report a problem once the order is delivered");
    const deliveredAt = o.stageAt?.[3] ?? o.at;
    if (Date.now() - deliveredAt > RETURN_DAYS * 864e5) throw new HttpError(409, `Problems can be reported within ${RETURN_DAYS} days of delivery. Please contact support.`);
    if (o.ret && o.ret.status !== "declined") throw new HttpError(409, "A problem is already reported for this order");
    const items = d.items.map((x) => {
      const l = (o.lines ?? []).find((y) => y.id === x.id);
      if (!l) throw new HttpError(400, "Item not in this order");
      return { id: l.id, qty: Math.max(1, Math.min(l.qty, Math.round(x.qty))) };
    });
    if (!items.length) throw new HttpError(400, "Choose the item with the problem");
    const ret: OrderReturn = { id: `R-${Date.now().toString(36).toUpperCase()}`, at: Date.now(), items, reason: d.reason as ReturnReason, want: d.want as "refund" | "replace", note: (d.note ?? "").slice(0, 300) || undefined, status: "reported" };
    return { ...o, ret };
  });
}

export async function rateOrder(phone: string, d: { orderId: string; stars: number; tags: string[] }) {
  const stars = Math.round(d.stars);
  if (stars < 1 || stars > 5) throw new HttpError(400, "Choose 1 to 5 stars");
  return editOrder(phone, d.orderId, (o) => {
    if ((o.stage ?? 0) !== 3) throw new HttpError(409, "Rate once the order is delivered");
    return { ...o, rating: { stars, tags: d.tags.filter((t) => typeof t === "string").slice(0, 6).map((t) => t.slice(0, 30)), at: Date.now() } };
  }).then(async (res) => {
    // One or two stars opens a support case for the tower to call the customer.
    if (stars <= 2) { const { caseFromRating } = await import("./cases"); await caseFromRating(phone, d.orderId, stars, d.tags).catch(() => {}); }
    return res;
  });
}

// ------------------------------------------------------------------ desk
/** Orders delivered in the last 14 days, newest first, with their ratings, returns and cash collected. */
export async function recentDelivered() {
  const since = Date.now() - 14 * 864e5;
  return (await allOrders())
    .filter(({ o }) => (o.stage ?? 0) === 3 && (o.stageAt?.[3] ?? o.at) > since)
    .map(({ phone, o }) => ({ phone, order: o }))
    .sort((a, b) => (b.order.stageAt?.[3] ?? b.order.at) - (a.order.stageAt?.[3] ?? a.order.at));
}

/** Returns waiting for a decision, oldest first. */
export async function openReturns() {
  return (await allOrders()).filter(({ o }) => o.ret && (o.ret.status === "reported" || o.ret.status === "replacing")).map(({ phone, o }) => ({ phone, order: o })).sort((a, b) => a.order.ret!.at - b.order.ret!.at);
}

export async function decideReturn(d: { phone: string; orderId: string; decision: "approve" | "decline" | "replaced"; amount?: number; pickup?: boolean; note?: string }) {
  return editOrder(d.phone, d.orderId, (o, u) => {
    const r = o.ret;
    if (!r) throw new HttpError(404, "No return on this order");
    const now = Date.now();
    if (d.decision === "replaced") {
      if (r.status !== "replacing") throw new HttpError(409, "Not waiting for a replacement");
      return { ...o, ret: { ...r, status: "replaced", decidedAt: now } };
    }
    if (r.status !== "reported") throw new HttpError(409, "Already decided");
    if (d.decision === "decline") {
      if (!d.note) throw new HttpError(400, "Tell the customer why");
      return { ...o, ret: { ...r, status: "declined", decision: d.note.slice(0, 300), decidedAt: now } };
    }
    if (r.want === "replace") return { ...o, ret: { ...r, status: "replacing", pickup: !!d.pickup, decision: (d.note ?? "").slice(0, 300) || undefined, decidedAt: now } };
    const price = (id: string) => (o.lines ?? []).find((l) => l.id === id)?.price ?? 0;
    const due = r.items.reduce((s, it) => s + price(it.id) * it.qty, 0);
    const amount = Math.max(0, Math.min(Number(o.total) || 0, Math.round(d.amount ?? due)));
    // Cash orders are refunded as MedMate Money (no bank details needed); paid orders go back to the original method.
    const refundTo = o.pay === "cod" ? "wallet" : "original";
    if (refundTo === "wallet") u.data.wallet = (typeof u.data.wallet === "number" ? u.data.wallet : 0) + amount;
    return { ...o, ret: { ...r, status: "refunded", amount, refundTo, pickup: !!d.pickup, decision: (d.note ?? "").slice(0, 300) || undefined, decidedAt: now } };
  });
}
