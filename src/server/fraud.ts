import { createHash } from "crypto";
import { dbGet, dbGetMany, dbKeys, dbList, dbSet } from "./db";
import { HttpError } from "./http";
import { orderRows } from "./user";
import type { Staff } from "./tower/staff";

/**
 * Fraud checks for the control tower (Tier 2, item 15). Worked out from the last 30 days each time the screen opens;
 * nothing is blocked automatically. Staff review each flag and record what they found.
 *
 *  far       a delivery marked done far from the customer's address (rider's live location at that moment)
 *  claims    a customer with three or more refunds, returns or complaints
 *  coupon    a first-order coupon used by several accounts at the same address
 *  rx        one prescription file used on more than one account
 *  refused   cash orders refused at the door more than once by the same customer
 *  otp       a rider with several deliveries locked for wrong codes
 *  cash      a rider holding more cash than the limit for over a day
 */
export type Flag = { id: string; kind: "far" | "claims" | "coupon" | "rx" | "refused" | "otp" | "cash"; level: "red" | "amber"; who: string; detail: string; orders: string[]; review?: { at: number; by: string; outcome: string } };
export const FLAG_NAMES: Record<Flag["kind"], string> = { far: "Delivered far from address", claims: "Many refunds or complaints", coupon: "First-order coupon reused", rx: "Prescription on several accounts", refused: "Cash orders refused", otp: "Delivery codes locked", cash: "Cash not handed in" };

type Ord = { id: string; at: number; stage?: number; status?: string; coupon?: string | null; dest?: string; pay?: string; failNote?: string; cancelReason?: string; otpLocked?: boolean; otpFails?: number;
  rider?: { name: string; phone: string }; ret?: { status?: string; at?: number }; deliveredFarM?: number; cash?: { amount: number; at: number; by?: { phone: string; name: string } } };
const fid = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const mask = (p: string) => "••••••" + p.slice(-4);

