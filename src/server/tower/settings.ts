import { randomBytes } from "node:crypto";
import { dbAdd, dbGet, dbGetMany, dbList, dbSet } from "../db";
import { settingsChanges, type Change, type Names } from "@/lib/tower-settings-fields";
import { HttpError } from "../http";
import { PHARMACIES } from "@/lib/data";
import { TIMERS, type Timers } from "./rules";
import { listStaff, ROLE_NAME, type Role, type Staff } from "./staff";

/**
 * Control tower settings, changed by a city manager on the Settings screen (spec item 14) instead of in code:
 * timers, credit limits, approval thresholds, the rider cash limit, cities and their zones (items 9 and 17), and
 * which city or zones each person works. Stored as one record ("tower" / "settings"); anything not saved yet uses
 * the defaults below. Every change is in the activity log with the person's name.
 */
export type Zone = { id: string; name: string; pharmacies: string[] };
export type City = { id: string; name: string; zones: Zone[] };
export type Scope = { city?: string; zones?: string[] };
export type Plan = { id: "starter" | "growth" | "pro"; name: string; fee: number; commissionPct: number; promoCredit: number; perks: string };
export const PLAN_IDS = ["starter", "growth", "pro"] as const;

export type Settings = {
  timers: Timers;
  creditLimit: { agent: number; lead: number; manager: number };
  /** Above these a second person must approve (spec: refunds above ₹1,000; every hand-marked delivery). */
  approvals: { refundAbove: number; handDelivered: boolean };
  /** Cash a rider may hold before cash-on-delivery trips stop being offered to them. */
  riderCashLimit: number;
  cities: City[];
  /** Per staff id. No entry = every city; a city with no zones = the whole city. */
  scopes: Record<string, Scope>;
  /**
   * Pharmacies that take orders on the pharmacy dashboard (offers with timers, accept/decline, packing sign-off).
   * The others keep the old way (MedMate staff confirm by phone), so turning the dashboard on is store by store.
   */
  dashboardStores: string[];
  /**
   * Compliance targets: days to answer a customer's privacy request or complaint (DPDP Rules allow at most 90; we aim
   * lower), days to answer a rider's concern, and years without use after which an account is flagged for erasure.
   */
  compliance: { grievanceDays: number; concernDays: number; inactiveYears: number };
  /** What a rider earns per delivered trip (₹) until real payouts exist, and the Karnataka welfare fee (% of payout). */
  riderPay: { perTrip: number; welfareFeePct: number; perKm: number; dailyTarget: number; dailyBonus: number };
  /**
   * Pharmacy business: subscription plans (monthly fee and the commission each plan pays), free trial days for a new
   * pharmacy, promotions (lowest cost per order a pharmacy may bid, and how many rupees dearer a promoted pharmacy may be
   * and still be recommended), and support chat (minutes before a waiting customer turns red). Placeholder amounts until
   * the business sets real prices.
   */
  business: { plans: Plan[]; trialDays: number; promoMinCpo: number; promoMaxBoost: number; chatReplyMin: number };
  /**
   * Tier 2 operations. Dispatch: offer each packed order to the best rider first (nearest, least busy, or already
   * collecting from the same pharmacy nearby), for `offerSec`, up to `tries` riders, then to every rider on duty.
   * Rain: minutes added to every promised time while a lead has it switched on. Cases: hours to resolve a customer
   * complaint; refunds up to `autoRefundUpTo` are approved by rule (first claim in 30 days, not flagged).
   */
  /**
   * Escalation (like an on-call tool's "not acknowledged" timer): an urgent problem nobody has taken goes to the shift
   * leads after `leadMin` minutes of being urgent, and to the city managers after `managerMin`. Taking it (a claim)
   * stops the clock; a claim lapses after 5 minutes unless renewed. "Soon" problems never escalate. A rider SOS goes to
   * the shift leads at once when `sosAtOnce` is on. With `sms` on, each step is also texted to the people at that step
   * (see escalation.ts): only those signed in this shift unless `smsAll`, at most `smsPerHour` texts a person an hour.
   */
  escalation: { on: boolean; leadMin: number; managerMin: number; sosAtOnce: boolean; sms: boolean; smsAll: boolean; smsPerHour: number };
  ops: { autoDispatch: boolean; offerSec: number; tries: number; groupKm: number; maxActive: number; rain: boolean; rainExtraMin: number; caseHours: number; autoRefundUpTo: number; commissionPct: number; farDeliveryM: number };
  updatedAt?: number;
  updatedBy?: string;
};

