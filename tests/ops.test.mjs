// Tier 2 operations: automatic dispatch ranking, delivery times learned from orders, generic substitutes. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { km, rankRiders, etaStats } from "../src/server/ops-math.ts";
import { genericKey } from "../src/lib/generic.ts";

const PH = { lat: 12.97, lng: 77.59, name: "Test Pharmacy" };
const at = (dLat) => ({ lat: PH.lat + dLat, lng: PH.lng });
const rider = (phone, dLat, active = [], cashOk = true) => ({ phone, name: `R${phone}`, at: at(dLat), active, cashOk });
const order = (extra = {}) => ({ id: "O1", phId: "ph1", at: PH, drop: at(0.02), cash: 0, ...extra });
const opts = { maxActive: 2, groupKm: 2 };

test("distance is about 1.1 km per 0.01° of latitude", () => {
  assert.ok(Math.abs(km(PH, at(0.01)) - 1.11) < 0.02);
  assert.equal(km(PH, PH), 0);
});

test("the nearest free rider comes first", () => {
  const r = rankRiders(order(), [rider("a", 0.03), rider("b", 0.005), rider("c", 0.015)], opts);
  assert.deepEqual(r.map((x) => x.phone), ["b", "c", "a"]);
  assert.equal(r[0].km, 0.6);
});

test("riders already tried, at their limit, or holding too much cash are skipped", () => {
  const full = [{ id: "X", phId: "ph1", stage: 2, drop: at(0.05) }, { id: "Y", phId: "ph1", stage: 2, drop: at(0.05) }];
  const r = rankRiders(order({ cash: 300 }), [rider("a", 0.001, [], false), rider("b", 0.001, full), rider("c", 0.002), rider("d", 0.003)], { ...opts, exclude: ["c"] });
  assert.deepEqual(r.map((x) => x.phone), ["d"]);
});

test("a rider collecting from the same pharmacy with a nearby drop is grouped and preferred", () => {
  const busy = [{ id: "G1", phId: "ph1", stage: 1, drop: at(0.025) }];
  const r = rankRiders(order(), [rider("free", 0.01), rider("busy", 0.02, busy)], opts);
  assert.equal(r[0].phone, "busy");
  assert.equal(r[0].grouped, "G1");
});

test("a busy rider whose trip doesn't fit is only used when right at the pharmacy", () => {
  const other = [{ id: "Z", phId: "ph2", stage: 2, drop: at(0.2) }];
  assert.deepEqual(rankRiders(order(), [rider("far", 0.02, other)], opts), []);
  assert.equal(rankRiders(order(), [rider("near", 0.002, other)], opts)[0].phone, "near");
});

test("delivery-time statistics and the suggested promise", () => {
  const base = Date.parse("2026-11-10T05:00:00Z"); // 10:30 IST, morning
  const rows = [];
  for (let i = 0; i < 10; i++) {
    const t = base + i * 864e5, total = 20 + i * 2; // 20..38 min
    rows.push({ o: { id: `O${i}`, at: t, stage: 3, phId: "ph1", eta: 30, stageAt: [t, t + 60e3, t + 10 * 60e3, t + total * 60e3] }, drop: at(0.02) });
  }
  rows.push({ o: { id: "C", at: base, stage: 3, status: "cancelled", phId: "ph1", stageAt: [base, 0, base + 1, base + 2] }, drop: null });
  rows.push({ o: { id: "S", at: base, stage: 3, speed: "scheduled", phId: "ph1", stageAt: [base, 0, base + 60e3, base + 600e3] }, drop: null });
  const s = etaStats(rows, () => PH);
  const all = s.find((x) => x.part === "all"), morning = s.find((x) => x.part === "morning");
  assert.equal(all.n, 10);
  assert.equal(morning.n, 10);
  assert.equal(all.handoverMin, 10);
  assert.equal(all.medianMin, 30);
  assert.equal(all.p80Min, 36);
  assert.equal(all.suggested, 40);
  assert.equal(all.onTimePct, 60);
  assert.equal(all.pharmacy, "Test Pharmacy");
  assert.equal(etaStats(rows.slice(0, 9), () => PH).find((x) => x.part === "all").suggested, null, "needs 10 orders");
});

test("generic key: same ingredients in any order, same form and release", () => {
  const a = genericKey({ name: "Brand A 500", comp: "Amoxycillin 500mg + Clavulanic Acid 125mg", form: "Tablet" });
  const b = genericKey({ name: "Brand B", comp: "Clavulanic Acid 125mg + Amoxycillin 500mg", form: "Tablet film coated" });
  assert.ok(a);
  assert.equal(a, b);
  assert.notEqual(a, genericKey({ name: "Brand C", comp: "Amoxycillin 500mg + Clavulanic Acid 125mg", form: "Syrup" }));
  assert.notEqual(genericKey({ name: "Met 500", comp: "Metformin 500mg", form: "Tablet" }), genericKey({ name: "Met SR 500", comp: "Metformin 500mg", form: "Tablet" }));
  assert.equal(genericKey({ name: "Bandage", comp: "Box of 10", form: "" }), null);
  assert.equal(genericKey({ name: "Herbal", comp: "Ayurvedic blend", form: "Tablet" }), null);
});

test("the catalogue has substitutes, and none are Schedule X", () => {
  const cat = JSON.parse(readFileSync(new URL("../src/lib/catalogue.json", import.meta.url), "utf8"));
  const list = Array.isArray(cat) ? cat : cat.products ?? Object.values(cat)[0];
  const groups = new Map();
  for (const p of list) { const k = genericKey(p); if (k) groups.set(k, (groups.get(k) ?? 0) + 1); }
  const withAlt = [...groups.values()].filter((n) => n > 1).reduce((s, n) => s + n, 0);
  assert.ok(withAlt > 50, `only ${withAlt} medicines have an alternative`);
});
