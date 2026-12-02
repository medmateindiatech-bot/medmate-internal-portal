import { pharmacy } from "@/lib/data";
import { CASE_KINDS, listCases, listRefunds, type Case, type Refund } from "./cases";
import { concerns, CONCERN_KINDS } from "./compliance";
import { dbGet, dbGetMany, dbKeys, dbList, dbSet, keyOf } from "./db";
import { HttpError } from "./http";
import { notify } from "./notify";
import { km, localityOf, payFor } from "./ops-math";
export { payFor };
import { riderRecords } from "./partners";
import { deadlineOf } from "./tower/rules";
import { loadUser, orderRows, updateUser, usersWhere, type OrderRow } from "./user";
import type { Settings } from "./tower/settings";
import type { Staff } from "./tower/staff";

/**
 * People screens of the tower: every rider (who is working right now, profile, trip history, money, pay runs,
 * complaints about them, their own concerns) and every customer (profile, orders, money, cases, chats, notes).
 *
 * Phone numbers are masked for everyone; shift leads and city managers can reveal one, and that is logged by the route.
 * Customer health details (allergies, blood group, medicines) are never shown in the tower.
 */
const mask = (p: string) => "••••••" + p.slice(-4);
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
type Pt = { lat: number; lng: number };
type Ord = {
  id: string; at: number; phId?: string; stage?: number; stageAt?: number[]; status?: string; total?: number; pay?: string; delivery?: number; eta?: number; speed?: string;
  rider?: { name: string; phone: string }; cash?: { amount: number; at: number; by?: { phone: string; name: string } }; rating?: { stars: number; tags: string[]; at: number };
  failNote?: string; cancelReason?: string; returning?: { back?: number }; deliveredFarM?: number; walletUsed?: number; ret?: { status?: string; amount?: number }; lines?: { id: string; qty: number }[];
  parcels?: { rider?: { name: string; phone: string } }[];
};
type RiderDoc = { name: string; phone: string; onDuty: boolean; since?: number; seen?: number; lat?: number; lng?: number; suspended?: boolean; sos?: { at: number; cleared?: boolean }; deposits?: { at: number; amount: number; by: string }[] };
const pt = (a: unknown): Pt | null => { const x = a as { lat?: unknown; lng?: unknown } | null; return x && typeof x.lat === "number" && typeof x.lng === "number" ? { lat: x.lat, lng: x.lng } : null; };
const riderOf = (o: Ord) => o.rider?.phone ?? o.parcels?.find((p) => p.rider)?.rider?.phone;
const mins = (o: Ord) => (o.stageAt?.[3] ? Math.round((o.stageAt[3] - o.at) / 60000) : null);
/** Minutes the customer was promised (the same promise the tower's "on time" uses); null for a scheduled order. */
const promised = (o: Ord) => { const d = deadlineOf(o as Parameters<typeof deadlineOf>[0], o.phId ? pharmacy(o.phId).eta : 30); return d === null ? null : Math.round((d - o.at) / 60000); };

