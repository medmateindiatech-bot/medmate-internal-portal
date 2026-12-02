import { dbDel, dbGet, dbGetMany, dbList, dbSet } from "../db";
import { createUser, loadUser, saveUser } from "../user";
import { deliveryFee, EXPRESS_FEE, HANDLING, PHARMACIES, pharmacy, priceAt, product, TWO_PARTNER_FEE } from "@/lib/data";
import { km, payFor } from "../ops-math";
import type { H1Entry } from "../register";
import { cancelText, creditText } from "./messages";
import { deadlineOf, TIMERS } from "./rules";
import { getSettings } from "./settings";

/**
 * Demo order HISTORY for the control tower: about 60 days of finished orders (delivered, cancelled, late, cold-chain,
 * prescription, two-parcel, returned, refused at the door) for 8 sample customers (+91 9000000701 to 708), so Reports,
 * Business, Customers, Riders, Payments, Returns, Delivery times, Compliance and Fraud checks all have something to
 * show. Every order is finished (none is live), so nothing here wakes the offer, dispatch or escalation timers.
 *
 * Data only: no message is sent, no payment is made. Randomness is seeded, so two runs differ only in the dates.
 * Running it again resets everything it made, found by its own marks, and leaves everything else alone:
 *   users          the 8 sample customers (overwritten whole)
 *   tower          prob:<day>:NM-TH…  ·  log:<day>:<time>-dh<hex>  ·  olog:NM-TH…
 *   cases          refund:<time>-dh<nnnn>
 *   compliance     h1:<day>:NM-TH…:<ph>  ·  rxsha:<hash of DEMO_RX_FILE>
 *   dispatch       duty:<rider>:… with `demo: true`
 *   partners       pay:<rider>:… with `demo: true`  ·  rider:<phone> with `demo: true` (never one a person wrote)
 *   riders         deposits with `demo: true` inside each rider's record (the rest of the record is kept)
 *   stock          out-of-stock entries with `demo: true` (the rest of each pharmacy's list is kept)
 */

const MIN = 60_000, HOUR = 3_600_000, DAY = 864e5;
const ymd = (t: number) => new Date(t + 5.5 * HOUR).toISOString().slice(0, 10);
const midnightIST = (t: number) => Date.parse(`${ymd(t)}T00:00:00+05:30`);
const DEMO_RX_FILE = "e3b6c1d2a4f5960718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f"; // a made-up file hash, shared by two accounts
const ID_PREFIX = "NM-TH";

// ------------------------------------------------------------------ seeded randomness
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const between = (r: Rand, a: number, b: number) => a + r() * (b - a);
const int = (r: Rand, a: number, b: number) => Math.floor(between(r, a, b + 1));
const chance = (r: Rand, p: number) => r() < p;
function weighted<T>(r: Rand, list: [T, number][]): T {
  const sum = list.reduce((s, [, w]) => s + w, 0);
  let x = r() * sum;
  for (const [v, w] of list) { if ((x -= w) <= 0) return v; }
  return list[list.length - 1][0];
}

// ------------------------------------------------------------------ people
type Person = { name: string; phone: string };
type Addr = { id: string; label: string; icon: string; line: string; pin: string; lat: number; lng: number };
type Cust = { phone: string; name: string; email: string; dob: string; gender: string; sinceDays: number; weight: number; phs: [string, number][]; addresses: Addr[]; diabetic?: boolean; firstDay?: number };

const HSR_FLAT = "Flat 3B, Sobha Lotus Apartments, 7th Cross, HSR Layout Sector 2, Bengaluru 560102";
const CUSTOMERS: Cust[] = [
  { phone: "9000000701", name: "Ananya Rao", email: "ananya.rao@example.com", dob: "1991-04-12", gender: "female", sinceDays: 160, weight: 1.2, phs: [["lp", 3], ["ss", 2], ["hf", 1]],
    addresses: [
      { id: "a1", label: "Home", icon: "home", line: "Flat 204, Brigade Gardenia, 15th Cross, JP Nagar 7th Phase, Bengaluru 560078", pin: "560078", lat: 12.8936, lng: 77.585 },
      { id: "a2", label: "Parents", icon: "home", line: "14, 2nd Cross, Banashankari 2nd Stage, Bengaluru 560070", pin: "560070", lat: 12.9255, lng: 77.5468 },
    ] },
  { phone: "9000000702", name: "Karthik Shetty", email: "karthik.s@example.com", dob: "1979-09-30", gender: "male", sinceDays: 210, weight: 1.1, phs: [["ss", 3], ["na", 2], ["lp", 1]], diabetic: true,
    addresses: [
      { id: "a1", label: "Home", icon: "home", line: "37, 4th Main, Jayanagar 9th Block, Bengaluru 560069", pin: "560069", lat: 12.9225, lng: 77.5905 },
      { id: "a2", label: "Office", icon: "work", line: "Salarpuria Tower, 80 Feet Rd, Koramangala 7th Block, Bengaluru 560095", pin: "560095", lat: 12.9365, lng: 77.613 },
    ] },
  { phone: "9000000703", name: "Priya Nair", email: "priya.nair@example.com", dob: "1996-01-18", gender: "female", sinceDays: 27, weight: 0.9, phs: [["cc", 3], ["hf", 1.5], ["jm", 1]], firstDay: 26,
    addresses: [{ id: "a1", label: "Home", icon: "home", line: HSR_FLAT, pin: "560102", lat: 12.9105, lng: 77.645 }] },
  { phone: "9000000704", name: "Mohammed Irfan", email: "irfan.m@example.com", dob: "1988-07-03", gender: "male", sinceDays: 120, weight: 1.3, phs: [["jm", 3], ["hf", 1], ["cc", 1]],
    addresses: [{ id: "a1", label: "Home", icon: "home", line: "12, 2nd Cross, Ejipura Main Rd, Koramangala 8th Block, Bengaluru 560095", pin: "560095", lat: 12.934, lng: 77.619 }] },
  { phone: "9000000705", name: "Lakshmi Venkatesh", email: "lakshmi.v@example.com", dob: "1958-11-21", gender: "female", sinceDays: 300, weight: 1.2, phs: [["na", 3], ["ss", 2]], diabetic: true,
    addresses: [{ id: "a1", label: "Home", icon: "home", line: "88, 3rd Main, Gandhi Bazaar, Basavanagudi, Bengaluru 560004", pin: "560004", lat: 12.9417, lng: 77.5728 }] },
  { phone: "9000000706", name: "Rahul Menon", email: "rahul.menon@example.com", dob: "1993-02-08", gender: "male", sinceDays: 75, weight: 0.8, phs: [["mk", 3], ["jm", 2], ["cc", 1]],
    addresses: [{ id: "a1", label: "Home", icon: "home", line: "22, 6th Cross, Indiranagar 2nd Stage, Bengaluru 560038", pin: "560038", lat: 12.9784, lng: 77.6408 }] },
  { phone: "9000000707", name: "Sneha Kulkarni", email: "sneha.k@example.com", dob: "1999-05-27", gender: "female", sinceDays: 95, weight: 1.0, phs: [["hf", 3], ["ss", 1], ["jm", 1]],
    addresses: [{ id: "a1", label: "Home", icon: "home", line: "5, 1st Main, BTM Layout 1st Stage, Bengaluru 560029", pin: "560029", lat: 12.918, lng: 77.6085 }] },
  { phone: "9000000708", name: "Arjun Reddy", email: "arjun.reddy@example.com", dob: "1994-12-02", gender: "male", sinceDays: 23, weight: 0.8, phs: [["cc", 2], ["jm", 2], ["mk", 1]], firstDay: 22,
    addresses: [
      { id: "a1", label: "Home", icon: "home", line: HSR_FLAT, pin: "560102", lat: 12.9105, lng: 77.645 },
      { id: "a2", label: "Office", icon: "work", line: "WeWork Galaxy, 43 Residency Rd, Shanthala Nagar, Bengaluru 560025", pin: "560025", lat: 12.97, lng: 77.608 },
    ] },
];

