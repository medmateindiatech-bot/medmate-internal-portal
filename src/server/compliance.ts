import { randomBytes } from "crypto";
import { dbAdd, dbGet, dbGetMany, dbList, dbSet, keyOf } from "./db";
import { HttpError } from "./http";
import { sql } from "./pg";
import { orderRows, updateUser } from "./user";
import type { H1Entry } from "./register";
import { pharmacy, product } from "@/lib/data";

/**
 * Tier 1 compliance records, kept in the "compliance" bucket, apart from customer accounts:
 *
 *   h1:<day>:<order>:<ph>      Schedule H1 register (written by register.ts)
 *   rxsha:<hash>               which accounts used a prescription file (written by rx.ts)
 *   consent:<account>          history of a customer's consent choices (DPDP Act: proof of consent)
 *   prq:<account>:<stamp>      privacy requests and complaints from customers (DPDP: access, correction, erasure, grievance)
 *   breach:<stamp>             personal data breaches (DPDP Rules: report to the Board within 72 hours)
 *   rcon:<stamp>               concerns raised by riders (Karnataka platform gig workers law: grievance redressal)
 */

const stamp = () => Date.now().toString(36).padStart(9, "0") + randomBytes(3).toString("hex");
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const tail = (phone: string) => `+91 ••••••${phone.slice(-4)}`;
const DAY = 864e5;

// ------------------------------------------------------------------ Schedule H1 register
export async function h1Register(from: string, to: string): Promise<H1Entry[]> {
  const keys = (await dbList("compliance", "h1:")).filter((k) => { const d = k.slice(3, 13); return d >= from && d <= to; });
  return (await dbGetMany<H1Entry>("compliance", keys)).map((x) => x.value).sort((a, b) => b.at - a.at);
}

const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function h1Csv(rows: H1Entry[]) {
  const head = ["Date", "Time", "Order", "Pharmacy", "Patient", "Patient address", "Patient phone", "Prescriber", "Prescriber reg. no.", "Prescription date", "Checked by", "Medicine", "Quantity", "Batch", "Expiry", "Dispensed by"];
  const lines = rows.flatMap((r) => r.items.map((i) => [
    r.day, new Date(r.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }), r.orderId, r.pharmacy, r.patient, r.address, r.phone,
    r.prescriber?.name ?? "NOT RECORDED", r.prescriber?.reg ?? "", r.rxDate ?? "", r.checkedBy ?? "", i.name, i.qty, i.batch ?? "NOT RECORDED", i.exp ?? "", r.dispensedBy,
  ].map(cell).join(",")));
  return [head.join(","), ...lines].join("\n") + "\n";
}

// ------------------------------------------------------------------ batch recall
export type RecallHit = { orderId: string; at: number; ph: string; pharmacy: string; product: string; qty: number; batch: string; exp: string; customer: string; phone: string; delivered: boolean };

/** Every order that received a batch (matched exactly, any case), newest first. Phones are masked unless `full`. */
export async function recallBatch(batch: string, full = false): Promise<RecallHit[]> {
  const b = batch.trim().toUpperCase().slice(0, 20);
  if (!b) throw new HttpError(400, "Enter a batch number");
  const rows = await sql<{ phone: string; cust_name: string | null; data: Record<string, unknown> }>(
    `select phone, cust_name, data from orders
      where exists (select 1 from jsonb_each(case when jsonb_typeof(data->'batches') = 'object' then data->'batches' else '{}'::jsonb end) e,
                    jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) x
                    where upper(x->>'batch') = $1)
      order by placed_at desc limit 500`, [b]);
  return rows.flatMap((r) => {
    const o = r.data as { id: string; at: number; stage?: number; batches: Record<string, { id: string; qty: number; batch: string; exp: string }[]> };
    return Object.entries(o.batches).flatMap(([ph, list]) => list.filter((x) => x.batch.toUpperCase() === b).map((x) => ({
      orderId: o.id, at: o.at, ph, pharmacy: pharmacy(ph).name, product: product(x.id)?.name ?? x.id, qty: x.qty, batch: x.batch, exp: x.exp,
      customer: (r.cust_name ?? "Customer").split(" ")[0], phone: full ? r.phone : tail(r.phone), delivered: (o.stage ?? 0) >= 3,
    })));
  });
}