// ------------------------------------------------------------------ riders
/** Every rider and what they are doing right now. */
export async function riderBoard(settings: Settings) {
  const now = Date.now(), today = Date.parse(`${ymd(now)}T00:00:00+05:30`);
  const docs = new Map((await dbGetMany<RiderDoc>("riders", await dbKeys("riders"))).map((x) => [x.value.phone, x.value]));
  const rows = (await orderRows({ live: true, placedSince: today - 864e5 })).map((r) => r.data as unknown as Ord);
  const recs = await riderRecords();
  const list = recs.map((r) => {
    const d = docs.get(r.phone);
    const mine = rows.filter((o) => riderOf(o) === r.phone && o.status !== "cancelled");
    const out = mine.filter((o) => o.stage === 2), toPickup = mine.filter((o) => o.stage === 1);
    const doneToday = mine.filter((o) => o.stage === 3 && (o.stageAt?.[3] ?? 0) >= today);
    const collected = rows.filter((o) => o.cash?.by?.phone === r.phone).reduce((s, o) => s + (Number(o.cash?.amount) || 0), 0);
    const status = r.status === "suspended" ? "suspended" : out.length ? "delivering" : toPickup.length ? "pickup" : d?.onDuty ? "free" : "off";
    return {
      key: r.phone.slice(-4), name: r.name || "(no name)", phoneMasked: mask(r.phone), status, onDutySince: d?.onDuty ? d.since ?? null : null,
      seenMinAgo: d?.seen ? Math.round((now - d.seen) / 60000) : null, located: typeof d?.lat === "number", sos: d?.sos && !d.sos.cleared ? d.sos.at : null,
      trips: [...out, ...toPickup].map((o) => ({ id: o.id, stage: o.stage, pharmacy: pharmacy(o.phId ?? "").name, cash: o.pay === "cod" ? o.total : 0 })),
      deliveredToday: doneToday.length, earnedToday: doneToday.length * settings.riderPay.perTrip + (settings.riderPay.dailyTarget && doneToday.length >= settings.riderPay.dailyTarget ? settings.riderPay.dailyBonus : 0),
      cashCollectedRecent: collected, alerts: r.alerts.length,
    };
  });
  const order = { delivering: 0, pickup: 1, free: 2, off: 3, suspended: 4 } as const;
  list.sort((a, b) => order[a.status as keyof typeof order] - order[b.status as keyof typeof order] || a.name.localeCompare(b.name));
  return {
    counts: { delivering: list.filter((x) => x.status === "delivering").length, pickup: list.filter((x) => x.status === "pickup").length, free: list.filter((x) => x.status === "free").length, off: list.filter((x) => x.status === "off").length, suspended: list.filter((x) => x.status === "suspended").length, total: list.length },
    riders: list,
  };
}

async function phoneByKey(key: string) {
  const r = (await riderRecords()).find((x) => x.phone.slice(-4) === key || x.phone === key);
  if (!r) throw new HttpError(404, "Rider not found");
  return r;
}

/** Everything about one rider for a period. */
/**
 * Every rider's work between two times (the Riders tab): trips, delivered, cancelled, could not deliver, on time,
 * average minutes, rating and low ratings, km, pay earned, complaints on their orders and open concerns, plus their
 * papers, vehicle and joining date. Keyed like the board (last 4 digits).
 */
export async function riderPerformance(from: number, to: number, settings: Settings) {
  const recs = await riderRecords();
  const rows = (await orderRows({ placedSince: from })).filter((row) => (row.data as unknown as Ord).at < to);
  const cases = await listCases({});
  const open = (await concerns()).filter((c) => c.status === "open");
  return recs.map((r) => {
    const mine = rows.map((row) => ({ row, o: row.data as unknown as Ord })).filter(({ o }) => riderOf(o) === r.phone);
    const delivered = mine.filter(({ o }) => o.stage === 3 && o.status !== "cancelled");
    const withEta = delivered.filter(({ o }) => promised(o) !== null && mins(o) !== null);
    const ratings = delivered.map(({ o }) => o.rating?.stars).filter((x): x is number => !!x);
    const trips = delivered.map(({ row, o }) => { const d = pt(row.addr); return { day: ymd(o.stageAt?.[3] ?? o.at), km: d && o.phId ? Math.round(km(pharmacy(o.phId), d) * 10) / 10 : null }; });
    return {
      key: r.phone.slice(-4), name: r.name || "(no name)", assigned: mine.length, delivered: delivered.length,
      cancelled: mine.filter(({ o }) => o.status === "cancelled").length, failed: mine.filter(({ o }) => !!o.failNote).length,
      onTimePct: withEta.length ? Math.round((withEta.filter(({ o }) => mins(o)! <= promised(o)!).length / withEta.length) * 100) : null,
      avgMin: delivered.length ? Math.round(delivered.reduce((t, { o }) => t + (mins(o) ?? 0), 0) / delivered.length) : null,
      rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null, ratings: ratings.length,
      lowRatings: ratings.filter((x) => x <= 2).length, km: Math.round(trips.reduce((t, x) => t + (x.km ?? 0), 0) * 10) / 10,
      pay: payFor(trips, settings.riderPay).total,
      complaints: cases.filter((c) => c.orderId && c.at >= from && c.at < to && mine.some(({ o }) => o.id === c.orderId)).length,
      concernsOpen: open.filter((c) => c.phone === r.phone).length,
      vehicleNo: r.vehicleNo, joined: r.joined, papers: r.alerts.map((x) => x.text), papersRed: r.alerts.filter((x) => x.level === "red").length,
    };
  });
}