export const DEFAULT_SETTINGS: Settings = {
  timers: TIMERS,
  creditLimit: { agent: 50, lead: 200, manager: 500 },
  approvals: { refundAbove: 1000, handDelivered: true },
  riderCashLimit: 2000,
  cities: [
    { id: "blr", name: "Bengaluru", zones: [
      { id: "blr-south", name: "South", pharmacies: ["hf", "ss", "lp", "na"] },
      { id: "blr-east", name: "East", pharmacies: ["jm", "cc", "mk"] },
    ] },
    { id: "hyd", name: "Hyderabad", zones: [] },
  ],
  // Local demo: the desk agent works South only, so zone limits can be seen working.
  scopes: { asha: { city: "blr", zones: ["blr-south"] }, vikram: { city: "blr" }, meera: { city: "blr" } },
  // Locally every demo pharmacy uses the dashboard; on a deployment none does until a manager turns it on.
  dashboardStores: process.env.NETLIFY || process.env.NODE_ENV === "production" ? [] : PHARMACIES.map((p) => p.id),
  compliance: { grievanceDays: 30, concernDays: 14, inactiveYears: 3 },
  // The notified Karnataka rate must be confirmed with the labour department; 1% is a placeholder.
  riderPay: { perTrip: 40, welfareFeePct: 1, perKm: 0, dailyTarget: 0, dailyBonus: 0 },
  business: {
    plans: [
      { id: "starter", name: "Starter", fee: 0, commissionPct: 12, promoCredit: 0, perks: "Listed on MedMate, pharmacy dashboard, weekly payouts" },
      { id: "growth", name: "Growth", fee: 1499, commissionPct: 10, promoCredit: 0, perks: "Lower commission, monthly performance call" },
      { id: "pro", name: "Pro", fee: 3999, commissionPct: 8, promoCredit: 1000, perks: "Lowest commission, ₹1,000 promotion credit every month" },
    ],
    trialDays: 30, promoMinCpo: 10, promoMaxBoost: 10, chatReplyMin: 5,
  },
  escalation: { on: true, leadMin: 5, managerMin: 15, sosAtOnce: true, sms: true, smsAll: false, smsPerHour: 6 },
  ops: { autoDispatch: true, offerSec: 45, tries: 3, groupKm: 2, maxActive: 2, rain: false, rainExtraMin: 10, caseHours: 24, autoRefundUpTo: 200, commissionPct: 12, farDeliveryM: 300 },
};

export async function getSettings(): Promise<Settings> {
  const s = await dbGet<Partial<Settings>>("tower", "settings");
  return {
    ...DEFAULT_SETTINGS, ...s,
    timers: { ...DEFAULT_SETTINGS.timers, ...(s?.timers ?? {}) },
    creditLimit: { ...DEFAULT_SETTINGS.creditLimit, ...(s?.creditLimit ?? {}) },
    approvals: { ...DEFAULT_SETTINGS.approvals, ...(s?.approvals ?? {}) },
    compliance: { ...DEFAULT_SETTINGS.compliance, ...(s?.compliance ?? {}) },
    riderPay: { ...DEFAULT_SETTINGS.riderPay, ...(s?.riderPay ?? {}) },
    business: { ...DEFAULT_SETTINGS.business, ...(s?.business ?? {}), plans: PLAN_IDS.map((id) => ({ ...DEFAULT_SETTINGS.business.plans.find((p) => p.id === id)!, ...((s?.business?.plans ?? []).find((p) => p.id === id) ?? {}) })) },
    escalation: { ...DEFAULT_SETTINGS.escalation, ...(s?.escalation ?? {}) },
    ops: { ...DEFAULT_SETTINGS.ops, ...(s?.ops ?? {}) },
  };
}