/** The 3 riders of the live demo (demo.ts) plus 2 more, by zone. Imran and Deepa can also sign in to the rider app locally. */
const RIDERS = {
  ravi: { name: "Ravi Kumar", phone: "9876501234" },
  imran: { name: "Imran Pasha", phone: "9845011122" },
  deepa: { name: "Deepa N", phone: "9741033344" },
  suresh: { name: "Suresh Gowda", phone: "9000000791" },
  manju: { name: "Manjunath S", phone: "9000000792" },
} as const satisfies Record<string, Person>;
type RiderId = keyof typeof RIDERS;
const OWN_RIDERS: RiderId[] = ["suresh", "manju"];
const SOUTH = new Set(["hf", "ss", "lp", "na"]);
const PAPERS: Record<RiderId, { dl: string; veh: string; dlExp: number; rcExp: number; insExp: number; police: number; joined: number; em: [string, string] }> = {
  ravi: { dl: "KA0120170034567", veh: "KA01HQ4521", dlExp: 900, rcExp: 1300, insExp: 210, police: -400, joined: -520, em: ["Savitha Kumar", "9000000781"] },
  imran: { dl: "KA0320180098123", veh: "KA03JM7710", dlExp: 640, rcExp: 980, insExp: 25, police: -300, joined: -410, em: ["Ayesha Pasha", "9000000782"] },
  deepa: { dl: "KA0520200045612", veh: "KA05KE2093", dlExp: 1400, rcExp: 1500, insExp: 300, police: -200, joined: -260, em: ["Nagaraj N", "9000000783"] },
  suresh: { dl: "KA5120190076345", veh: "KA51EX8812", dlExp: 1100, rcExp: -12, insExp: 160, police: -150, joined: -180, em: ["Shobha Gowda", "9000000784"] },
  manju: { dl: "KA0420210011876", veh: "KA04MN3367", dlExp: 18, rcExp: 700, insExp: 90, police: -60, joined: -95, em: ["Kavya S", "9000000785"] },
};

const STAFF = {
  asha: { by: "asha", name: "Asha R", role: "Desk agent" },
  vikram: { by: "vikram", name: "Vikram S", role: "Shift lead" },
  meera: { by: "meera", name: "Meera K", role: "City manager" },
};
type StaffId = keyof typeof STAFF;
const PRESCRIBERS = [{ name: "Dr. Kavitha Murthy", reg: "KMC 58213" }, { name: "Dr. Arvind Hegde", reg: "KMC 64190" }, { name: "Dr. Farah Siddiqui", reg: "KMC 70452" }];
const RX_DESK = { name: "Dr. Sameer Joshi", reg: "KMC 71834" };

// ------------------------------------------------------------------ products (ids from src/lib/data.ts PRODUCTS)
const OTC: [string, number][] = [["p1", 3], ["p2", 3], ["p5", 3], ["p4", 2], ["p7", 2], ["p8", 1.5], ["DR186576", 2], ["DR298216", 2], ["DR077275", 2], ["DR026873", 1], ["DR026901", 1], ["DR062518", 1], ["DR204607", 0.8], ["p10", 0.4], ["DR142298", 0.5], ["DR283068", 0.3]];
const RX: string[] = ["p9", "DRS003256", "p3", "p6", "DRS047449", "DRS088843", "DRS027329"];
const H1: string[] = ["ab6", "DRS176523", "DRS367431"];
const COLD: string[] = ["DRS334636", "DRS347113"];
const DECLINE = ["Out of stock", "Out of stock", "Too busy right now", "Can't read the prescription"];
const CUSTOMER_CANCEL = ["Ordered by mistake", "Taking too long", "Found it elsewhere", "Doctor did not prescribe", "Want to change items or address"];
const MEDMATE_CANCEL: [string, number][] = [["No pharmacy can supply it", 3], ["No rider available", 2], ["Customer asked to cancel", 2], ["Address outside the delivery area", 1], ["Payment problem", 1]];
const GOOD = ["On time", "Well packed", "Polite rider", "Right items"];
const BAD = ["Late", "Item missing", "Damaged pack", "Rude rider"];
const NOTES = ["Leave at the door", "Call before coming", "Ring the bell twice", "Hand to the security desk"];

// ------------------------------------------------------------------ order plan
type Outcome = "delivered" | "cust_cancel" | "mm_cancel" | "refused" | "unreachable" | "cold_return";
type RetSpec = { status: "reported" | "refunded" | "replacing" | "replaced" | "declined"; reason: "wrong" | "damaged" | "missing" | "expired"; want: "refund" | "replace"; note?: string; decision?: string; pickup?: boolean };
type Spec = {
  day: number; min: number; cust: number; at?: number;
  addr?: string; ph?: string; via?: string; speed?: "express" | "standard" | "scheduled"; pay?: "cod" | "upi" | "card";
  items?: [string, number][]; rx?: boolean; h1?: boolean; cold?: "ok" | "slow" | "cleared" | "breach";
  outcome?: Outcome; reason?: string; late?: boolean; rider?: RiderId; coupon?: string; firstOffer?: "timeout" | "declined" | "none";
  otp?: "fails" | "locked"; far?: number; ret?: RetSpec; unpaid?: boolean; handDelivered?: string; noRating?: boolean;
};