export async function riderProfile(key: string, from: number, to: number, settings: Settings, full: boolean) {
  const r = await phoneByKey(key);
  const doc = await dbGet<RiderDoc>("riders", r.phone);
  const rows = await orderRows({ placedSince: Math.min(from, Date.now() - 90 * 864e5) });
  const mine = rows.map((row) => ({ row, o: row.data as unknown as Ord })).filter(({ o }) => riderOf(o) === r.phone);
  const inRange = mine.filter(({ o }) => o.at >= from && o.at < to);
  const delivered = inRange.filter(({ o }) => o.stage === 3 && o.status !== "cancelled");
  const tripKm = (row: OrderRow, o: Ord) => { const d = pt(row.addr); return d && o.phId ? Math.round(km(pharmacy(o.phId), d) * 10) / 10 : null; };
  const trips = delivered.map(({ row, o }) => ({ day: ymd(o.stageAt?.[3] ?? o.at), km: tripKm(row, o) }));
  const pay = payFor(trips, settings.riderPay);
  const onTime = delivered.filter(({ o }) => promised(o) !== null && mins(o) !== null && mins(o)! <= promised(o)!).length;
  const withEta = delivered.filter(({ o }) => promised(o) !== null && mins(o) !== null).length;
  const ratings = delivered.map(({ o }) => o.rating?.stars).filter((x): x is number => !!x);
  // Cash: all time, so the balance is right whatever period is shown.
  const collectedAll = mine.filter(({ o }) => o.cash?.by?.phone === r.phone).reduce((s, { o }) => s + (Number(o.cash?.amount) || 0), 0);
  const deposits = doc?.deposits ?? [];
  const deposited = deposits.reduce((s, x) => s + x.amount, 0);
  const fees = delivered.reduce((s, { o }) => s + (Number(o.delivery) || 0), 0);
  // Hours on duty from the duty log.
  const events = (await dbGetMany<{ on: boolean; at: number }>("dispatch", await dbList("dispatch", `duty:${r.phone}:`))).map((x) => x.value).sort((a, b) => a.at - b.at);
  const shifts: { start: number; end: number | null }[] = [];
  for (const e of events) { if (e.on) shifts.push({ start: e.at, end: null }); else if (shifts.length && shifts[shifts.length - 1].end === null) shifts[shifts.length - 1].end = e.at; }
  const ms = shifts.reduce((s, x) => s + Math.max(0, Math.min(x.end ?? Date.now(), to) - Math.max(x.start, from)), 0);
  const cases = (await listCases({})).filter((c) => c.orderId && mine.some(({ o }) => o.id === c.orderId));
  const lowRatings = mine.filter(({ o }) => o.rating && o.rating.stars <= 2).map(({ o }) => ({ orderId: o.id, at: o.rating!.at, stars: o.rating!.stars, tags: o.rating!.tags }));
  const pays = (await dbGetMany<PayRun>("partners", await dbList("partners", `pay:${r.phone}:`))).map((x) => x.value).sort((a, b) => b.at - a.at);
  return {
    record: { ...r, phone: undefined, phoneFull: full ? r.phone : undefined },
    live: { onDuty: !!doc?.onDuty, since: doc?.since ?? null, seen: doc?.seen ?? null, suspended: !!doc?.suspended },
    stats: {
      assigned: inRange.length, delivered: delivered.length, cancelled: inRange.filter(({ o }) => o.status === "cancelled").length, failed: inRange.filter(({ o }) => !!o.failNote).length,
      returns: mine.filter(({ o }) => (o.returning?.back ?? 0) >= from && (o.returning?.back ?? 0) < to).length,
      onTimePct: withEta ? Math.round((onTime / withEta) * 100) : null, avgMin: delivered.length ? Math.round(delivered.reduce((s, { o }) => s + (mins(o) ?? 0), 0) / delivered.length) : null,
      rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null, ratings: ratings.length,
      km: Math.round(trips.reduce((s, t) => s + (t.km ?? 0), 0) * 10) / 10, hours: Math.round((ms / 3600e3) * 10) / 10, farDeliveries: delivered.filter(({ o }) => (o.deliveredFarM ?? 0) > settings.ops.farDeliveryM).length,
    },
    money: {
      pay, welfareFee: Math.round(pay.total * settings.riderPay.welfareFeePct) / 100, deliveryFees: fees, margin: fees - pay.total,
      cashCollected: collectedAll, cashDeposited: deposited, cashHeld: Math.max(0, collectedAll - deposited), deposits: [...deposits].reverse().slice(0, 30),
      payRuns: pays, rates: settings.riderPay,
    },
    history: inRange.sort((a, b) => b.o.at - a.o.at).slice(0, 200).map(({ row, o }) => ({
      id: o.id, at: o.at, pharmacy: pharmacy(o.phId ?? "").name, area: (row.addr as { line?: string } | null)?.line?.split(",").slice(-2).join(",").trim() ?? "",
      status: o.status === "cancelled" ? "Cancelled" : o.stage === 3 ? "Delivered" : o.failNote ? "Could not deliver" : ["Placed", "Packing", "On the way"][o.stage ?? 0],
      minutes: mins(o), promised: promised(o), km: tripKm(row, o), cash: o.cash?.by?.phone === r.phone ? o.cash.amount : 0, stars: o.rating?.stars ?? null, note: o.failNote ?? null,
    })),
    complaints: { cases: cases.map((c) => ({ id: c.id, at: c.at, orderId: c.orderId, kind: CASE_KINDS[c.kind], text: c.text, status: c.status })), lowRatings },
    support: (await concerns(r.phone)).map((c) => ({ id: c.id, at: c.at, kind: CONCERN_KINDS[c.kind], text: c.text, status: c.status, dueAt: c.dueAt, reply: c.reply, closedBy: c.closedBy })),
    shifts: shifts.filter((x) => (x.end ?? Date.now()) >= from && x.start < to).reverse().slice(0, 60),
  };
}

