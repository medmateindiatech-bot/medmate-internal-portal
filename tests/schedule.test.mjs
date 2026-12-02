// Drug schedules, quantity caps and pack-barcode reading. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { scheduleOf, maxQtyFor, parseGs1, parseExpiry, expiryEnd, DEFAULT_LIMITS } from "../src/lib/schedule.ts";
import { problemsFor } from "../src/server/tower/rules.ts";

const p = (comp, rx = false, id = "p1") => ({ id, comp, sub: "", rx });

test("schedule comes from the composition", () => {
  assert.equal(scheduleOf(p("Paracetamol 500mg")), null);
  assert.equal(scheduleOf(p("Amlodipine 5mg", true)), "H");
  assert.equal(scheduleOf(p("Cefixime 200mg")), "H1", "H1 even if the catalogue forgot the rx flag");
  assert.equal(scheduleOf(p("Amoxicillin 500mg + Clavulanic Acid 125mg", true)), "H1");
  assert.equal(scheduleOf(p("Tramadol 50mg + Paracetamol 325mg", true)), "H1");
  assert.equal(scheduleOf(p("Methylphenidate 10mg", true)), "X");
  assert.equal(scheduleOf(p("Tapentadol 100mg", true)), "X");
});

test("compliance.json overrides by product id", () => {
  assert.equal(scheduleOf(p("Vitamin D3", false, "vit"), { h1: ["vit"] }), "H1");
  assert.equal(scheduleOf(p("Cefixime 200mg", true, "cef"), { x: ["cef"] }), "X");
});

test("quantity caps follow the schedule", () => {
  assert.equal(maxQtyFor("X"), 0);
  assert.equal(maxQtyFor("H1"), DEFAULT_LIMITS.h1PerItem);
  assert.equal(maxQtyFor("H"), DEFAULT_LIMITS.rxPerItem);
  assert.equal(maxQtyFor(null), 20);
  assert.equal(maxQtyFor("H1", { ...DEFAULT_LIMITS, h1PerItem: 1 }), 1);
});

test("GS1 bracketed barcode", () => {
  assert.deepEqual(parseGs1("(01)08901234567890(17)271231(10)AB123(21)XYZ9"), { gtin: "08901234567890", exp: "2027-12", batch: "AB123", serial: "XYZ9" });
});

test("GS1 raw barcode with group separators and symbology prefix", () => {
  const raw = "]d2" + "0108901234567890" + "17280600" + "10BT-77\x1d" + "21S0001";
  assert.deepEqual(parseGs1(raw), { gtin: "08901234567890", exp: "2028-06", batch: "BT-77", serial: "S0001" });
});

test("non-GS1 text is not a barcode", () => {
  assert.equal(parseGs1("AB123"), null);
  assert.equal(parseGs1("(01)08901234567890"), null, "GTIN alone has no batch or expiry");
});

test("typed expiry", () => {
  assert.equal(parseExpiry("12/27"), "2027-12");
  assert.equal(parseExpiry("3/2028"), "2028-03");
  assert.equal(parseExpiry("2029-1"), "2029-01");
  assert.equal(parseExpiry("13/27"), null);
  assert.equal(parseExpiry("Dec 27"), null);
});

test("expiry runs to the end of the month, India time", () => {
  const end = expiryEnd("2027-12");
  assert.equal(new Date(end + 1).toISOString(), "2027-12-31T18:30:00.000Z");
});

test("a cold-chain reading outside 2-8 °C is a red problem", () => {
  const NOW = 1_800_000_000_000;
  const o = { id: "NM-C1", at: NOW - 60_000, speed: "standard", eta: 20, stage: 2, stageAt: [NOW - 60_000, NOW - 50_000, NOW - 40_000] };
  const ok = problemsFor({ ...o, cold: [{ at: NOW, temp: 5, by: "store", where: "pack" }] }, { now: NOW, storeEta: 20 });
  assert.ok(!ok.some((x) => x.rule === "coldtemp"));
  const bad = problemsFor({ ...o, cold: [{ at: NOW, temp: 5, by: "store", where: "pack" }, { at: NOW, temp: 11, by: "rider", where: "delivery" }] }, { now: NOW, storeEta: 20 });
  assert.ok(bad.some((x) => x.rule === "coldtemp" && x.level === "red"));
});

test("a cold-chain breach stays held until MedMate records a decision", async () => {
  const { coldBreaches } = await import("../src/server/tower/rules.ts");
  const cold = [{ at: 100, temp: 5, where: "pack" }, { at: 200, temp: 11, where: "delivery" }];
  assert.equal(coldBreaches({ cold }).length, 1);
  assert.equal(coldBreaches({ cold, coldCleared: { at: 250 } }).length, 0, "cleared after the breach");
  assert.equal(coldBreaches({ cold: [...cold, { at: 300, temp: 0.5, where: "device" }], coldCleared: { at: 250 } }).length, 1, "a new breach after clearing holds again");
});
