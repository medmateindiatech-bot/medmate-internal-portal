// Pharmacy business and rider pay rules. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { docProblems, localityOf, payFor, promoSpend, ymdIST } from "../src/server/ops-math.ts";

const day = (d, h = 6) => Date.parse(`${d}T0${h}:00:00Z`); // 11:30 IST that day
const o = (d, extra = {}) => ({ at: day(d), phId: "hf", stage: 3, ...extra });

test("promotion spend: per delivered order, capped by the daily budget, only in its dates", () => {
  const p = { ph: "hf", from: "2026-11-10", to: "2026-11-12", cpo: 20, dailyBudget: 50 };
  const orders = [
    o("2026-11-09"), // before
    o("2026-11-10"), o("2026-11-10"), // 40
    o("2026-11-11"), o("2026-11-11"), o("2026-11-11"), o("2026-11-11"), // 80 → capped 50
    o("2026-11-12", { status: "cancelled" }), o("2026-11-12", { stage: 2 }), o("2026-11-12", { phId: "ss" }), // none count
    o("2026-11-13"), // after
  ];
  const s = promoSpend(p, orders, "2026-11-30");
  assert.equal(s.orders, 6);
  assert.equal(s.spend, 90);
  assert.deepEqual(s.days.map((d) => [d.date, d.spend]), [["2026-11-10", 40], ["2026-11-11", 50]]);
  assert.equal(promoSpend(p, orders, "2026-11-10").spend, 40, "nothing counted after the 'until' day");
});

test("onboarding: documents must all check out before a pharmacy can go further", () => {
  const future = ymdIST(Date.now() + 400 * 864e5), past = ymdIST(Date.now() - 864e5);
  const ok = { licenceNo: "KA-BLR-20B/21B 123456", licenceExpires: future, gst: "29ABCDE1234F1Z5", pharmacist: "Asha Rao", pharmacistReg: "KSPC 12345", pharmacistRegExpires: future, bankLast4: "4321", bankVerified: true };
  assert.deepEqual(docProblems(ok), []);
  assert.equal(docProblems({ ...ok, gst: "29ABCDE1234F1X5" }).length, 1, "bad GSTIN");
  assert.equal(docProblems({ ...ok, licenceExpires: past }).length, 1, "expired licence");
  assert.equal(docProblems({ ...ok, bankVerified: false }).length, 1, "unverified bank");
  assert.equal(docProblems({ ...ok, licenceNo: "", pharmacist: "", pharmacistRegExpires: "" }).length, 3);
});

test("rider pay: per trip, per km and the daily bonus", () => {
  const trips = [
    { day: "2026-11-10", km: 2.5 }, { day: "2026-11-10", km: 1.5 }, { day: "2026-11-10", km: null },
    { day: "2026-11-11", km: 3 },
  ];
  assert.deepEqual(payFor(trips, { perTrip: 40, perKm: 0, dailyTarget: 0, dailyBonus: 0 }), { base: 160, distance: 0, bonusDays: 0, bonus: 0, total: 160 });
  assert.deepEqual(payFor(trips, { perTrip: 30, perKm: 5, dailyTarget: 3, dailyBonus: 100 }), { base: 120, distance: 35, bonusDays: 1, bonus: 100, total: 255 });
});

test("map areas: blocks, phases, stages and sectors count as one locality", () => {
  assert.equal(localityOf("Jayanagar 4th Block"), "Jayanagar");
  assert.equal(localityOf("JP Nagar 2nd Phase"), "JP Nagar");
  assert.equal(localityOf("BTM Layout 2nd Stage"), "BTM Layout");
  assert.equal(localityOf("HSR Layout Sector 2"), "HSR Layout");
  assert.equal(localityOf("Indiranagar"), "Indiranagar");
  assert.equal(localityOf("Block"), "Block");
});