/** Forced cases, so every screen has at least one of each kind whatever the dice say. `cust` is the index in CUSTOMERS. */
const SCENARIOS: Spec[] = [
  // Returns: one in every status the code knows (all inside the default 7-day window).
  { day: 1, min: 11 * 60 + 5, cust: 4, ph: "na", pay: "cod", speed: "standard", items: [["p7", 1], ["p1", 2]], ret: { status: "reported", reason: "damaged", want: "refund", note: "Seal on the syrup bottle was broken" } },
  { day: 2, min: 18 * 60 + 40, cust: 1, ph: "ss", pay: "upi", items: [["DR026873", 1], ["p5", 1]], ret: { status: "replacing", reason: "expired", want: "replace", note: "Chyawanprash jar expires next month", pickup: true, decision: "Fresh jar coming with the rider, who will take the old one back" } },
  { day: 3, min: 10 * 60 + 20, cust: 4, ph: "na", pay: "cod", items: [["p4", 1], ["p2", 2]], ret: { status: "refunded", reason: "wrong", want: "refund", note: "Got Volini spray instead of the gel", pickup: true, decision: "Wrong pack sent; refunded to MedMate Money" } },
  { day: 4, min: 19 * 60 + 15, cust: 6, ph: "hf", pay: "upi", items: [["p8", 1], ["DR186576", 1]], ret: { status: "declined", reason: "damaged", want: "refund", note: "Box is dented", decision: "The photo shows only the outer box dented; the jar is sealed and fine to use" } },
  { day: 5, min: 9 * 60 + 50, cust: 4, ph: "ss", pay: "cod", items: [["p9", 2], ["p1", 1]], rx: false, ret: { status: "replaced", reason: "missing", want: "replace", note: "One strip of Metformin missing", decision: "Missing strip sent with the next rider" } },
  { day: 6, min: 20 * 60 + 10, cust: 0, ph: "lp", pay: "upi", items: [["p7", 1], ["p5", 2]], ret: { status: "refunded", reason: "wrong", want: "refund", note: "Sent Benadryl DR instead of the regular syrup", decision: "Refund to the original payment" } },
  // Two-parcel orders (two pharmacies, two riders).
  { day: 3, min: 17 * 60 + 30, cust: 6, ph: "hf", via: "ss", pay: "upi", items: [["p1", 2], ["DR298216", 1]] },
  { day: 8, min: 12 * 60 + 15, cust: 3, ph: "jm", via: "cc", pay: "card", items: [["p5", 1], ["DR204607", 1]] },
  { day: 13, min: 19 * 60 + 45, cust: 0, ph: "lp", via: "na", pay: "upi", items: [["DR026901", 1], ["p2", 2]] },
  { day: 19, min: 10 * 60 + 40, cust: 2, ph: "cc", via: "hf", pay: "upi", items: [["p4", 1], ["DR077275", 2]] },
  { day: 24, min: 18 * 60 + 5, cust: 1, ph: "ss", via: "lp", pay: "card", items: [["DR062518", 1], ["p1", 1]] },
  // Refused at the door, twice, by the same customer (fraud check "refused").
  { day: 9, min: 20 * 60 + 30, cust: 3, ph: "jm", pay: "cod", outcome: "refused", rider: "manju", items: [["p10", 1]] },
  { day: 17, min: 21 * 60 + 5, cust: 3, ph: "jm", pay: "cod", outcome: "refused", rider: "imran", items: [["DR204607", 1], ["p1", 2]] },
  { day: 14, min: 19 * 60 + 25, cust: 5, ph: "mk", pay: "cod", outcome: "unreachable", rider: "manju", items: [["p8", 1]] },
  // Cold chain: insulin pens.
  { day: 2, min: 9 * 60 + 35, cust: 4, ph: "na", cold: "ok", pay: "cod" },
  { day: 7, min: 18 * 60 + 50, cust: 1, ph: "ss", cold: "breach", pay: "upi", rider: "deepa" },
  { day: 9, min: 11 * 60 + 10, cust: 1, ph: "ss", cold: "ok", pay: "upi" },
  { day: 11, min: 17 * 60 + 20, cust: 4, ph: "na", cold: "slow", pay: "cod", rider: "ravi" },
  { day: 16, min: 10 * 60 + 5, cust: 4, ph: "ss", cold: "ok", pay: "cod" },
  { day: 20, min: 12 * 60 + 40, cust: 1, ph: "na", cold: "cleared", pay: "card", rider: "suresh" },
  { day: 23, min: 16 * 60 + 55, cust: 4, ph: "na", cold: "ok", pay: "cod" },
  // Delivery codes entered wrong (fraud check "otp"), one locked and marked delivered by hand.
  { day: 3, min: 13 * 60 + 15, cust: 6, ph: "hf", rider: "suresh", otp: "fails" },
  { day: 12, min: 20 * 60 + 50, cust: 0, ph: "lp", rider: "suresh", otp: "fails" },
  { day: 21, min: 9 * 60 + 20, cust: 1, ph: "ss", rider: "suresh", otp: "fails" },
  { day: 15, min: 19 * 60 + 35, cust: 6, ph: "hf", rider: "suresh", otp: "locked", pay: "upi", handDelivered: "Customer showed the order in the app and ID; code screen would not load" },
  { day: 8, min: 14 * 60 + 10, cust: 1, ph: "ss", rider: "deepa", handDelivered: "Rider's phone died at the door; customer confirmed on a call", pay: "upi" },
  // Marked delivered far from the address (fraud check "far").
  { day: 5, min: 21 * 60 + 15, cust: 3, ph: "jm", rider: "manju", far: 460, pay: "upi" },
  { day: 18, min: 20 * 60 + 40, cust: 5, ph: "mk", rider: "manju", far: 1250, pay: "card" },
  // First-order coupon from two numbers at one address (fraud check "coupon").
  { day: 26, min: 18 * 60 + 25, cust: 2, ph: "cc", coupon: "MEDMATE25", pay: "upi", items: [["DR062518", 1], ["p5", 1]] },
  { day: 22, min: 19 * 60 + 10, cust: 7, ph: "cc", coupon: "MEDMATE25", pay: "upi", addr: "a1", items: [["DR026873", 1], ["DR186576", 1]] },
  // Schedule H1 (register entries) and prescriptions.
  { day: 2, min: 12 * 60 + 30, cust: 0, ph: "lp", h1: true, pay: "upi" },
  { day: 6, min: 16 * 60 + 45, cust: 4, ph: "na", h1: true, pay: "cod" },
  { day: 11, min: 10 * 60 + 15, cust: 3, ph: "jm", h1: true, pay: "upi" },
  { day: 19, min: 20 * 60 + 5, cust: 6, ph: "hf", h1: true, pay: "cod" },
  { day: 10, min: 11 * 60 + 45, cust: 2, ph: "cc", rx: true, outcome: "cust_cancel", reason: "Doctor did not prescribe", pay: "upi" },
  // MedMate cancellations, one per reason at least.
  { day: 4, min: 21 * 60 + 40, cust: 5, ph: "mk", outcome: "mm_cancel", reason: "No pharmacy can supply it", firstOffer: "declined", items: [["DR283068", 1]] },
  { day: 10, min: 22 * 60 + 5, cust: 3, ph: "jm", outcome: "mm_cancel", reason: "No rider available", pay: "cod" },
  { day: 13, min: 15 * 60 + 25, cust: 7, ph: "cc", outcome: "mm_cancel", reason: "Payment problem", pay: "upi" },
  { day: 21, min: 18 * 60 + 15, cust: 0, ph: "lp", outcome: "mm_cancel", reason: "Address outside the delivery area", addr: "a2" },
  { day: 6, min: 13 * 60 + 5, cust: 6, ph: "hf", outcome: "mm_cancel", reason: "Customer asked to cancel" },
  { day: 16, min: 20 * 60 + 20, cust: 1, ph: "ss", outcome: "mm_cancel", reason: "No pharmacy can supply it", firstOffer: "declined" },
  // Prepaid orders with no payment reference (Payments: "unpaid").
  { day: 2, min: 15 * 60 + 50, cust: 5, ph: "jm", pay: "upi", unpaid: true },
  { day: 9, min: 13 * 60 + 35, cust: 2, ph: "cc", pay: "card", unpaid: true },
  { day: 15, min: 11 * 60 + 25, cust: 7, ph: "jm", pay: "upi", unpaid: true, addr: "a2" },
  // Recent large cash orders for Manjunath, who has not handed in the last days' cash (E15 and fraud check "cash").
  { day: 2, min: 19 * 60 + 5, cust: 5, ph: "mk", pay: "cod", rider: "manju", items: [["DR204293", 1]] },
  { day: 1, min: 20 * 60 + 25, cust: 3, ph: "jm", pay: "cod", rider: "manju", items: [["p10", 1], ["p7", 1]] },
  { day: 1, min: 12 * 60 + 50, cust: 7, ph: "jm", pay: "cod", rider: "manju", addr: "a2", items: [["DR283068", 1], ["p5", 2]] },
  // Late on purpose (Reports: on time, problems, credits).
  { day: 4, min: 18 * 60 + 35, cust: 1, ph: "ss", late: true, speed: "express" },
  { day: 12, min: 19 * 60 + 55, cust: 3, ph: "jm", late: true },
  { day: 20, min: 20 * 60 + 15, cust: 4, ph: "na", late: true, pay: "cod" },
];

const HOURS: [number, number][] = [[8, 3], [9, 6], [10, 8], [11, 7], [12, 5], [13, 5], [14, 4], [15, 4], [16, 4], [17, 5], [18, 7], [19, 9], [20, 9], [21, 6], [22, 2]];

function makePlan(now: number): Spec[] {
  const r = seeded(20261203);
  const out: Spec[] = [];
  // 60 days, so "compare with the period before" and "last month" have something to compare; the older month is a
  // little quieter, as a growing service would be.
  for (let day = 59; day >= 0; day--) {
    const n = day >= 30 ? int(r, 3, 10) : int(r, 4, 12);
    for (let i = 0; i < n; i++) {
      const min = weighted(r, HOURS) * 60 + int(r, 0, 59);
      let cust = weighted(r, CUSTOMERS.map((c, k) => [k, c.weight] as [number, number]));
      // Customers who joined during the month order only after their first (coupon) order.
      if ((CUSTOMERS[cust].firstDay ?? 99) <= day) cust = (cust + 1) % CUSTOMERS.length;
      if ((CUSTOMERS[cust].firstDay ?? 99) <= day) cust = 0;
      out.push({ day, min, cust });
    }
  }
  out.push(...SCENARIOS.map((s) => ({ ...s })));
  const sr = seeded(777);
  for (const s of out) s.at = midnightIST(now - s.day * DAY) + s.min * MIN + int(sr, 0, 59) * 1000;
  // Everything must be finished by now: drop today's orders too recent to have been delivered.
  return out.filter((s) => s.at! + (s.speed === "scheduled" ? 5 : 3) * HOUR < now).sort((a, b) => a.at! - b.at!);
}

// ------------------------------------------------------------------ record shapes
type Line = { id: string; qty: number; price: number; ph: string };
type Cold = { at: number; temp: number; where: "pack" | "pickup" | "device" | "delivery"; by: string; box?: string };
type Off = { round: number; sentAt: number; until: number; answer?: "accepted" | "declined" | "timeout"; reason?: string; at?: number; by?: string };
type Parcel = { n: number; stops: string[]; ids: string[]; eta: number; amount: number; wallet: number; rx: boolean; stage: 3; stageAt: number[]; rider: Person };
type Ret = { id: string; at: number; items: { id: string; qty: number }[]; reason: string; want: string; note?: string; status: string; amount?: number; refundTo?: "wallet" | "original"; pickup?: boolean; pickedAt?: number; pickedBy?: Person; decidedAt?: number; decision?: string };
type Ord = {
  id: string; at: number; phId: string; lines: Line[]; total: number; pay: string; speed: string; eta: number; dest: string; code: string;
  stage: number; stageAt: number[]; via?: string; parcels?: Parcel[]; status?: "cancelled"; cancelledAt?: number; cancelledBy?: "medmate"; cancelReason?: string;
  offers?: Record<string, Off>; packed?: Record<string, { at: number; by: string; rxChecked?: boolean }>; batches?: Record<string, { id: string; qty: number; batch: string; exp: string }[]>;
  pickupCode?: string; rider?: Person; cash?: { amount: number; at: number; by: Person }; paid?: { ref: string; at: number; sample?: true };
  rating?: { stars: number; tags: string[]; at: number }; ret?: Ret; rxId?: string; rxPending?: boolean; coldChain?: boolean; cold?: Cold[];
  coldCleared?: { at: number; by: string; why: string; decision: "deliver" | "return" }; otpFails?: number; otpLocked?: boolean; deliveredFarM?: number;
  failNote?: string; delayed?: boolean; unreachable?: { at: number; calls: number }; returning?: { at: number; by: string; reason?: string; back?: number };
  walletUsed?: number; coupon?: string; discount?: number; delivery?: number; handling?: number; note?: string; mmMsg?: { at: number; kind: "cancel" | "credit" | "return"; text: string };
};
type Prob = { at: number; rule: string; level: "red" | "amber"; orderId: string; parcel?: number };
type Log = { at: number; by: string; name: string; role: string; action: string; orderId?: string; parcel?: number; detail?: string; amount?: number };
type RxDoc = { id: string; meds: string[]; at: number; prescriber: { name: string; reg: string }; rxDate: string; verifiedAt: number };

