/**
 * Order Control Tower: which live orders need a person, and how urgently.
 *
 * Pure functions with no imports, so they can be tested on their own (`npm test`). Nothing here changes an order:
 * the tower only raises problems. Every timer comes from Settings (city managers can change them); TIMERS are the
 * starting values from the spec.
 *
 * Order-level rules live here. Store-level (a pharmacy ignoring offers, E14) and rider-level (cash over the limit,
 * E15) problems are worked out in service.ts, which can see across orders.
 */

export type Level = "red" | "amber" | "grey";
export type Rule =
  | "confirm" | "customer" | "rx" | "rider" | "pickup" | "gps" | "riderfail" | "late" | "delayed" | "stuck"
  | "cold" | "coldtemp" | "otp" | "sos" | "unreachable" | "returning" | "approval" | "storequiet" | "cash";

/** Spec rule code for each rule, shown beside the problem so the team can look it up. */
export const RULE_CODE: Record<Rule, string> = {
  confirm: "E1", customer: "E2", rx: "E3", rider: "E5", pickup: "E6", gps: "E7", cold: "E8", riderfail: "E9", unreachable: "E9", returning: "E9",
  late: "E10", delayed: "E10", coldtemp: "E17", otp: "E12", sos: "E13", storequiet: "E14", cash: "E15", stuck: "E16", approval: "A1",
};

/** Starting timers (minutes unless the name says otherwise). Express orders use the `Fast` values. */
export const TIMERS = {
  confirmAmber: 4, confirmRed: 8, confirmFastAmber: 3, confirmFastRed: 6,
  customerAmber: 5,
  rxAmber: 10,
  riderAmber: 8, riderRed: 15, riderFastAmber: 5, riderFastRed: 10,
  pickupAmber: 15,
  gpsStale: 5,
  promiseWarn: 5,
  stuckHours: 12,
  coldWarn: 35, coldLimit: 45,
  unreachableWait: 10,
  otpMaxTries: 3,
  offerFirstSec: 90, offerNextSec: 60,
  quietMisses: 3, quietWindow: 30,
};
export type Timers = typeof TIMERS;

type Person = { name: string; phone: string };
export type RuleParcel = { n: number; stage: number; stageAt?: number[]; rider?: Person; delayed?: boolean; cancelled?: boolean; rx?: boolean };
export type RuleOrder = {
  id: string; at: number; speed?: string; eta?: number; stage?: number; stageAt?: number[]; status?: string;
  rxPending?: boolean; issue?: { kind: string; id?: string; ph: string; at: number }; delayed?: boolean; failNote?: string;
  rider?: Person; parcels?: RuleParcel[];
  /** Must stay cold: delivered within `coldLimit` minutes of leaving the pharmacy fridge. */
  coldChain?: boolean;
  /** Cold-box temperatures (°C): at packing, from a logger, at pickup and at hand-over. Outside 2–8 °C is a breach. */
  cold?: { at: number; temp: number; where: string; by?: string }[];
  /** Set when MedMate (with the pharmacist) decided what to do after an out-of-range reading. Earlier breaches are handled. */
  coldCleared?: { at: number; by: string; why: string; decision: "deliver" | "return" };
  /** Wrong delivery codes entered by the rider; `otpLocked` after `otpMaxTries`. */
  otpFails?: number; otpLocked?: boolean;
  /** The rider pressed SOS on this trip. */
  sos?: { at: number; by: string; lat?: number; lng?: number; cleared?: boolean };
  /** The rider is at the door and can't reach the customer; `returning` once a lead approved taking it back. */
  unreachable?: { at: number; calls?: number };
  returning?: { at: number; by: string };
};
export type Problem = { id: string; orderId: string; parcel?: number; rule: Rule; code: string; level: Level; title: string; since: number; target?: { kind: "store" | "rider"; id: string } };

const MIN = 60_000;