// ------------------------------------------------------------------ cold chain
export type ColdIn = { temp: number; where: "pickup" | "device" | "delivery"; by: string; box?: string };

/** Adds a cold-box reading to an order. Outside 2–8 °C raises E17 on the tower at once. */
export async function addColdReading(userKey: string, orderId: string, r: ColdIn) {
  if (!Number.isFinite(r.temp) || r.temp < -30 || r.temp > 60) throw new HttpError(400, "Enter the box temperature in °C");
  await updateUser(userKey, (u) => {
    const orders = (u.data.orders ?? []) as { id: string; cold?: unknown[] }[];
    const o = orders.find((x) => x.id === orderId);
    if (!o) throw new HttpError(404, "Order not found");
    o.cold = [...(Array.isArray(o.cold) ? o.cold : []), { at: Date.now(), temp: Math.round(r.temp * 10) / 10, by: r.by, where: r.where, ...(r.box ? { box: r.box } : {}) }].slice(-200);
  });
}

/**
 * A reading pushed by a cold-box data logger: `{ box, temp }`. Lands on every live order whose packing reading named
 * that box. Loggers call /api/coldchain with the COLDCHAIN_KEY header.
 */
export async function deviceReading(box: string, temp: number) {
  const b = box.trim().slice(0, 30);
  if (!b) throw new HttpError(400, "box is required");
  let n = 0;
  for (const r of await orderRows({ live: true })) {
    const cold = (r.data as { cold?: { box?: string; where: string }[] }).cold ?? [];
    if (!cold.some((c) => c.where === "pack" && c.box === b)) continue;
    await addColdReading(r.user_key, r.id, { temp, where: "device", by: `Logger ${b}` });
    n++;
  }
  return n;
}

/** Cold-chain orders in a date range with their readings, and whether any reading was outside 2–8 °C. */
export async function coldLog(from: number, to: number) {
  const rows = await orderRows({ placedSince: from });
  return rows.filter((r) => r.placed_at < to && Array.isArray((r.data as { cold?: unknown[] }).cold)).map((r) => {
    const cold = (r.data as { cold: { at: number; temp: number; where: string; by: string; box?: string }[] }).cold;
    return { orderId: r.id, at: r.placed_at, pharmacy: pharmacy(r.ph_id ?? "").name, readings: cold, breach: cold.some((c) => c.temp < 2 || c.temp > 8) };
  }).sort((a, b) => b.at - a.at);
}

// ------------------------------------------------------------------ consent history (DPDP)
type ConsentRec = { at: number; version?: string; [k: string]: unknown };
/** Appends a customer's consent choices when they change. Kept as proof of consent, by account key (not phone). */
export async function logConsent(phone: string, before: unknown, after: unknown) {
  const a = (after ?? {}) as ConsentRec, b = (before ?? {}) as ConsentRec;
  const pick = (c: ConsentRec) => JSON.stringify({ v: c.version, age: c.age, health: c.health, analytics: c.analytics, marketing: c.marketing, payment: c.payment });
  if (!after || pick(a) === pick(b)) return;
  const key = `consent:${keyOf(phone)}`;
  const list = (await dbGet<ConsentRec[]>("compliance", key)) ?? [];
  await dbSet("compliance", key, [...list, { at: Date.now(), version: a.version, age: a.age, health: a.health, analytics: a.analytics, marketing: a.marketing, payment: a.payment, givenAt: a.at }].slice(-100));
}

// ------------------------------------------------------------------ privacy requests and complaints (DPDP)
export const PRIVACY_KINDS = { access: "See my data", correct: "Correct my data", erase: "Erase my data", withdraw: "Withdraw a consent", nominate: "Nominate someone", complaint: "Complaint about my data" } as const;
export type PrivacyKind = keyof typeof PRIVACY_KINDS;
export type PrivacyReq = { id: string; key: string; at: number; phone: string; kind: PrivacyKind; text: string; status: "open" | "done" | "declined"; dueAt: number; reply?: string; closedAt?: number; closedBy?: string };