export type PayRun = { phone: string; from: string; to: string; trips: number; amount: number; at: number; by: string; ref: string };
/** A city manager records a rider's pay for a period as paid (bank reference). Amount comes from the trips, not typed. */
export async function recordPay(s: Staff, key: string, fromDay: string, toDay: string, ref: unknown, settings: Settings) {
  if (s.role !== "manager") throw new HttpError(403, "Only a city manager records rider pay");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDay) || !/^\d{4}-\d{2}-\d{2}$/.test(toDay) || toDay < fromDay) throw new HttpError(400, "Choose the pay period");
  const utr = clip(ref, 30).toUpperCase();
  if (!/^[A-Z0-9]{8,30}$/.test(utr)) throw new HttpError(400, "Enter the bank reference (UTR)");
  const r = await phoneByKey(key);
  const id = `pay:${r.phone}:${fromDay}`;
  if (await dbGet("partners", id)) throw new HttpError(409, "Pay from this date is already recorded");
  const p = await riderProfile(key, Date.parse(`${fromDay}T00:00:00+05:30`), Date.parse(`${toDay}T00:00:00+05:30`) + 864e5, settings, false);
  if (!p.money.pay.total) throw new HttpError(400, "No pay due for this period");
  const run: PayRun = { phone: r.phone, from: fromDay, to: toDay, trips: p.stats.delivered, amount: p.money.pay.total, at: Date.now(), by: s.name, ref: utr };
  await dbSet("partners", id, run);
  await notify(r.phone, `MedMate: your pay of ₹${run.amount} for ${fromDay} to ${toDay} (${run.trips} trips) has been sent. Bank reference ${utr}.`, "update", undefined, s.name).catch(() => {});
  return run;
}