// ------------------------------------------------------------------ the seed
export async function seedDemoHistory(now: number): Promise<Record<string, number>> {
  const settings = await getSettings();
  const T = settings.timers ?? TIMERS;
  await clearOld();

  const r = seeded(4242);
  const plan = makePlan(now);
  const orders: Ord[][] = CUSTOMERS.map(() => []);
  const rxDocs: (RxDoc | null)[] = CUSTOMERS.map(() => null);
  const wallet = CUSTOMERS.map(() => 0);
  const probs: Prob[] = [];
  const logs: Log[] = [];
  const h1: H1Entry[] = [];
  const firstDone = new Set<number>();
  const addrOfOrder = new Map<string, Addr>();
  let seq = 0;

  const log = (who: StaffId, at: number, action: string, orderId: string | undefined, detail: string, amount?: number) => {
    if (at < now) logs.push({ at, ...STAFF[who], action, ...(orderId ? { orderId } : {}), detail, ...(amount !== undefined ? { amount } : {}) });
  };
  const problem = (at: number, rule: string, level: "red" | "amber", orderId: string, follow?: { who: StaffId; action: string; detail: string; amount?: number }, parcel?: number) => {
    if (at >= now) return;
    probs.push({ at, rule, level, orderId, ...(parcel ? { parcel } : {}) });
    // Most problems get a first staff action within a few minutes (Reports: time to first action).
    if (follow && chance(r, 0.85)) log(follow.who, at + between(r, 0.4, 6.5) * MIN, follow.action, orderId, follow.detail, follow.amount);
  };
  const riderFor = (ph: string): RiderId => (SOUTH.has(ph) ? weighted<RiderId>(r, [["ravi", 1], ["deepa", 1.2], ["suresh", 1]]) : weighted<RiderId>(r, [["imran", 1.2], ["manju", 1], ["ravi", 0.4]]));
  const known = new Set(PHARMACIES.map((p) => p.id));

  for (const s of plan) {
    const c = CUSTOMERS[s.cust];
    const id = `${ID_PREFIX}${String(++seq).padStart(4, "0")}`;
    const at = s.at!;
    const addr = c.addresses.find((a) => a.id === s.addr) ?? (c.addresses.length > 1 && chance(r, 0.2) ? c.addresses[1] : c.addresses[0]);
    let phId = s.ph ?? weighted(r, c.phs);
    if (!known.has(phId)) phId = "hf";
    const ph = pharmacy(phId);
    const twoParcel = !!s.via && known.has(s.via);
    const cold = s.cold ?? (c.diabetic && !s.items && !s.outcome && !twoParcel && chance(r, 0.07) ? "ok" : undefined);
    const speed = s.speed ?? (cold ? "standard" : weighted(r, [["standard", 6.8], ["express", 2.6], ["scheduled", 0.6]] as ["standard" | "express" | "scheduled", number][]));
    const pay = s.pay ?? weighted(r, [["cod", 4], ["upi", 4.5], ["card", 1.5]] as ["cod" | "upi" | "card", number][]);
    const outcome: Outcome = s.outcome ?? (s.ret || cold || twoParcel || s.otp || s.far || s.handDelivered || s.late || s.unpaid || s.coupon ? "delivered" : weighted(r, [["delivered", 88], ["cust_cancel", 5], ["mm_cancel", 7]] as [Outcome, number][]));
    // MedMate's reason is chosen up front: it decides how far the order got. No "payment problem" on a cash order.
    const mmReason = outcome !== "mm_cancel" ? undefined : s.reason ?? weighted(r, MEDMATE_CANCEL.filter(([x]) => pay !== "cod" || x !== "Payment problem"));

    // Basket.
    const picks: [string, number][] = s.items ? [...s.items] : [];
    if (!s.items) {
      const n = weighted(r, [[1, 4], [2, 4], [3, 2], [4, 1]] as [number, number][]);
      while (picks.length < n) {
        const pid = weighted(r, OTC);
        if (!picks.some(([x]) => x === pid)) picks.push([pid, (product(pid)?.price ?? 0) > 300 ? 1 : int(r, 1, 3)]);
      }
    }
    const wantRx = s.rx ?? (!s.items && chance(r, 0.15));
    if (wantRx && !s.items) picks.push([RX[int(r, 0, RX.length - 1)], int(r, 1, 3)]);
    if (s.h1 || (!s.items && !s.outcome && chance(r, 0.03))) picks.push([H1[int(r, 0, H1.length - 1)], 1]);
    if (cold) picks.unshift([COLD[int(r, 0, COLD.length - 1)], 1]);
    const lines: Line[] = picks.filter(([pid]) => product(pid)).map(([pid, qty], i) => {
      const lp = twoParcel && i % 2 === 1 ? s.via! : phId;
      return { id: pid, qty, price: priceAt(product(pid)!, pharmacy(lp)), ph: lp };
    });
    const hasRx = lines.some((l) => product(l.id)?.rx);
    const isH1 = lines.some((l) => product(l.id)?.sched === "H1");

    // Bill.
    const subtotal = lines.reduce((t, l) => t + l.price * l.qty, 0);
    const otc = lines.filter((l) => !product(l.id)?.rx).reduce((t, l) => t + l.price * l.qty, 0);
    const first = !firstDone.has(s.cust); firstDone.add(s.cust);
    const coupon = s.coupon ?? (first && c.firstDay !== undefined ? "MEDMATE25" : !s.items && chance(r, 0.06) ? weighted(r, [["FLAT50", 1], ["FREEDEL", 1]] as [string, number][]) : undefined);
    let delivery = twoParcel ? deliveryFee(ph, subtotal) + TWO_PARTNER_FEE : deliveryFee(ph, subtotal);
    if (speed === "express") delivery += EXPRESS_FEE;
    const discount = coupon === "MEDMATE25" ? Math.round(otc * 0.25) : coupon === "FLAT50" && otc >= 399 ? 50 : 0;
    if (coupon === "FREEDEL") delivery = 0;
    const before = Math.max(0, subtotal - discount + delivery + HANDLING);
    const walletUsed = wallet[s.cust] >= 20 && chance(r, 0.3) ? Math.min(wallet[s.cust], before, int(r, 2, 6) * 10) : 0;
    wallet[s.cust] -= walletUsed;
    const total = before - walletUsed;

    const o: Ord = {
      id, at, phId, lines, total, pay, speed, eta: ph.eta, dest: addr.id, code: String(int(r, 1000, 9999)), stage: 0, stageAt: [at],
      ...(coupon ? { coupon } : {}), ...(discount ? { discount } : {}), delivery, handling: HANDLING, ...(walletUsed ? { walletUsed } : {}),
      ...(chance(r, 0.12) ? { note: NOTES[int(r, 0, NOTES.length - 1)] } : {}), ...(cold ? { coldChain: true } : {}),
    };
    if (twoParcel) o.via = s.via;
    const addrs = c.addresses;
    addrOfOrder.set(id, addrs.find((a) => a.id === o.dest) ?? addrs[0]);

    // Offer to the pharmacy: usually accepted in under 90 s; sometimes missed or declined and the customer picks another.
    const offers: Record<string, Off> = {};
    let t = at;
    const firstOffer = s.firstOffer ?? (!twoParcel && !s.items && chance(r, 0.1) ? (chance(r, 0.55) ? "timeout" : "declined") : "none");
    if (firstOffer !== "none" && !twoParcel) {
      const other = c.phs.map(([p]) => p).find((p) => p !== phId && known.has(p)) ?? (phId === "hf" ? "ss" : "hf");
      const answered = firstOffer === "timeout" ? at + T.offerFirstSec * 1000 : at + between(r, 20, 80) * 1000;
      offers[other] = { round: 1, sentAt: at, until: at + T.offerFirstSec * 1000, answer: firstOffer, at: answered, ...(firstOffer === "declined" ? { reason: DECLINE[int(r, 0, DECLINE.length - 1)], by: pharmacist(other) } : {}) };
      const choose = between(r, 1.5, 8) * MIN;
      if (choose >= T.customerAmber * MIN) problem(answered + T.customerAmber * MIN, "customer", "amber", id, { who: "asha", action: "call", detail: "Masked call to the customer" });
      t = answered + choose;
    }
    const lastRound = Object.keys(offers).length;
    const stops = twoParcel ? [phId, s.via!] : [phId];
    // "No pharmacy can supply it": the second pharmacy declines as well.
    if (mmReason === "No pharmacy can supply it") {
      for (const p of stops) offers[p] = { round: lastRound + 1, sentAt: t, until: t + T.offerNextSec * 1000, answer: "declined", reason: "Out of stock", at: t + between(r, 15, 50) * 1000, by: pharmacist(p) };
    } else if (outcome === "cust_cancel" && s.reason !== "Doctor did not prescribe" && chance(r, 0.5)) {
      offers[phId] = { round: lastRound + 1, sentAt: t, until: t + (lastRound ? T.offerNextSec : T.offerFirstSec) * 1000 }; // cancelled before the pharmacy answered
    } else {
      for (const p of stops) offers[p] = { round: lastRound + 1, sentAt: t, until: t + (lastRound ? T.offerNextSec : T.offerFirstSec) * 1000, answer: "accepted", at: t + between(r, 12, 80) * 1000, by: pharmacist(p) };
    }
    o.offers = offers;
    const accepted = Math.max(...stops.map((p) => offers[p]?.answer === "accepted" ? offers[p].at! : 0));

    // Prescription: verified at the Rx desk a few minutes after the order.
    let rxDoc: RxDoc | null = null;
    if (hasRx) {
      o.rxId = `UP-H${id.slice(-4)}`;
      const verify = at + between(r, 3, 15) * MIN;
      if (verify - at >= T.rxAmber * MIN) problem(at + T.rxAmber * MIN, "rx", "amber", id, { who: "asha", action: "call", detail: "Masked call to the customer" });
      const presc = PRESCRIBERS[int(r, 0, PRESCRIBERS.length - 1)];
      rxDoc = { id: o.rxId, meds: lines.filter((l) => product(l.id)?.rx).map((l) => l.id), at, prescriber: presc, rxDate: ymd(at - int(r, 1, 25) * DAY), verifiedAt: verify };
      t = Math.max(accepted, verify);
    } else t = accepted || t;

    // ---- cancelled before packing
    if (outcome === "cust_cancel" || (mmReason && mmReason !== "No rider available" && mmReason !== "Customer asked to cancel")) {
      const when = outcome === "cust_cancel" ? at + between(r, 1, 9) * MIN : Math.max(t, at) + between(r, 2, 10) * MIN;
      const custWhy = CUSTOMER_CANCEL.filter((x) => hasRx || x !== "Doctor did not prescribe");
      const reason = outcome === "cust_cancel" ? (s.reason ?? custWhy[int(r, 0, custWhy.length - 1)]) : mmReason!;
      Object.assign(o, { status: "cancelled", cancelledAt: when, cancelReason: reason });
      if (outcome === "mm_cancel") {
        o.cancelledBy = "medmate";
        o.mmMsg = { at: when, kind: "cancel", text: cancelText(reason, { total, walletBack: walletUsed, prepaid: false }) };
        log(weighted(r, [["vikram", 3], ["meera", 1]] as [StaffId, number][]), when, "cancel_order", id, reason);
      }
      wallet[s.cust] += walletUsed;
      orders[s.cust].push(o);
      continue;
    }

    // ---- packing and pickup
    const t1 = t;
    o.stage = 1; o.stageAt = [at, t1];
    o.pickupCode = String(int(r, 1000, 9999));
    const packedAt = t1 + between(r, 3, 8) * MIN;
    o.packed = Object.fromEntries(stops.map((p) => [p, { at: packedAt + (p === phId ? 0 : between(r, -2, 3) * MIN), by: pharmacist(p), ...(lines.some((l) => l.ph === p && product(l.id)?.rx) ? { rxChecked: true } : {}) }]));
    o.batches = Object.fromEntries(stops.map((p) => [p, lines.filter((l) => l.ph === p).map((l) => ({ id: l.id, qty: l.qty, batch: `${"ABCDEFGHJKLMNPRST"[int(r, 0, 16)]}${"ABCDEFGHJKLMNPRST"[int(r, 0, 16)]}${int(r, 1000, 9999)}`, exp: ymd(at + int(r, 8, 30) * 30 * DAY).slice(0, 7) }))]));
    if (cold) o.cold = [{ at: packedAt, temp: Math.round(between(r, 3.6, 5.4) * 10) / 10, where: "pack", by: pharmacist(phId), box: `CB-${String(int(r, 1, 12)).padStart(2, "0")}` }];
    const riderId: RiderId = s.rider ?? riderFor(phId);
    const rider: Person = { ...RIDERS[riderId] };

    if (outcome === "mm_cancel") {
      // "No rider available" or "Customer asked to cancel", while packing.
      const when = t1 + (mmReason === "No rider available" ? T.riderRed + between(r, 5, 20) : between(r, 3, 12)) * MIN;
      if (mmReason === "No rider available") problem(t1 + T.riderAmber * MIN, "rider", "amber", id, { who: "asha", action: "note", detail: "No rider free nearby; asked the shift lead" });
      const reason = mmReason ?? "Customer asked to cancel";
      Object.assign(o, { status: "cancelled", cancelledAt: when, cancelledBy: "medmate", cancelReason: reason, mmMsg: { at: when, kind: "cancel", text: cancelText(reason, { total, walletBack: walletUsed, prepaid: pay !== "cod" }) } });
      log("vikram", when, "cancel_order", id, reason);
      wallet[s.cust] += walletUsed;
      orders[s.cust].push(o);
      continue;
    }

    // Two parcels: each pharmacy's parcel has its own rider and times.
    if (twoParcel) {
      const parcels: Parcel[] = stops.map((p, i) => {
        const pr = i === 0 ? rider : { ...RIDERS[riderFor(p)] };
        const ids = lines.filter((l) => l.ph === p).map((l) => l.id);
        const amount = lines.filter((l) => l.ph === p).reduce((x, l) => x + l.price * l.qty, 0) + (i === 0 ? delivery + HANDLING - discount : 0);
        const p2 = t1 + between(r, 7, 15) * MIN;
        const p3 = p2 + Math.max(6, km(pharmacy(p), addr) * 3.2 + between(r, 3, 9)) * MIN;
        return { n: i + 1, stops: [p], ids, eta: pharmacy(p).eta, amount, wallet: i === 0 ? walletUsed : 0, rx: lines.some((l) => l.ph === p && product(l.id)?.rx), stage: 3, stageAt: [at, t1, p2, p3], rider: pr };
      });
      o.parcels = parcels;
      o.stage = 3; o.stageAt = [at, t1, Math.max(...parcels.map((p) => p.stageAt[2])), Math.max(...parcels.map((p) => p.stageAt[3]))];
      o.paid = { ref: `pay_${Math.floor(between(r, 1e13, 9e13)).toString(36).toUpperCase()}`, at };
      finishDelivered(o, s, s.cust);
      orders[s.cust].push(o);
      continue;
    }

    let t2 = t1 + between(r, 6, 13) * MIN;
    if (speed === "express") t2 = t1 + between(r, 3, 7) * MIN;
    if (speed === "scheduled") t2 = Math.max(t2, at + between(r, 60, 140) * MIN); // collected for the chosen slot
    const slow = s.late || (speed !== "scheduled" && chance(r, 0.09));
    if (slow) {
      t2 += (speed === "express" ? between(r, 8, 18) : between(r, 25, 50)) * MIN;
      if (chance(r, 0.4)) problem(t1 + T.riderAmber * MIN, "rider", (t2 - t1) >= T.riderRed * MIN ? "red" : "amber", id, { who: "asha", action: "note", detail: "Rider finishing another drop; customer told it will be later" });
      else problem(t1 + T.pickupAmber * MIN, "pickup", "amber", id, { who: "asha", action: "call", detail: "Masked call to the rider" });
    }
    o.rider = rider; o.stage = 2; o.stageAt = [at, t1, t2];
    if (cold) o.cold!.push({ at: t2, temp: Math.round(between(r, 4, 6.2) * 10) / 10, where: "pickup", by: rider.name });
    const dist = km(ph, addr);
    let ride = Math.max(speed === "express" ? 4 : 6, dist * (speed === "express" ? 2.8 : 3.4) + between(r, 2, 8));
    if (cold === "slow") ride = between(r, 46, 52);
    else if (!cold && chance(r, 0.06)) ride += between(r, 10, 20);
    if (!cold && ride > 12 && chance(r, 0.05)) problem(t2 + T.gpsStale * MIN, "gps", "amber", id, { who: "asha", action: "call", detail: "Masked call to the rider" });
    let t3 = t2 + ride * MIN;
    if (cold && t3 - t2 >= T.coldWarn * MIN) problem(t2 + T.coldWarn * MIN, "cold", "red", id, { who: "vikram", action: "call", detail: "Masked call to the rider" });

    // ---- cold box read too warm at the door: kept back and taken to the pharmacy
    if (cold === "breach") {
      const read = t2 + (ride - 1) * MIN;
      o.cold!.push({ at: read, temp: 9.6, where: "delivery", by: rider.name });
      problem(read, "coldtemp", "red", id);
      const decided = read + between(r, 3, 6) * MIN;
      o.coldCleared = { at: decided, by: STAFF.vikram.name, why: "Box read 9.6°C at the door; pharmacist said not to hand it over", decision: "return" };
      o.returning = { at: decided, by: STAFF.vikram.name, reason: "Cold-chain temperature out of range", back: decided + between(r, 15, 25) * MIN };
      log("vikram", decided, "cold_decision", id, "Cold-chain 9.6°C: taking it back (pharmacist advised not to hand over)");
      Object.assign(o, { status: "cancelled", cancelledAt: o.returning.back, cancelledBy: "medmate", cancelReason: "Cold-chain temperature out of range",
        mmMsg: { at: decided, kind: "return", text: "Your medicine got too warm or too cold on the way, so we are not handing it over. It is going back to the pharmacy and you won't be charged. We'll call you to send a fresh one." } });
      wallet[s.cust] += walletUsed;
      orders[s.cust].push(o);
      continue;
    }

    // ---- refused at the door, or nobody there: taken back to the pharmacy
    if (outcome === "refused" || outcome === "unreachable") {
      const door = t3;
      if (outcome === "refused") {
        Object.assign(o, { delayed: true, failNote: "Customer refused to take the parcel at the door" });
        problem(door + 0.5 * MIN, "riderfail", "red", id, { who: "asha", action: "call", detail: "Masked call to the customer" });
      } else {
        o.unreachable = { at: door, calls: 3 };
        problem(door + T.unreachableWait * MIN, "unreachable", "amber", id);
      }
      const approved = door + (outcome === "unreachable" ? T.unreachableWait + between(r, 1, 4) : between(r, 4, 9)) * MIN;
      o.returning = { at: approved, by: STAFF.vikram.name, back: approved + between(r, 12, 22) * MIN };
      log("vikram", approved, "approve_return", id, "Approved taking the sealed parcel back to the pharmacy");
      Object.assign(o, { status: "cancelled", cancelledAt: o.returning.back, cancelledBy: "medmate", cancelReason: "Customer not reachable" });
      wallet[s.cust] += walletUsed;
      orders[s.cust].push(o);
      continue;
    }

    // ---- delivered
    if (cold === "cleared") {
      const read = t2 + between(r, 10, 18) * MIN;
      o.cold!.push({ at: read, temp: 8.4, where: "device", by: `Logger ${o.cold![0].box}` });
      problem(read, "coldtemp", "red", id);
      const ok = read + between(r, 2, 5) * MIN;
      o.coldCleared = { at: ok, by: STAFF.vikram.name, why: "Logger blip for under 2 minutes; pharmacist confirmed the pen is fine", decision: "deliver" };
      log("vikram", ok, "cold_decision", id, "Cold-chain 8.4°C: cleared to hand over (logger blip, pharmacist confirmed)");
      t3 = Math.max(t3, ok + between(r, 3, 6) * MIN);
    }
    if (s.otp === "fails") o.otpFails = 2;
    if (s.otp === "locked") {
      o.otpFails = T.otpMaxTries; o.otpLocked = true;
      problem(t3, "otp", "red", id);
      t3 += between(r, 4, 8) * MIN;
    }
    if (cold) o.cold!.push({ at: t3, temp: Math.round((cold === "slow" ? 7.8 : between(r, 4.5, 7.2)) * 10) / 10, where: "delivery", by: rider.name });
    o.stage = 3; o.stageAt = [at, t1, t2, t3];
    const due = deadlineOf(o, ph.eta);
    if (due !== null && t3 > due - T.promiseWarn * MIN) problem(due - T.promiseWarn * MIN, "late", t3 > due ? "red" : "amber", id, { who: "asha", action: "call", detail: "Masked call to the rider" });
    if (s.handDelivered) log("vikram", t3, "advance", id, `Marked delivered by hand: ${s.handDelivered}`);
    if (pay === "cod") o.cash = { amount: total, at: t3, by: rider };
    else if (!s.unpaid) o.paid = { ref: pay === "upi" ? `UPI${int(r, 100000, 999999)}${int(r, 100000, 999999)}` : `pay_${Math.floor(between(r, 1e13, 9e13)).toString(36).toUpperCase()}`, at };
    else if (chance(r, 0.5)) o.paid = { ref: "sample", at, sample: true };
    o.deliveredFarM = s.far ?? (chance(r, 0.6) ? int(r, 8, 140) : undefined);
    if (o.deliveredFarM === undefined) delete o.deliveredFarM;
    // A late delivery sometimes gets goodwill MedMate Money.
    if (due !== null && t3 > due && chance(r, 0.45)) {
      const amount = weighted(r, [[20, 2], [30, 2], [50, 1]] as [number, number][]);
      const when = t3 + between(r, 5, 40) * MIN;
      if (when < now) {
        wallet[s.cust] += amount;
        o.mmMsg = { at: when, kind: "credit", text: creditText("Late delivery", amount) };
        log(weighted(r, [["asha", 2], ["vikram", 1]] as [StaffId, number][]), when, "credit", id, `₹${amount} MedMate Money: Late delivery`, amount);
      }
    }
    if (isH1) h1.push(...h1Entries(o, c, addr, rxDoc));
    if (rxDoc) rxDocs[s.cust] = rxDoc;
    finishDelivered(o, s, s.cust);
    orders[s.cust].push(o);
  }

  /** Rating, reward and return on a delivered order. */
  function finishDelivered(o: Ord, s: Spec, ci: number) {
    wallet[ci] += 15; // MedMate Money every delivered order earns (ORDER_REWARD)
    const t3 = o.stageAt[3];
    const due = deadlineOf(o, pharmacy(o.phId).eta);
    const late = due !== null && t3 > due;
    if (!s.noRating && chance(r, s.ret ? 0.9 : 0.65)) {
      const stars = s.ret ? weighted(r, [[1, 1], [2, 2], [3, 1]] as [number, number][]) : late ? weighted(r, [[2, 2], [3, 3], [4, 2]] as [number, number][]) : weighted(r, [[5, 55], [4, 28], [3, 9], [2, 5], [1, 3]] as [number, number][]);
      const pool = stars >= 4 ? GOOD : BAD;
      const tags = stars === 3 ? [] : pool.filter(() => chance(r, 0.35)).slice(0, 2);
      if (late && stars <= 3 && !tags.includes("Late")) tags.unshift("Late");
      const at = t3 + between(r, 10, 180) * MIN;
      if (at < now) o.rating = { stars, tags, at };
    }
    if (s.ret) {
      const it = o.lines[0];
      const ret: Ret = { id: `R-${o.id.slice(-4)}H`, at: t3 + between(r, 2, 9) * HOUR, items: [{ id: it.id, qty: 1 }], reason: s.ret.reason, want: s.ret.want, note: s.ret.note, status: s.ret.status };
      const decided = ret.at + between(r, 0.5, 3) * HOUR;
      if (s.ret.status !== "reported") { ret.decidedAt = decided; ret.decision = s.ret.decision; }
      if (s.ret.pickup) {
        ret.pickup = true;
        if (s.ret.status === "refunded" || s.ret.status === "replaced") { ret.pickedAt = decided + between(r, 1, 4) * HOUR; ret.pickedBy = { ...RIDERS[SOUTH.has(o.phId) ? "deepa" : "imran"] }; }
      }
      if (s.ret.status === "refunded") {
        ret.amount = Math.min(o.total, it.price);
        ret.refundTo = o.pay === "cod" ? "wallet" : "original";
        if (ret.refundTo === "wallet") wallet[ci] += ret.amount;
      }
      o.ret = ret;
      const who: StaffId = "vikram";
      const detail = s.ret.status === "declined" ? `Return declined: ${s.ret.decision}` : s.ret.status === "refunded" ? `Refunded ₹${ret.amount}${ret.pickup ? " · rider pickup" : ""}` : s.ret.status === "replaced" ? "Replacement approved" : s.ret.status === "replacing" ? `Replacement approved${ret.pickup ? " · rider pickup" : ""}` : "";
      if (detail) log(who, decided, "return_decision", o.id, detail, ret.amount);
      if (s.ret.status === "replaced") log(who, decided + between(r, 3, 6) * HOUR, "return_decision", o.id, "Replacement handed over");
    }
  }

  // ------------------------------------------------------------------ write: customers
  let saved = 0;
  const all = orders.flat();
  for (let i = 0; i < CUSTOMERS.length; i++) {
    const c = CUSTOMERS[i];
    const list = orders[i].sort((a, b) => a.at - b.at);
    const rx = rxDocs[i];
    const u = (await loadUser(c.phone)) ?? (await createUser(c.phone));
    u.createdAt = Math.min(now - c.sinceDays * DAY, ...list.map((o) => o.at - HOUR));
    u.data = {
      profile: { name: c.name, email: c.email, dob: c.dob, gender: c.gender },
      // Test account: terms already accepted, like the live demo customer.
      consent: { at: u.createdAt, version: "2026-10", age: true, health: true, analytics: false, marketing: false, payment: false },
      addresses: c.addresses,
      addressId: c.addresses[0].id,
      orders: list,
      wallet: Math.max(0, Math.round(wallet[i])),
      rx: rx ? { id: rx.id, kind: "upload", status: "verified", meds: rx.meds, at: rx.at, verifiedAt: rx.verifiedAt, note: "", by: RX_DESK.name, doctor: RX_DESK, reviewer: { id: "rxdesk", role: "doctor" }, prescriber: rx.prescriber, rxDate: rx.rxDate, validUntil: Date.parse(`${rx.rxDate}T00:00:00+05:30`) + 180 * DAY } : null,
    };
    u.rev += 1;
    // H1 register entries first: the save's own register step only adds entries that are missing, so these (with the prescriber) stay.
    for (const e of h1.filter((x) => x.phone === c.phone)) await dbSet("compliance", `h1:${e.day}:${e.orderId}:${e.ph}`, e);
    await saveUser(u);
    saved++;
  }

  // ------------------------------------------------------------------ write: problems and the activity log
  for (const p of probs) await dbSet("tower", `prob:${ymd(p.at)}:${p.orderId}:${p.parcel ?? 0}:${p.rule}`, { at: Math.round(p.at), rule: p.rule, level: p.level, orderId: p.orderId });

  // ------------------------------------------------------------------ riders: cash handed in, duty hours, pay runs, papers
  const settingsPay = settings.riderPay;
  const dayOf = (t: number) => ymd(t);
  let deposits = 0, shifts = 0, payRuns = 0;
  for (const rid of Object.keys(RIDERS) as RiderId[]) {
    const rd = RIDERS[rid];
    const mineCash = all.filter((o) => o.cash?.by.phone === rd.phone);
    const byDay = new Map<string, number>();
    for (const o of mineCash) byDay.set(dayOf(o.cash!.at), (byDay.get(dayOf(o.cash!.at)) ?? 0) + o.cash!.amount);
    // Handed in the next morning, except Manjunath, who still holds the last days' cash (over the limit).
    const days = [...byDay.keys()].sort();
    let hold = new Set<string>();
    if (rid === "manju") {
      let held = 0;
      for (const d of [...days].reverse()) { if (held > settings.riderCashLimit + 200 && Date.parse(`${d}T10:00:00+05:30`) < now - 2 * DAY) break; hold.add(d); held += byDay.get(d)!; }
    } else hold = new Set();
    const dep = days.filter((d) => !hold.has(d)).map((d) => ({ at: Date.parse(`${d}T10:00:00+05:30`) + DAY + Math.round(between(r, 0, 90)) * MIN, amount: byDay.get(d)!, by: weighted(r, [["Vikram S", 2], ["Asha R", 1]] as [string, number][]), demo: true })).filter((x) => x.at < now);
    for (const x of dep) log(x.by === "Asha R" ? "asha" : "vikram", x.at, "cash_deposit", undefined, `${rd.name} handed in ₹${x.amount} cash`, x.amount);
    const cur = await dbGet<{ name: string; phone: string; onDuty: boolean; deposits?: { at: number; amount: number; by: string; demo?: boolean }[]; seen?: number }>("riders", rd.phone);
    const mineAll = all.filter((o) => o.rider?.phone === rd.phone || o.parcels?.some((p) => p.rider.phone === rd.phone));
    const lastSeen = Math.max(0, ...mineAll.map((o) => o.stageAt[3] ?? o.cancelledAt ?? o.at));
    const keep = (cur?.deposits ?? []).filter((x) => !x.demo);
    await dbSet("riders", rd.phone, { ...(cur ?? { name: rd.name, phone: rd.phone, onDuty: false }), ...(OWN_RIDERS.includes(rid) ? { name: rd.name, onDuty: false, seen: lastSeen } : {}), deposits: [...keep, ...dep].sort((a, b) => a.at - b.at).slice(-200) });
    deposits += dep.length;

    // Duty: on a little before a run of trips, off after it; a gap of over 90 minutes ends the shift.
    const spans = mineAll.map((o) => ({ start: (o.stageAt[1] ?? o.at) - between(r, 15, 40) * MIN, end: (o.stageAt[3] ?? o.cancelledAt ?? o.at) + between(r, 10, 35) * MIN })).sort((a, b) => a.start - b.start);
    const trips: { start: number; end: number }[] = [];
    for (const x of spans) {
      const last = trips[trips.length - 1];
      if (last && x.start <= last.end + 90 * MIN) last.end = Math.max(last.end, x.end); else trips.push({ ...x });
    }
    for (const { start, end } of trips) {
      if (end >= now) continue;
      const a = Math.round(start), b = Math.round(end);
      await dbSet("dispatch", `duty:${rd.phone}:${a.toString(36).padStart(9, "0")}`, { on: true, at: a, demo: true });
      await dbSet("dispatch", `duty:${rd.phone}:${b.toString(36).padStart(9, "0")}`, { on: false, at: b, demo: true });
      shifts++;
    }

    // Weekly pay runs for the three full weeks before this one, paid by the city manager.
    for (const w of [3, 2, 1]) {
      const fromDay = ymd(now - (w * 7 + 6) * DAY), toDay = ymd(now - w * 7 * DAY);
      const lo = Date.parse(`${fromDay}T00:00:00+05:30`), hi = Date.parse(`${toDay}T00:00:00+05:30`) + DAY;
      const done = all.filter((o) => o.rider?.phone === rd.phone && o.status !== "cancelled" && o.stage === 3 && o.at >= lo && o.at < hi);
      if (!done.length) continue;
      const pay = payFor(done.map((o) => { const a = addrOfOrder.get(o.id); return { day: ymd(o.stageAt[3]), km: a ? Math.round(km(pharmacy(o.phId), a) * 10) / 10 : null }; }), settingsPay);
      const at = hi + (1 + between(r, 0, 1)) * DAY;
      if (at >= now) continue;
      await dbSet("partners", `pay:${rd.phone}:${fromDay}`, { phone: rd.phone, from: fromDay, to: toDay, trips: done.length, amount: pay.total, at, by: STAFF.meera.name, ref: `HDFCN${ymd(at).replace(/-/g, "")}${int(r, 10000, 99999)}`, demo: true });
      payRuns++;
    }

    // Papers: always for the two demo-only riders; for the others only if nobody has written a record.
    const recKey = `rider:${rd.phone}`;
    const rec = await dbGet<{ demo?: boolean }>("partners", recKey);
    if (OWN_RIDERS.includes(rid) || !rec || rec.demo) {
      const p = PAPERS[rid];
      await dbSet("partners", recKey, {
        phone: rd.phone, name: rd.name, dlNo: p.dl, dlExpires: ymd(now + p.dlExp * DAY), vehicleNo: p.veh, rcExpires: ymd(now + p.rcExp * DAY), insuranceExpires: ymd(now + p.insExp * DAY),
        policeVerified: ymd(now + p.police * DAY), emergencyName: p.em[0], emergencyPhone: p.em[1], joined: ymd(now + p.joined * DAY), status: "active", updatedAt: now - 5 * DAY, updatedBy: STAFF.meera.name, demo: true,
      });
    }
  }

  // ------------------------------------------------------------------ refunds ledger (Payments), linked to delivered orders
  const delivered = (ci: number) => orders[ci].filter((o) => o.stage === 3 && o.status !== "cancelled" && !o.ret);
  const pickOrder = (ci: number, minAgo: number) => delivered(ci).filter((o) => o.stageAt[3] < now - minAgo * DAY).sort((a, b) => b.at - a.at)[0];
  const REFUNDS: { ci: number; ago: number; amount: number; method: "wallet" | "upi" | "bank"; status: "to_pay" | "paid" | "failed"; rule: boolean; by: string; note?: string }[] = [
    { ci: 0, ago: 18, amount: 50, method: "upi", status: "paid", rule: true, by: "Rule (opened by Asha R)" },
    { ci: 2, ago: 11, amount: 40, method: "wallet", status: "paid", rule: true, by: "Rule (opened by Asha R)" },
    { ci: 5, ago: 2, amount: 120, method: "upi", status: "to_pay", rule: false, by: "Vikram S" },
    { ci: 3, ago: 8, amount: 85, method: "bank", status: "failed", rule: false, by: "Vikram S", note: "Bank returned it: account number did not match" },
    { ci: 4, ago: 13, amount: 60, method: "wallet", status: "paid", rule: false, by: "Vikram S" },
    { ci: 7, ago: 1, amount: 220, method: "bank", status: "to_pay", rule: false, by: "Meera K" },
  ];
  let refunds = 0;
  for (const [k, x] of REFUNDS.entries()) {
    const o = pickOrder(x.ci, x.ago);
    if (!o) continue;
    const at = Math.min(now - HOUR, o.stageAt[3] + between(r, 3, 20) * HOUR);
    const rid = `${Math.round(at).toString(36).padStart(9, "0")}-dh${String(k + 1).padStart(4, "0")}`;
    const amount = Math.min(x.amount, o.total);
    const paidAt = x.method === "wallet" ? at : at + between(r, 20, 50) * HOUR;
    await dbSet("cases", `refund:${rid}`, {
      id: rid, at, phone: CUSTOMERS[x.ci].phone, orderId: o.id, amount, method: x.method, status: x.status, approvedBy: x.by, rule: x.rule,
      ...(x.status === "paid" ? { paidAt: Math.min(paidAt, now - MIN), paidBy: x.method === "wallet" ? x.by.replace(/^Rule \(opened by (.*)\)$/, "$1") : "Meera K", ...(x.method !== "wallet" ? { utr: `ICIC${int(r, 10000000, 99999999)}` } : {}) } : {}),
      ...(x.status === "failed" ? { paidAt: Math.min(paidAt, now - MIN), paidBy: "Meera K" } : {}), ...(x.note ? { note: x.note } : {}),
    });
    // Same lines a case resolution and Finance's "paid" make (service.ts / ops route), so Reports and Activity count them.
    const kind = ["Charged too much", "Very late", "Damaged or opened pack", "Missing item"][k % 4];
    log(x.by.startsWith("Rule") || x.by === "Asha R" ? "asha" : x.by === "Meera K" ? "meera" : "vikram", at, "case_resolve", o.id, `${kind}: refund ₹${amount}${x.rule ? " (by rule)" : ""}`, amount);
    if (x.status !== "to_pay" && x.method !== "wallet") log("meera", Math.min(paidAt, now - MIN), "refund_paid", o.id, `Refund ₹${amount} ${x.status}`, amount);
    refunds++;
  }

  // Activity log lines (one per line, plus the per-order index), written after every source above has added its lines.
  let n = 0;
  for (const l of logs.sort((a, b) => a.at - b.at)) {
    const at = Math.round(l.at);
    const key = `${at.toString(36).padStart(9, "0")}-dh${(n++).toString(16).padStart(6, "0")}`;
    const line = { ...l, at };
    await dbSet("tower", `log:${ymd(at)}:${key}`, line);
    if (l.orderId) await dbSet("tower", `olog:${l.orderId}:${key}`, line);
  }

  // ------------------------------------------------------------------ compliance: one prescription file on two accounts
  const shared = [CUSTOMERS[1], CUSTOMERS[5]].map((c, i) => ({ phone: c.phone, rxId: `UP-HX${i + 1}`, at: now - (9 - i * 5) * DAY, by: RX_DESK.name }));
  await dbSet("compliance", `rxsha:${DEMO_RX_FILE}`, shared);

  // ------------------------------------------------------------------ stock: a few items each pharmacy ran out of
  const OUT: Record<string, [string, "marked" | "short" | "file", number][]> = {
    hf: [["DR283068", "marked", 3], ["p10", "short", 1]], ss: [["DR204293", "file", 2], ["DRS088843", "marked", 5]], lp: [["p10", "file", 2], ["DR142298", "marked", 6]],
    jm: [["DR026901", "short", 1]], na: [["DR204607", "marked", 4], ["p8", "short", 2]], cc: [["DRS347113", "marked", 3]], mk: [["DR062518", "file", 7], ["p7", "marked", 1]],
  };
  let outs = 0;
  for (const [phId, list] of Object.entries(OUT)) {
    if (!known.has(phId)) continue;
    const doc = (await dbGet<{ out?: Record<string, { at: number; by: string; how: string; demo?: boolean }>; importedAt?: number }>("stock", phId)) ?? { out: {} };
    const out = Object.fromEntries(Object.entries(doc.out ?? {}).filter(([, e]) => !e.demo));
    for (const [pid, how, ago] of list) if (product(pid) && !out[pid]) { out[pid] = { at: now - ago * DAY - int(r, 1, 8) * HOUR, by: how === "short" ? pharmacist(phId) : how === "file" ? "Stock file" : pharmacist(phId), how, demo: true }; outs++; }
    await dbSet("stock", phId, { ...doc, out });
  }
  function pharmacist(p: string) { return (pharmacy(p) as { pharmacist?: { name: string } }).pharmacist?.name ?? pharmacy(p).name; }

  return {
    "demo customers": saved, "past orders": all.length, "returns": all.filter((o) => o.ret).length, "refunds": refunds,
    "H1 register entries": h1.length, "cold-chain orders": all.filter((o) => o.coldChain).length,
    "riders": Object.keys(RIDERS).length, "rider shifts": shifts, "rider pay runs": payRuns,
  };
}