export async function raisePrivacy(phone: string, kind: unknown, text: unknown, days: number) {
  const k = (Object.keys(PRIVACY_KINDS) as PrivacyKind[]).find((x) => x === kind);
  if (!k) throw new HttpError(400, "Choose what you need");
  const t = clip(text, 1000);
  if (t.length < 5) throw new HttpError(400, "Tell us a little more");
  const mine = await dbList("compliance", `prq:${keyOf(phone)}:`);
  if (mine.length >= 50) throw new HttpError(429, "Too many requests on this account. Call support.");
  const id = stamp(), now = Date.now();
  const r: PrivacyReq = { id, key: keyOf(phone), at: now, phone, kind: k, text: t, status: "open", dueAt: now + days * DAY };
  await dbAdd("compliance", `prq:${r.key}:${id}`, r);
  return r;
}
export async function myPrivacy(phone: string) {
  const keys = await dbList("compliance", `prq:${keyOf(phone)}:`);
  return (await dbGetMany<PrivacyReq>("compliance", keys)).map((x) => { const { phone: _p, key: _k, closedBy: _c, ...rest } = x.value; return rest; }).sort((a, b) => b.at - a.at);
}
export async function allPrivacy() {
  const keys = await dbList("compliance", "prq:");
  return (await dbGetMany<PrivacyReq>("compliance", keys)).map((x) => ({ ...x.value, phone: tail(x.value.phone) })).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || a.dueAt - b.dueAt);
}
export async function closePrivacy(key: string, id: string, status: unknown, reply: unknown, by: string) {
  if (status !== "done" && status !== "declined") throw new HttpError(400, "Mark it done or declined");
  const r = clip(reply, 1000);
  if (r.length < 5) throw new HttpError(400, "Write the reply the customer will see");
  const k = `prq:${key}:${id}`;
  const cur = await dbGet<PrivacyReq>("compliance", k);
  if (!cur) throw new HttpError(404, "Request not found");
  if (cur.status !== "open") throw new HttpError(409, "Already closed");
  await dbSet("compliance", k, { ...cur, status, reply: r, closedAt: Date.now(), closedBy: by });
  return cur;
}

// ------------------------------------------------------------------ personal data breaches (DPDP Rules)
export type Breach = {
  id: string; foundAt: number; loggedAt: number; by: string; what: string; data: string; people: number;
  boardAt?: number; boardBy?: string; peopleAt?: number; peopleBy?: string; closedAt?: number; closedBy?: string; notes: { at: number; by: string; text: string }[];
};
export async function listBreaches() {
  const keys = await dbList("compliance", "breach:");
  return (await dbGetMany<Breach>("compliance", keys)).map((x) => x.value).sort((a, b) => b.foundAt - a.foundAt);
}
export async function logBreach(by: string, b: Record<string, unknown>) {
  const what = clip(b.what, 600), data = clip(b.data, 300);
  if (what.length < 10 || !data) throw new HttpError(400, "Describe what happened and which data was affected");
  const foundAt = Number(b.foundAt) || Date.now();
  if (foundAt > Date.now() + 60_000 || foundAt < Date.now() - 365 * DAY) throw new HttpError(400, "When was it found?");
  const people = Math.max(0, Math.min(1e9, Math.round(Number(b.people) || 0)));
  const id = stamp();
  const rec: Breach = { id, foundAt, loggedAt: Date.now(), by, what, data, people, notes: [] };
  await dbAdd("compliance", `breach:${id}`, rec);
  return rec;
}
export async function updateBreach(by: string, id: string, step: unknown, note: unknown) {
  const k = `breach:${clip(id, 40)}`;
  const cur = await dbGet<Breach>("compliance", k);
  if (!cur) throw new HttpError(404, "Breach not found");
  if (cur.closedAt) throw new HttpError(409, "Already closed");
  const now = Date.now(), t = clip(note, 400);
  const next = { ...cur, notes: [...cur.notes] };
  if (step === "board") { next.boardAt = now; next.boardBy = by; }
  else if (step === "people") { next.peopleAt = now; next.peopleBy = by; }
  else if (step === "close") { if (!cur.boardAt) throw new HttpError(409, "Record the report to the Data Protection Board first"); next.closedAt = now; next.closedBy = by; }
  else if (step !== "note") throw new HttpError(400, "Unknown step");
  if (t) next.notes.push({ at: now, by, text: t });
  else if (step === "note") throw new HttpError(400, "Write the note");
  await dbSet("compliance", k, next);
  return next;
}

