import type { Settings } from "@/server/tower/settings";

/**
 * Every control tower setting with its plain name and the section it sits in, so the Settings screen, its search and
 * the change history all describe a setting the same way. Shared by the server (to record what changed) and the screen.
 */
export type FieldKind = "num" | "decimal" | "bool";
export type FieldDef = { path: string; label: string; kind?: FieldKind };
export type SectionDef = { id: string; title: string; note?: string; fields: FieldDef[] };

const t = (k: keyof Settings["timers"], label: string): FieldDef => ({ path: `timers.${k}`, label });

export const SECTIONS: SectionDef[] = [
  { id: "t-pharmacy", title: "Pharmacy timers", note: "Minutes unless marked.", fields: [t("offerFirstSec", "First pharmacy has (seconds) to accept"), t("offerNextSec", "Each next pharmacy has (seconds)"), t("confirmAmber", "Not confirmed: amber after"), t("confirmRed", "Not confirmed: red after"), t("confirmFastAmber", "Express not confirmed: amber after"), t("confirmFastRed", "Express not confirmed: red after"), t("quietMisses", "Missed offers before a store counts as quiet"), t("quietWindow", "…within this many minutes")] },
  { id: "t-customer", title: "Customer and prescription timers", note: "Minutes.", fields: [t("customerAmber", "Customer hasn't answered: amber after"), t("rxAmber", "Prescription not verified: amber after"), t("promiseWarn", "Warn this long before the promise"), t("unreachableWait", "Customer unreachable: wait before return")] },
  { id: "t-rider", title: "Rider timers", note: "Minutes unless marked.", fields: [t("riderAmber", "No rider: amber after"), t("riderRed", "No rider: red after"), t("riderFastAmber", "Express no rider: amber after"), t("riderFastRed", "Express no rider: red after"), t("pickupAmber", "Not picked up: amber after"), t("gpsStale", "No live location for"), t("coldWarn", "Cold-chain: warn after pickup"), t("coldLimit", "Cold-chain: limit after pickup"), t("otpMaxTries", "Wrong delivery codes before lock")] },
  { id: "t-cleanup", title: "Clean-up", fields: [t("stuckHours", "Unfinished order counts as stuck after (hours)")] },
  { id: "escalation", title: "Escalation", note: "An urgent problem nobody has taken goes up a level. Taking it stops the clock; \"soon\" problems never escalate. Texts go to the phone on each person's tower account (TOWER_STAFF) through Twilio; without Twilio they are only kept in Operations → Messages.", fields: [
    { path: "escalation.on", label: "Escalate urgent problems nobody has taken", kind: "bool" },
    { path: "escalation.leadMin", label: "Minutes urgent and untaken before it goes to the shift lead" },
    { path: "escalation.managerMin", label: "Minutes urgent and untaken before it goes to the city manager" },
    { path: "escalation.sosAtOnce", label: "A rider SOS goes to the shift lead at once", kind: "bool" },
    { path: "escalation.sms", label: "Also text (SMS) the shift lead or city manager at each step", kind: "bool" },
    { path: "escalation.smsAll", label: "Text everyone in that role, not only those signed in this shift", kind: "bool" },
    { path: "escalation.smsPerHour", label: "Most escalation texts one person gets an hour" },
  ] },
  { id: "money", title: "Money and approvals", fields: [
    { path: "creditLimit.agent", label: "Goodwill credit limit · Desk agent (₹)" }, { path: "creditLimit.lead", label: "Goodwill credit limit · Shift lead (₹)" }, { path: "creditLimit.manager", label: "Goodwill credit limit · City manager (₹)" },
    { path: "approvals.refundAbove", label: "Refunds above this need a second person (₹)" }, { path: "riderCashLimit", label: "Rider cash limit before cash orders stop (₹)" },
    { path: "approvals.handDelivered", label: "Every \"mark delivered by hand\" needs a second person", kind: "bool" },
  ] },
  { id: "compliance", title: "Compliance and riders", fields: [
    { path: "compliance.grievanceDays", label: "Days to answer a customer privacy request (law: at most 90)" }, { path: "compliance.concernDays", label: "Days to answer a rider concern" },
    { path: "compliance.inactiveYears", label: "Flag accounts unused for (years)" }, { path: "riderPay.perTrip", label: "Rider pay per delivered trip (₹), until real payouts exist" },
    { path: "riderPay.welfareFeePct", label: "Karnataka welfare fee (% of rider payout; confirm the notified rate)", kind: "decimal" },
  ] },
  { id: "dispatch", title: "Dispatch, delivery times, cases and payouts", fields: [
    { path: "ops.autoDispatch", label: "Offer packed orders to the best rider first (automatic dispatch)", kind: "bool" },
    { path: "ops.rain", label: "Rain mode is on now (shift leads switch it during a shift)", kind: "bool" },
    { path: "ops.offerSec", label: "Seconds each rider has to take an offered trip" }, { path: "ops.tries", label: "Riders tried before offering to all" }, { path: "ops.groupKm", label: "Group two orders when drops are within (km)" },
    { path: "ops.maxActive", label: "Trips one rider may carry at once" }, { path: "ops.rainExtraMin", label: "Extra minutes promised in rain mode" }, { path: "ops.caseHours", label: "Hours to resolve a customer case" },
    { path: "ops.autoRefundUpTo", label: "Refunds approved by rule up to (₹)" }, { path: "ops.commissionPct", label: "Default pharmacy commission (%)" }, { path: "ops.farDeliveryM", label: "Flag a delivery marked this far from the address (m)" },
  ] },
  { id: "business", title: "Pharmacy business and rider pay", note: "Plan prices are placeholders until MedMate sets real ones. Bills go out on the first of each month; promotion spend above a plan's free credit is taken from the payout.", fields: [
    { path: "business.trialDays", label: "Free trial for a new pharmacy (days)" }, { path: "business.promoMinCpo", label: "Lowest promotion cost per order (₹)" },
    { path: "business.promoMaxBoost", label: "A promoted pharmacy is recommended if at most this much dearer (₹)" }, { path: "business.chatReplyMin", label: "Minutes before a waiting chat turns red" },
    { path: "riderPay.perKm", label: "Rider pay per km, pharmacy to door (₹)" }, { path: "riderPay.dailyTarget", label: "Trips in a day for the daily bonus (0 = no bonus)" }, { path: "riderPay.dailyBonus", label: "Daily bonus (₹)" },
  ] },
  { id: "cities", title: "Cities and zones", fields: [] },
  { id: "dashboard", title: "Pharmacies on the dashboard", fields: [] },
  { id: "scopes", title: "Who works where", fields: [] },
];
export const PLAN_FIELDS = [["fee", "Monthly fee (₹)"], ["commissionPct", "Commission (%)"], ["promoCredit", "Free promotion credit a month (₹)"], ["perks", "What's included"]] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
export const getPath = (o: Any, path: string): Any => path.split(".").reduce((x, k) => (x == null ? x : x[k]), o);
export function setPath<T>(o: T, path: string, v: unknown): T {
  const [k, ...rest] = path.split(".");
  const cur = (o as Any)?.[k];
  return { ...(o as Any), [k]: rest.length ? setPath(cur ?? {}, rest.join("."), v) : v };
}
const show = (v: unknown, kind?: FieldKind) => (kind === "bool" ? (v ? "On" : "Off") : v === undefined || v === null || v === "" ? "–" : String(v));