const num = (v: unknown, min: number, max: number, what: string) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${what} must be between ${min} and ${max}`);
  return n;
};
const slug = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24);

/** Checks and saves a new version from the Settings screen. City managers only. Returns the saved settings. */
export async function saveSettings(by: Staff, input: unknown): Promise<Settings & { changes: Change[] }> {
  if (by.role !== "manager") throw new HttpError(403, "Only a city manager changes settings");
  const b = (input ?? {}) as Partial<Settings>;
  const cur = await getSettings();
  const timers = { ...cur.timers };
  for (const k of Object.keys(TIMERS) as (keyof Timers)[]) if (b.timers && k in b.timers) timers[k] = num(b.timers[k], 1, k.endsWith("Sec") ? 600 : k === "stuckHours" ? 72 : 240, `Timer "${k}"`);
  if (timers.confirmRed <= timers.confirmAmber || timers.riderRed <= timers.riderAmber || timers.coldLimit <= timers.coldWarn) throw new HttpError(400, "Each red timer must be longer than its amber one");
  const creditLimit = { ...cur.creditLimit };
  for (const r of ["agent", "lead", "manager"] as const) if (b.creditLimit && r in b.creditLimit) creditLimit[r] = num(b.creditLimit[r], 0, 5000, `Credit limit (${r})`);
  if (!(creditLimit.agent <= creditLimit.lead && creditLimit.lead <= creditLimit.manager)) throw new HttpError(400, "Credit limits must rise from agent to lead to manager");
  const approvals = { refundAbove: num(b.approvals?.refundAbove ?? cur.approvals.refundAbove, 0, 100000, "Refund approval amount"), handDelivered: b.approvals?.handDelivered ?? cur.approvals.handDelivered };
  const riderCashLimit = num(b.riderCashLimit ?? cur.riderCashLimit, 100, 50000, "Rider cash limit");

  // Cities and zones: unique ids, every pharmacy in at most one zone.
  const known = new Set(PHARMACIES.map((p) => p.id));
  const seen = new Set<string>(), placed = new Map<string, string>();
  const cities: City[] = (Array.isArray(b.cities) ? b.cities : cur.cities).slice(0, 20).map((c) => {
    const id = slug(c.id) || slug(c.name);
    if (!id || seen.has(id)) throw new HttpError(400, `City "${c.name}" needs its own short id`);
    seen.add(id);
    const zones = (Array.isArray(c.zones) ? c.zones : []).slice(0, 30).map((z) => {
      const zid = slug(z.id) || `${id}-${slug(z.name)}`;
      if (!zid || seen.has(zid)) throw new HttpError(400, `Zone "${z.name}" needs its own short id`);
      seen.add(zid);
      const phs = (Array.isArray(z.pharmacies) ? z.pharmacies : []).filter((p) => known.has(p));
      for (const p of phs) { if (placed.has(p)) throw new HttpError(400, `${PHARMACIES.find((x) => x.id === p)?.name} is in two zones (${placed.get(p)} and ${z.name})`); placed.set(p, z.name); }
      return { id: zid, name: String(z.name ?? "").trim().slice(0, 40) || zid, pharmacies: phs };
    });
    return { id, name: String(c.name ?? "").trim().slice(0, 40) || id, zones };
  });
  if (!cities.length) throw new HttpError(400, "Keep at least one city");

  const staffIds = new Set(listStaff().map((s) => s.id));
  const scopes: Record<string, Scope> = {};
  for (const [id, sc] of Object.entries((b.scopes ?? cur.scopes) as Record<string, Scope>)) {
    if (!staffIds.has(id)) continue;
    const city = sc.city && cities.some((c) => c.id === sc.city) ? sc.city : undefined;
    const zones = city ? (sc.zones ?? []).filter((z) => cities.find((c) => c.id === city)!.zones.some((x) => x.id === z)) : [];
    scopes[id] = { city, zones: zones.length ? zones : undefined };
  }
  const dashboardStores = (Array.isArray(b.dashboardStores) ? b.dashboardStores : cur.dashboardStores).filter((p) => known.has(p));
  const compliance = {
    grievanceDays: num(b.compliance?.grievanceDays ?? cur.compliance.grievanceDays, 1, 90, "Days to answer a privacy request"),
    concernDays: num(b.compliance?.concernDays ?? cur.compliance.concernDays, 1, 60, "Days to answer a rider concern"),
    inactiveYears: num(b.compliance?.inactiveYears ?? cur.compliance.inactiveYears, 1, 10, "Years before an unused account is flagged"),
  };
  const pctIn = Number(b.riderPay?.welfareFeePct ?? cur.riderPay.welfareFeePct);
  if (!Number.isFinite(pctIn) || pctIn < 0 || pctIn > 5) throw new HttpError(400, "Welfare fee must be between 0 and 5 per cent");
  const rp = { ...cur.riderPay, ...(b.riderPay ?? {}) };
  const riderPay = { perTrip: num(rp.perTrip, 0, 1000, "Rider pay per trip"), welfareFeePct: Math.round(pctIn * 100) / 100, perKm: num(rp.perKm, 0, 100, "Rider pay per km"), dailyTarget: num(rp.dailyTarget, 0, 100, "Trips for the daily bonus"), dailyBonus: num(rp.dailyBonus, 0, 5000, "Daily bonus") };
  const bz = { ...cur.business, ...(b.business ?? {}) };
  const business = {
    plans: PLAN_IDS.map((id) => {
      const x = { ...cur.business.plans.find((p) => p.id === id)!, ...((Array.isArray(bz.plans) ? bz.plans : []).find((p) => p?.id === id) ?? {}) };
      return { id, name: String(x.name ?? "").trim().slice(0, 30) || id, fee: num(x.fee, 0, 100000, `${x.name} monthly fee`), commissionPct: num(x.commissionPct, 0, 40, `${x.name} commission (%)`), promoCredit: num(x.promoCredit, 0, 100000, `${x.name} promotion credit`), perks: String(x.perks ?? "").trim().slice(0, 200) };
    }),
    trialDays: num(bz.trialDays, 0, 180, "Free trial days"), promoMinCpo: num(bz.promoMinCpo, 1, 500, "Lowest cost per promoted order"),
    promoMaxBoost: num(bz.promoMaxBoost, 0, 50, "How much dearer a promoted pharmacy may be (₹)"), chatReplyMin: num(bz.chatReplyMin, 1, 60, "Minutes to answer a chat"),
  };
  const o = { ...cur.ops, ...(b.ops ?? {}) };
  const ops = {
    autoDispatch: o.autoDispatch === true, rain: o.rain === true,
    offerSec: num(o.offerSec, 15, 300, "Seconds a rider has to take an offered trip"), tries: num(o.tries, 1, 10, "Riders tried before offering to all"),
    groupKm: num(o.groupKm, 0, 10, "Grouping distance (km)"), maxActive: num(o.maxActive, 1, 4, "Trips a rider may carry at once"),
    rainExtraMin: num(o.rainExtraMin, 0, 60, "Extra minutes in rain"), caseHours: num(o.caseHours, 1, 168, "Hours to resolve a case"),
    autoRefundUpTo: num(o.autoRefundUpTo, 0, 2000, "Refunds approved by rule up to"), commissionPct: num(o.commissionPct, 0, 40, "Pharmacy commission (%)"),
    farDeliveryM: num(o.farDeliveryM, 50, 5000, "Distance that flags a delivery as far from the address (m)"),
  };
  const e = { ...cur.escalation, ...(b.escalation ?? {}) };
  const escalation = { on: e.on === true, sosAtOnce: e.sosAtOnce === true, sms: e.sms === true, smsAll: e.smsAll === true, smsPerHour: num(e.smsPerHour, 1, 30, "Escalation texts a person may get an hour"), leadMin: num(e.leadMin, 1, 60, "Minutes before an urgent problem goes to the shift lead"), managerMin: num(e.managerMin, 2, 240, "Minutes before an urgent problem goes to the city manager") };
  if (escalation.managerMin <= escalation.leadMin) throw new HttpError(400, "The city manager step must come after the shift lead step");
  const next: Settings = { timers, creditLimit, approvals, riderCashLimit, cities, scopes, dashboardStores, compliance, riderPay, business, escalation, ops, updatedAt: Date.now(), updatedBy: by.name };
  const changes = settingsChanges(cur, next, settingNames());
  if (!changes.length) return Object.assign(cur, { changes }); // nothing to save (the Settings screen says so)
  await dbSet("tower", "settings", next);
  await recordVersion(by, next, changes, typeof (input as { note?: unknown })?.note === "string" ? String((input as { note: string }).note).trim().slice(0, 300) : "");
  return Object.assign(next, { changes });
}

// ------------------------------------------------------------------ change history
/** Names used to describe a change in words (pharmacy and staff names instead of ids). */
export function settingNames(): Names {
  return { pharmacies: Object.fromEntries(PHARMACIES.map((p) => [p.id, p.name])), staff: Object.fromEntries(listStaff().map((s) => [s.id, s.name])) };
}
export type SettingsVersion = { key: string; at: number; by: string; name: string; role: string; changes: Change[]; note?: string };
/** Every save keeps the whole version and what changed, so a manager can see who changed what and load an old version back. */
async function recordVersion(by: Staff, next: Settings, changes: Change[], note: string) {
  const key = `setver:${Date.now().toString(36).padStart(9, "0")}-${randomBytes(4).toString("hex")}`;
  await dbAdd("tower", key, { at: Date.now(), by: by.id, name: by.name, role: ROLE_NAME[by.role], changes, note: note || undefined, settings: next });
}
export async function settingsHistory(from: number, to: number): Promise<SettingsVersion[]> {
  const keys = (await dbList("tower", "setver:")).sort().reverse();
  const docs = await dbGetMany<Omit<SettingsVersion, "key"> & { settings?: Settings }>("tower", keys);
  return docs.filter((x) => x.value.at >= from && x.value.at < to).map(({ key, value: { settings: _s, ...v } }) => ({ ...v, key })); // eslint-disable-line @typescript-eslint/no-unused-vars
}
export async function settingsVersion(key: string): Promise<Settings | null> {
  if (!/^setver:[a-z0-9]+-[a-f0-9]+$/.test(key)) return null;
  return (await dbGet<{ settings: Settings }>("tower", key))?.settings ?? null;
}

/** Which city and zone a pharmacy belongs to (null if it is in no zone yet). */
export function placeOf(s: Settings, phId: string): { city: City; zone: Zone } | null {
  for (const city of s.cities) for (const zone of city.zones) if (zone.pharmacies.includes(phId)) return { city, zone };
  return null;
}

/**
 * The pharmacies a person sees, given the city they picked in the header. Managers and leads see the whole of their
 * city; agents and support see only their zones. A city with no zones set up shows nothing yet.
 */
export function visiblePharmacies(s: Settings, staff: Staff, cityId?: string): { city: City; pharmacies: Set<string>; cities: City[] } {
  const sc = s.scopes[staff.id] ?? {};
  const cities = sc.city ? s.cities.filter((c) => c.id === sc.city) : s.cities;
  const city = cities.find((c) => c.id === cityId) ?? cities[0] ?? s.cities[0];
  const zoneLimited: Role[] = ["agent", "support"];
  const zones = city.zones.filter((z) => !(zoneLimited.includes(staff.role) && sc.zones?.length) || sc.zones!.includes(z.id));
  return { city, pharmacies: new Set(zones.flatMap((z) => z.pharmacies)), cities };
}

/** Rain mode: a shift lead or city manager switches it on and off during a shift; every promise gets the extra minutes. */
export async function setRain(by: Staff, on: boolean): Promise<Settings> {
  if (by.role !== "manager" && by.role !== "lead") throw new HttpError(403, "A shift lead or city manager switches rain mode");
  const cur = await getSettings();
  const next = { ...cur, ops: { ...cur.ops, rain: on }, updatedAt: Date.now(), updatedBy: by.name };
  await dbSet("tower", "settings", next);
  const changes = settingsChanges(cur, next, settingNames());
  if (changes.length) await recordVersion(by, next, changes, "");
  return next;
}