/** Accounts not used for `years` (no save since then): candidates for erasure under the retention policy. */
export async function inactiveAccounts(years: number) {
  const before = Date.now() - years * 365 * DAY;
  const r = await sql<{ n: string }>("select count(*) as n from kv where bucket = 'users' and coalesce((value->>'updatedAt')::bigint, 0) < $1", [before]);
  return Number(r[0]?.n ?? 0);
}

// ------------------------------------------------------------------ rider concerns (gig workers law)
export const CONCERN_KINDS = { pay: "Pay or incentives", deactivation: "Blocked or deactivated", safety: "Safety or accident", harassment: "Harassment or abuse", app: "App problem", other: "Something else" } as const;
export type ConcernKind = keyof typeof CONCERN_KINDS;
export type Concern = { id: string; at: number; phone: string; name: string; kind: ConcernKind; text: string; orderId?: string; status: "open" | "resolved"; dueAt: number; reply?: string; closedAt?: number; closedBy?: string };

export async function raiseConcern(r: { name: string; phone: string }, kind: unknown, text: unknown, orderId: unknown, days: number) {
  const k = (Object.keys(CONCERN_KINDS) as ConcernKind[]).find((x) => x === kind);
  if (!k) throw new HttpError(400, "Choose what it is about");
  const t = clip(text, 1000);
  if (t.length < 5) throw new HttpError(400, "Tell us what happened");
  const id = stamp(), now = Date.now();
  const c: Concern = { id, at: now, phone: r.phone, name: r.name, kind: k, text: t, orderId: clip(orderId, 24) || undefined, status: "open", dueAt: now + days * DAY };
  await dbAdd("compliance", `rcon:${id}`, c);
  return c;
}
export async function concerns(phone?: string) {
  const keys = await dbList("compliance", "rcon:");
  const all = (await dbGetMany<Concern>("compliance", keys)).map((x) => x.value);
  return (phone ? all.filter((c) => c.phone === phone) : all).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || a.dueAt - b.dueAt);
}
export async function resolveConcern(id: string, reply: unknown, by: string) {
  const k = `rcon:${clip(id, 40)}`;
  const cur = await dbGet<Concern>("compliance", k);
  if (!cur) throw new HttpError(404, "Concern not found");
  if (cur.status !== "open") throw new HttpError(409, "Already resolved");
  const r = clip(reply, 1000);
  if (r.length < 5) throw new HttpError(400, "Write the reply the rider will see");
  await dbSet("compliance", k, { ...cur, status: "resolved", reply: r, closedAt: Date.now(), closedBy: by });
}

// ------------------------------------------------------------------ rider welfare fee (Karnataka)
/**
 * Delivered trips per rider in a period, the payout they earn at `perTrip` rupees a trip, and the welfare fee at
 * `pct` per cent of that payout. MedMate has no payout system yet, so the payout is worked out from the trip rate in
 * Settings: replace it with real payouts when they exist.
 */
export async function welfareReport(from: number, to: number, perTrip: number, pct: number) {
  const per = new Map<string, { name: string; phone: string; trips: number }>();
  for (const r of await orderRows({ placedSince: from - 2 * DAY })) {
    const o = r.data as { stage?: number; stageAt?: number[]; rider?: { name: string; phone: string }; parcels?: { stage: number; stageAt?: number[]; rider?: { name: string; phone: string }; cancelled?: boolean }[] };
    const units = o.parcels?.length ? o.parcels.filter((p) => !p.cancelled) : [{ stage: o.stage ?? 0, stageAt: o.stageAt, rider: o.rider }];
    for (const u of units) {
      const at = u.stageAt?.[3];
      if (u.stage !== 3 || !u.rider?.phone || !at || at < from || at >= to) continue;
      const cur = per.get(u.rider.phone) ?? { name: u.rider.name, phone: u.rider.phone, trips: 0 };
      cur.trips++;
      per.set(u.rider.phone, cur);
    }
  }
  const riders = [...per.values()].map((x) => { const payout = x.trips * perTrip; return { ...x, payout, fee: Math.round(payout * pct) / 100 }; }).sort((a, b) => b.trips - a.trips);
  return { riders, trips: riders.reduce((s, x) => s + x.trips, 0), payout: riders.reduce((s, x) => s + x.payout, 0), fee: Math.round(riders.reduce((s, x) => s + x.fee, 0) * 100) / 100, perTrip, pct };
}