// ------------------------------------------------------------------ customers
type CustData = { profile?: { name?: string; email?: string; dob?: string; gender?: string }; wallet?: number; addresses?: { label?: string; line?: string; pin?: string }[]; orders?: Ord[]; family?: unknown[]; rx?: unknown; consent?: Record<string, unknown> };
// The account keeps the latest prescription as \`rx\` (one object); older ones are only referenced from orders (\`rxId\`).
const rxCount = (d: CustData) => {
  const ids = new Set((d.orders ?? []).map((o) => (o as { rxId?: string }).rxId).filter(Boolean));
  const cur = d.rx && typeof d.rx === "object" ? (d.rx as { id?: string }).id : undefined;
  if (cur) ids.add(cur);
  return ids.size;
};
const ageOf = (dob?: string) => (dob && /^\d{4}-\d{2}-\d{2}$/.test(dob) ? Math.floor((Date.now() - Date.parse(dob)) / (365.25 * 864e5)) : null);
type Extra = { cases: Case[]; refunds: Refund[]; chats: Map<string, string> };
const addrArea = (line?: string) => { const parts = (line ?? "").split(",").map((x) => x.trim()).filter(Boolean); return parts.length > 2 ? parts[parts.length - 2] : parts[0] ?? ""; };
const summary = (phone: string, createdAt: number, updatedAt: number, d: CustData, x: Extra) => {
  // Same counting as the profile: every order placed (cancelled included); spend is delivered orders only.
  const orders = d.orders ?? [];
  const done = orders.filter((o) => o.stage === 3 && o.status !== "cancelled");
  const spent = done.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const stars = done.map((o) => o.rating?.stars).filter((v): v is number => !!v);
  const fav = (() => { const m = new Map<string, number>(); for (const o of done) if (o.phId) m.set(o.phId, (m.get(o.phId) ?? 0) + 1); const top = [...m.entries()].sort((p, q) => q[1] - p[1])[0]; return top ? pharmacy(top[0]).name : ""; })();
  const cases = x.cases.filter((c) => c.phone === phone), refunds = x.refunds.filter((r) => r.phone === phone);
  const line = d.addresses?.[0]?.line ?? "";
  const area = addrArea(line);
  return {
    key: keyOf(phone).slice(0, 12), name: d.profile?.name || "(no name)", phoneMasked: mask(phone), last4: phone.slice(-4), since: createdAt, lastSeen: updatedAt,
    orders: orders.length, delivered: done.length, cancelled: orders.filter((o) => o.status === "cancelled").length,
    live: orders.filter((o) => o.status !== "cancelled" && (o.stage ?? 0) < 3 && !o.failNote).map((o) => o.id),
    cod: orders.filter((o) => o.pay === "cod").length, spent, avgOrder: done.length ? Math.round(spent / done.length) : 0,
    firstOrder: orders.length ? Math.min(...orders.map((o) => o.at)) : null, lastOrder: Math.max(0, ...orders.map((o) => o.at)) || null,
    rating: stars.length ? Math.round((stars.reduce((p, q) => p + q, 0) / stars.length) * 10) / 10 : null, lowRatings: stars.filter((v) => v <= 2).length,
    returns: orders.filter((o) => o.ret?.status).length, usualPharmacy: fav,
    casesOpen: cases.filter((c) => c.status === "open").length, casesOverdue: cases.filter((c) => c.status === "open" && c.dueAt < Date.now()).length, cases: cases.length,
    refunds: refunds.length, refunded: refunds.filter((r) => r.status === "paid").reduce((t, r) => t + r.amount, 0), refundsToPay: refunds.filter((r) => r.status === "to_pay").length,
    wallet: d.wallet ?? 0, prescriptions: rxCount(d), family: Array.isArray(d.family) ? d.family.length : 0, addresses: d.addresses?.length ?? 0,
    area: line.split(",").slice(-2).join(",").trim(), locality: area ? localityOf(area) : "", pin: d.addresses?.[0]?.pin || line.match(/\b\d{6}\b/)?.[0] || "",
    chat: x.chats.get(phone) ?? null, named: !!d.profile?.name, email: !!d.profile?.email,
  };
};
/** Every customer with what the tower needs to sort and filter them; a search (name, mobile digits, order number) narrows it. */
export async function customerList(q: string) {
  const term = q.trim().toLowerCase(), digits = term.replace(/\D/g, "");
  const all = await usersWhere("true");
  const hit = all.filter((u) => {
    if (!term) return true;
    const d = u.data as CustData;
    if (digits.length >= 4 && u.phone.includes(digits)) return true;
    if ((d.profile?.name ?? "").toLowerCase().includes(term)) return true;
    return (d.orders ?? []).some((o) => o.id.toLowerCase() === term || o.id.toLowerCase() === `nm-${term}`);
  });
  const x: Extra = {
    cases: await listCases({}), refunds: await listRefunds({}),
    chats: new Map((await dbGetMany<{ phone: string; status: string }>("chats", await dbList("chats", "t:"))).map((c) => [c.value.phone, c.value.status])),
  };
  const rows = hit.map((u) => summary(u.phone, u.createdAt, u.updatedAt, u.data as CustData, x)).sort((a, b) => (b.lastOrder ?? b.since) - (a.lastOrder ?? a.since));
  return { total: all.length, items: rows.slice(0, 2000), more: Math.max(0, rows.length - 2000) };
}
async function phoneOfCustomer(key: string) {
  const u = (await usersWhere("true")).find((x) => keyOf(x.phone).startsWith(key) && key.length >= 8);
  if (!u) throw new HttpError(404, "Customer not found");
  return u.phone;
}
export async function customerProfile(key: string, full: boolean) {
  const phone = await phoneOfCustomer(key);
  const u = await loadUser(phone);
  if (!u) throw new HttpError(404, "Customer not found");
  const d = u.data as CustData;
  const orders = [...(d.orders ?? [])].sort((a, b) => b.at - a.at);
  const done = orders.filter((o) => o.stage === 3 && o.status !== "cancelled");
  const refunds = (await listRefunds({})).filter((r) => r.phone === phone);
  const cases = (await listCases({})).filter((c) => c.phone === phone);
  const notes = (await dbGetMany<{ at: number; by: string; text: string }>("cases", await dbList("cases", `cnote:${keyOf(phone)}:`))).map((x) => x.value).sort((a, b) => b.at - a.at);
  const chat = await dbGet<{ msgs: unknown[]; status: string; lastAt: number }>("chats", `t:${phone}`);
  const ratings = done.map((o) => o.rating?.stars).filter((x): x is number => !!x);
  return {
    key, phoneMasked: mask(phone), phoneFull: full ? phone : undefined, since: u.createdAt, lastSeen: u.updatedAt,
    profile: { name: d.profile?.name || "", email: d.profile?.email ? d.profile.email.replace(/^(.).*(@.*)$/, "$1•••$2") : "", age: ageOf(d.profile?.dob), gender: d.profile?.gender || "" },
    addresses: (d.addresses ?? []).map((a) => ({ label: a.label ?? "", area: a.line?.split(",").slice(-2).join(",").trim() ?? "", pin: a.pin ?? "" })),
    family: Array.isArray(d.family) ? d.family.length : 0, prescriptions: rxCount(d),
    stats: {
      orders: orders.length, delivered: done.length, cancelled: orders.filter((o) => o.status === "cancelled").length, spent: done.reduce((s, o) => s + (Number(o.total) || 0), 0),
      avgOrder: done.length ? Math.round(done.reduce((s, o) => s + (Number(o.total) || 0), 0) / done.length) : 0, cod: orders.filter((o) => o.pay === "cod").length,
      rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
      favouritePharmacy: (() => { const m = new Map<string, number>(); for (const o of done) if (o.phId) m.set(o.phId, (m.get(o.phId) ?? 0) + 1); const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0]; return top ? pharmacy(top[0]).name : null; })(),
    },
    wallet: d.wallet ?? 0,
    orders: orders.slice(0, 100).map((o) => ({ id: o.id, at: o.at, pharmacy: pharmacy(o.phId ?? "").name, total: o.total ?? 0, pay: o.pay, items: (o.lines ?? []).reduce((s, l) => s + l.qty, 0), status: o.status === "cancelled" ? "Cancelled" : ["Placed", "Packing", "On the way", "Delivered"][o.stage ?? 0], stars: o.rating?.stars ?? null, ret: o.ret?.status ?? null, rider: o.rider?.name ?? null })),
    refunds: refunds.map((r) => ({ id: r.id, at: r.at, amount: r.amount, method: r.method, status: r.status, orderId: r.orderId, rule: r.rule })),
    cases: cases.map((c) => ({ id: c.id, at: c.at, kind: CASE_KINDS[c.kind], orderId: c.orderId, status: c.status, text: c.text })),
    notes, chat: chat ? { status: chat.status, lastAt: chat.lastAt, count: chat.msgs.length } : null,
    consent: Object.fromEntries(Object.entries(d.consent ?? {}).filter(([, v]) => typeof v === "boolean")),
  };
}
export async function customerNote(s: Staff, key: string, text: unknown) {
  if (s.role === "support") throw new HttpError(403, "Support is view only");
  const phone = await phoneOfCustomer(key);
  const t = clip(text, 500);
  if (t.length < 2) throw new HttpError(400, "Write a note");
  await dbSet("cases", `cnote:${keyOf(phone)}:${Date.now().toString(36)}`, { at: Date.now(), by: s.name, text: t });
}
/** Goodwill MedMate Money, within the person's credit limit (Settings). The customer is told. */
export async function walletCredit(s: Staff, key: string, amount: unknown, reason: unknown, settings: Settings) {
  if (s.role === "support") throw new HttpError(403, "Support is view only");
  const phone = await phoneOfCustomer(key);
  const a = Math.round(Number(amount)), why = clip(reason, 200);
  if (!(a >= 1)) throw new HttpError(400, "Enter an amount");
  if (a > settings.creditLimit[s.role as "agent" | "lead" | "manager"]) throw new HttpError(403, `Your limit is ₹${settings.creditLimit[s.role as "agent" | "lead" | "manager"]}. Ask a shift lead or city manager.`);
  if (why.length < 5) throw new HttpError(400, "Say why");
  await updateUser(keyOf(phone), (u) => { u.data.wallet = (typeof u.data.wallet === "number" ? u.data.wallet : 0) + a; });
  await dbSet("cases", `cnote:${keyOf(phone)}:${Date.now().toString(36)}`, { at: Date.now(), by: s.name, text: `Added ₹${a} MedMate Money: ${why}` });
  await notify(phone, `MedMate: we've added ₹${a} to your MedMate Money. ${why}`, "refund", undefined, s.name).catch(() => {});
  return { phone, amount: a };
}