/** "7 min", "2 h 5 min" or "3 days": how long, in words people read at a glance. */
export function dur(ms: number) {
  const m = Math.max(0, Math.floor(ms / MIN));
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.floor(m / 1440)} days`;
}

/** The order's stage: its own, or that of the furthest-behind parcel still coming. Orders without a stage count as placed. */
export function stageOf(o: RuleOrder): number {
  const live = (o.parcels ?? []).filter((p) => !p.cancelled);
  if (o.parcels?.length) return live.length ? Math.min(...live.map((p) => p.stage)) : 3;
  return o.stage ?? 0;
}

/** Latest time the quoted window allows (same rule as the customer app's `etaDeadline`), or null for scheduled orders. */
export function deadlineOf(o: RuleOrder, storeEta: number): number | null {
  if (o.speed === "scheduled") return null;
  const eta = o.eta ?? storeEta;
  return o.at + (o.speed === "express" ? eta : eta + 35) * MIN;
}

export const isLive = (o: RuleOrder) => o.status !== "cancelled" && stageOf(o) < 3;

type Ctx = { now: number; storeEta: number; riderLocAt?: number | null; timers?: Timers };

/** Every problem on one order right now, most urgent first. A healthy order returns an empty list. */
export function problemsFor(o: RuleOrder, ctx: Ctx): Problem[] {
  if (!isLive(o)) return [];
  const { now } = ctx;
  const T = ctx.timers ?? TIMERS;
  const out: Problem[] = [];
  const add = (rule: Rule, level: Level, title: string, since: number, parcel?: number) =>
    out.push({ id: `${o.id}:${parcel ?? 0}:${rule}`, orderId: o.id, parcel, rule, code: RULE_CODE[rule], level, title, since });
  const fast = o.speed === "express";

  // Long-unfinished orders (usually a test order or one nobody closed) get a single problem, not every timer at once.
  if (o.speed !== "scheduled" && now - o.at >= T.stuckHours * 3600_000) {
    add("stuck", "amber", `Unfinished for ${dur(now - o.at)}: still "${["placed", "packing", "out for delivery"][stageOf(o)] ?? "open"}"`, o.at);
    return out;
  }

  // Safety first: these outrank everything else on the order.
  if (o.sos && !o.sos.cleared) add("sos", "red", `${o.sos.by || "The rider"} pressed SOS`, o.sos.at);
  const hot = coldBreaches(o);
  if (hot.length) {
    const r = hot[hot.length - 1];
    add("coldtemp", "red", `Cold-chain breach: ${r.temp}°C at ${r.where === "device" ? "logger reading" : r.where} (must stay 2–8°C). Do not hand over: hold, call the pharmacist`, r.at);
  }
  if (o.otpLocked) add("otp", "red", `Delivery code entered wrong ${o.otpFails ?? T.otpMaxTries} times: check who is at the door`, now);

  // Order-wide: the customer must answer, a prescription is waiting, or the promise is slipping.
  if (o.issue) {
    const age = now - o.issue.at;
    add("customer", age >= T.customerAmber * MIN ? "amber" : "grey", `Waiting for the customer to answer (${dur(age)})`, o.issue.at);
  }
  if (o.rxPending && stageOf(o) === 0) {
    const age = now - o.at;
    add("rx", age >= T.rxAmber * MIN ? "amber" : "grey", `Prescription not verified yet (${dur(age)})`, o.at);
  }
  const due = deadlineOf(o, ctx.storeEta);
  if (due !== null && !o.returning) {
    if (now > due) add("late", "red", `Late by ${dur(now - due)}`, due);
    else if (now > due - T.promiseWarn * MIN) add("late", "amber", `Promise at risk: due in ${dur(Math.max(due - now, MIN))}`, due - T.promiseWarn * MIN);
  }

  // Each parcel (or the order itself when it is a single delivery) moves on its own.
  const units: RuleParcel[] = o.parcels?.length
    ? o.parcels.filter((p) => !p.cancelled)
    : [{ n: 0, stage: o.stage ?? 0, stageAt: o.stageAt, rider: o.rider, delayed: o.delayed, rx: !!o.rxPending }];
  for (const p of units) {
    const n = o.parcels?.length ? p.n : undefined;
    const at = (i: number) => p.stageAt?.[i] ?? (i === 0 ? o.at : null);
    const label = n ? `Parcel ${n}: ` : "";
    if (p.stage === 0) {
      if (o.issue || (o.rxPending && (n === undefined || p.rx))) continue; // someone else is holding it
      const age = now - (at(0) ?? o.at);
      const [amber, red] = fast ? [T.confirmFastAmber, T.confirmFastRed] : [T.confirmAmber, T.confirmRed];
      if (age >= amber * MIN) add("confirm", age >= red * MIN ? "red" : "amber", `${label}Pharmacy has not confirmed (${dur(age)})`, at(0) ?? o.at, n);
    } else if (p.stage === 1) {
      const since = at(1) ?? o.at;
      const age = now - since;
      if (!p.rider) {
        const [amber, red] = fast ? [T.riderFastAmber, T.riderFastRed] : [T.riderAmber, T.riderRed];
        if (age >= amber * MIN) add("rider", age >= red * MIN ? "red" : "amber", `${label}No rider yet (${dur(age)} in packing)`, since, n);
      } else if (age >= T.pickupAmber * MIN) add("pickup", "amber", `${label}${p.rider.name} has not picked up (${dur(age)})`, since, n);
    } else if (p.stage === 2) {
      const since = at(2) ?? o.at;
      const single = !o.parcels?.length;
      if (single && o.returning) add("returning", "grey", `Going back to the pharmacy (approved by ${o.returning.by})`, o.returning.at);
      else if (single && o.unreachable) {
        const wait = now - o.unreachable.at;
        const due_ = wait >= T.unreachableWait * MIN;
        add("unreachable", due_ ? "amber" : "grey", due_ ? `Customer not reachable for ${dur(wait)}: approve return to pharmacy` : `Rider can't reach the customer (waiting ${dur(wait)} of ${T.unreachableWait} min)`, o.unreachable.at);
      } else if (single && o.failNote && o.delayed) add("riderfail", "red", `Rider can't complete: ${o.failNote}`, since);
      else if (p.delayed) add("delayed", "grey", `${label}Delay shown to the customer`, since, n);
      else if (single) {
        const fresh = ctx.riderLocAt != null && now - ctx.riderLocAt < T.gpsStale * MIN;
        if (!fresh && now - since >= T.gpsStale * MIN) add("gps", "amber", `No live location from ${p.rider?.name ?? "the rider"} for ${dur(now - Math.max(since, ctx.riderLocAt ?? 0))}`, since);
      }
      if (o.coldChain && !o.returning) {
        const outFor = now - since;
        if (outFor >= T.coldWarn * MIN) add("cold", "red", outFor >= T.coldLimit * MIN ? `${label}Cold-chain limit passed: ${dur(outFor)} since pickup (limit ${T.coldLimit} min)` : `${label}Cold-chain parcel ${dur(outFor)} since pickup (limit ${T.coldLimit} min)`, since + T.coldWarn * MIN, n);
      }
    }
    if (p.stage < 2 && p.delayed) add("delayed", "grey", `${label}Delay shown to the customer`, at(p.stage) ?? o.at, n);
  }
  return out.sort(byUrgency);
}

const RANK: Record<Level, number> = { red: 0, amber: 1, grey: 2 };
/** Red before amber before grey; within a level, the one waiting longest first. */
export const byUrgency = (a: Problem, b: Problem) => RANK[a.level] - RANK[b.level] || a.since - b.since;

/** A claim lasts this long after the agent's last action on it, so a problem is never stuck with someone who left. */
export const CLAIM_MS = 5 * MIN;

/** Cold-chain readings outside 2–8 °C that MedMate hasn't decided on yet. While any exist the hand-over is held. */
export function coldBreaches(o: { cold?: { at: number; temp: number; where: string; by?: string }[]; coldCleared?: { at: number } }) {
  const after = o.coldCleared?.at ?? 0;
  return (o.cold ?? []).filter((r) => (r.temp < 2 || r.temp > 8) && r.at > after);
}