/** Schedule H1 register entries for one delivered order (one per pharmacy that dispensed an H1 medicine). */
function h1Entries(o: Ord, c: Cust, addr: Addr, rx: RxDoc | null): H1Entry[] {
  const out: H1Entry[] = [];
  for (const ph of [...new Set(o.lines.filter((l) => product(l.id)?.sched === "H1").map((l) => l.ph))]) {
    const at = o.packed?.[ph]?.at ?? o.stageAt[2];
    out.push({
      at, day: ymd(at), orderId: o.id, ph, pharmacy: pharmacy(ph).name, patient: c.name, address: addr.line, phone: c.phone,
      prescriber: rx?.prescriber ?? null, rxId: o.rxId ?? null, rxDate: rx?.rxDate ?? null, checkedBy: rx ? `${RX_DESK.name} (${RX_DESK.reg})` : null,
      items: o.lines.filter((l) => l.ph === ph && product(l.id)?.sched === "H1").map((l) => { const b = o.batches?.[ph]?.find((x) => x.id === l.id); return { id: l.id, name: product(l.id)?.name ?? l.id, qty: l.qty, batch: b?.batch ?? null, exp: b?.exp ?? null }; }),
      dispensedBy: o.packed?.[ph]?.by ?? "MedMate desk (pharmacy not on the dashboard)",
    });
  }
  return out;
}