export type Names = { pharmacies: Record<string, string>; staff: Record<string, string> };
export type Flat = { key: string; label: string; section: string; value: string };

/** One line per setting, in words, so two versions can be compared. */
export function flatten(s: Settings, names: Names): Flat[] {
  const out: Flat[] = [];
  for (const sec of SECTIONS) for (const f of sec.fields) out.push({ key: f.path, label: f.label, section: sec.title, value: show(getPath(s, f.path), f.kind) });
  for (const p of s.business?.plans ?? []) {
    out.push({ key: `plan.${p.id}.name`, label: `Plan name (${p.id})`, section: "Pharmacy business and rider pay", value: show(p.name) });
    for (const [k, label] of PLAN_FIELDS) out.push({ key: `plan.${p.id}.${k}`, label: `${p.name} plan · ${label}`, section: "Pharmacy business and rider pay", value: show(p[k]) });
  }
  const ph = (ids: string[]) => ids.map((id) => names.pharmacies[id] ?? id).sort().join(", ") || "none";
  for (const c of s.cities ?? []) {
    out.push({ key: `city.${c.id || c.name}`, label: `City ${c.id || "(new)"}`, section: "Cities and zones", value: c.name });
    for (const z of c.zones) out.push({ key: `zone.${z.id || `${c.id}-${z.name}`}`, label: `${c.name} · zone ${z.name}`, section: "Cities and zones", value: ph(z.pharmacies) });
  }
  out.push({ key: "dashboardStores", label: "Pharmacies on the dashboard", section: "Pharmacies on the dashboard", value: ph(s.dashboardStores ?? []) });
  const cityName = (id?: string) => s.cities.find((c) => c.id === id)?.name ?? id;
  const zoneName = (id: string) => s.cities.flatMap((c) => c.zones).find((z) => z.id === id)?.name ?? id;
  for (const [id, name] of Object.entries(names.staff)) {
    const sc = s.scopes?.[id] ?? {};
    out.push({ key: `scope.${id}`, label: `${name} works in`, section: "Who works where", value: sc.city ? `${cityName(sc.city)}${sc.zones?.length ? ` · ${sc.zones.map(zoneName).join(", ")}` : " · whole city"}` : "Every city" });
  }
  return out;
}

export type Change = { key: string; label: string; section: string; from: string; to: string };
/** What differs between two versions, in words. */
export function settingsChanges(a: Settings, b: Settings, names: Names): Change[] {
  const fa = new Map(flatten(a, names).map((x) => [x.key, x]));
  const fb = flatten(b, names);
  const out: Change[] = [];
  for (const x of fb) { const y = fa.get(x.key); if (!y || y.value !== x.value) out.push({ key: x.key, label: x.label, section: x.section, from: y?.value ?? "–", to: x.value }); fa.delete(x.key); }
  for (const y of fa.values()) out.push({ key: y.key, label: y.label, section: y.section, from: y.value, to: "removed" });
  return out;
}