export async function fraudFlags(settings: { riderCashLimit: number; ops: { farDeliveryM: number } }): Promise<Flag[]> {
  const since = Date.now() - 30 * 864e5;
  const rows = await orderRows({ placedSince: since });
  const flags: Flag[] = [];
  const add = (f: Omit<Flag, "id">) => flags.push({ ...f, id: fid(`${f.kind}|${f.who}|${f.orders.slice(0, 3).join(",")}`) });

  // Deliveries marked far from the address.
  for (const r of rows) {
    const o = r.data as unknown as Ord;
    if (o.deliveredFarM && o.deliveredFarM > settings.ops.farDeliveryM && o.rider) add({ kind: "far", level: o.deliveredFarM > 3 * settings.ops.farDeliveryM ? "red" : "amber", who: `Rider ${o.rider.name}`, detail: `Marked delivered ${Math.round(o.deliveredFarM)} m from the address`, orders: [o.id] });
  }
  // Customers with many claims: approved returns, refunds and cases.
  const cases = (await dbGetMany<{ phone: string; at: number; orderId?: string }>("cases", await dbList("cases", "case:"))).map((x) => x.value).filter((c) => c.at >= since);
  const refunds = (await dbGetMany<{ phone: string; at: number; orderId?: string; status: string }>("cases", await dbList("cases", "refund:"))).map((x) => x.value).filter((c) => c.at >= since && c.status !== "failed");
  const claims = new Map<string, Set<string>>();
  const claim = (phone: string, id: string) => claims.set(phone, (claims.get(phone) ?? new Set()).add(id));
  for (const r of rows) { const o = r.data as unknown as Ord; if (o.ret && o.ret.status !== "declined") claim(r.phone, o.id); }
  for (const c of [...cases, ...refunds]) claim(c.phone, c.orderId ?? `case-${c.at}`);
  for (const [phone, ids] of claims) if (ids.size >= 3) add({ kind: "claims", level: ids.size >= 5 ? "red" : "amber", who: `Customer ${mask(phone)}`, detail: `${ids.size} returns, refunds or complaints in 30 days`, orders: [...ids].filter((x) => !x.startsWith("case-")) });
  // First-order coupon used by several accounts at the same address.
  const byAddr = new Map<string, { phones: Set<string>; orders: string[] }>();
  for (const r of rows) {
    const o = r.data as unknown as Ord;
    const line = String((r.addr as { line?: string } | null)?.line ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!o.coupon || o.coupon !== "MEDMATE25" || line.length < 12) continue;
    const g = byAddr.get(line) ?? { phones: new Set(), orders: [] };
    g.phones.add(r.phone); g.orders.push(o.id); byAddr.set(line, g);
  }
  for (const g of byAddr.values()) if (g.phones.size >= 2) add({ kind: "coupon", level: g.phones.size >= 3 ? "red" : "amber", who: `${g.phones.size} accounts, one address`, detail: "First-order coupon MEDMATE25 used by different numbers at the same address", orders: g.orders });
  // One prescription file on several accounts (Tier 1 records each use).
  const rx = (await dbGetMany<{ phone: string; at: number }[] | { phone: string }>("compliance", await dbList("compliance", "rxsha:"))).map((x) => ({ key: x.key, v: x.value }));
  for (const { key, v } of rx) {
    const uses = Array.isArray(v) ? v : [v];
    const phones = new Set(uses.map((u) => u.phone));
    if (phones.size >= 2) add({ kind: "rx", level: phones.size >= 3 ? "red" : "amber", who: `${phones.size} accounts`, detail: `The same prescription file (${key.slice(6, 14)}…) was used on ${phones.size} accounts`, orders: [] });
  }
  // Cash orders refused at the door.
  const refused = new Map<string, string[]>();
  for (const r of rows) { const o = r.data as unknown as Ord; if (o.pay === "cod" && /refus/i.test(`${o.failNote ?? ""} ${o.cancelReason ?? ""}`)) refused.set(r.phone, [...(refused.get(r.phone) ?? []), o.id]); }
  for (const [phone, ids] of refused) if (ids.length >= 2) add({ kind: "refused", level: ids.length >= 3 ? "red" : "amber", who: `Customer ${mask(phone)}`, detail: `Refused ${ids.length} cash orders at the door`, orders: ids });
  // Riders with several delivery-code locks.
  const locks = new Map<string, { name: string; ids: string[] }>();
  for (const r of rows) { const o = r.data as unknown as Ord; if (o.rider && (o.otpLocked || (o.otpFails ?? 0) >= 2)) { const g = locks.get(o.rider.phone) ?? { name: o.rider.name, ids: [] }; g.ids.push(o.id); locks.set(o.rider.phone, g); } }
  for (const g of locks.values()) if (g.ids.length >= 3) add({ kind: "otp", level: "amber", who: `Rider ${g.name}`, detail: `${g.ids.length} deliveries with wrong or locked codes`, orders: g.ids });
  // Riders holding cash over the limit for more than a day.
  const { cashHeld } = await import("./fulfil");
  for (const k of await dbKeys("riders")) {
    const held = await cashHeld(k);
    if (held <= settings.riderCashLimit) continue;
    const oldest = rows.map((r) => r.data as unknown as Ord).filter((o) => o.cash?.by?.phone === k).sort((a, b) => (a.cash!.at - b.cash!.at))[0];
    if (oldest && Date.now() - oldest.cash!.at > 864e5) add({ kind: "cash", level: "red", who: `Rider ${oldest.cash!.by!.name}`, detail: `Holding ₹${held} (limit ₹${settings.riderCashLimit}) for over a day`, orders: [] });
  }
  const reviews = new Map((await dbGetMany<Flag["review"]>("cases", flags.map((f) => `fraudrev:${f.id}`))).map((x) => [x.key.slice(9), x.value]));
  return flags.map((f) => ({ ...f, review: reviews.get(f.id) })).sort((a, b) => Number(!!a.review) - Number(!!b.review) || (a.level === b.level ? 0 : a.level === "red" ? -1 : 1));
}

export async function reviewFlag(s: Staff, id: string, outcome: unknown) {
  if (s.role === "agent" || s.role === "support") throw new HttpError(403, "A shift lead or city manager reviews fraud flags");
  const t = typeof outcome === "string" ? outcome.trim().slice(0, 300) : "";
  if (t.length < 5) throw new HttpError(400, "Write what you checked and decided");
  if (!/^[0-9a-f]{16}$/.test(id)) throw new HttpError(400, "Bad flag");
  if (await dbGet("cases", `fraudrev:${id}`)) throw new HttpError(409, "Already reviewed");
  await dbSet("cases", `fraudrev:${id}`, { at: Date.now(), by: s.name, outcome: t });
}