/** Removes what an earlier run made (found by its own marks), so a re-run starts clean. The customers are overwritten later. */
async function clearOld() {
  const del = async (bucket: Parameters<typeof dbDel>[0], keys: string[]) => { for (const k of keys) await dbDel(bucket, k); };
  await del("tower", (await dbList("tower", "prob:")).filter((k) => k.includes(`:${ID_PREFIX}`)));
  await del("tower", (await dbList("tower", "log:")).filter((k) => /-dh[0-9a-f]{6}$/.test(k)));
  await del("tower", await dbList("tower", `olog:${ID_PREFIX}`));
  await del("cases", (await dbList("cases", "refund:")).filter((k) => /-dh\d{4}$/.test(k)));
  await del("compliance", (await dbList("compliance", "h1:")).filter((k) => k.includes(`:${ID_PREFIX}`)));
  for (const rd of Object.values(RIDERS)) {
    const duty = await dbGetMany<{ demo?: boolean }>("dispatch", await dbList("dispatch", `duty:${rd.phone}:`));
    await del("dispatch", duty.filter((x) => x.value?.demo).map((x) => x.key));
    const pays = await dbGetMany<{ demo?: boolean }>("partners", await dbList("partners", `pay:${rd.phone}:`));
    await del("partners", pays.filter((x) => x.value?.demo).map((x) => x.key));
  }
}
