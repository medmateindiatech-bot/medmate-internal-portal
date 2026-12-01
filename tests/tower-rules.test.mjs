// Order Control Tower rules. Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { problemsFor, deadlineOf, stageOf, TIMERS } from "../src/server/tower/rules.ts";

const M = 60_000;
const NOW = 1_800_000_000_000;
const base = (o = {}) => ({ id: "NM-T1", at: NOW - 2 * M, speed: "standard", eta: 20, stage: 0, stageAt: [NOW - 2 * M], ...o });
const run = (o, extra = {}) => problemsFor(o, { now: NOW, storeEta: 20, ...extra });
const rules = (ps) => ps.map((p) => `${p.rule}:${p.level}`);

test("a fresh order needs nobody", () => {
  assert.deepEqual(run(base()), []);
});

test("pharmacy not confirming goes amber at 4 min and red at 8 min", () => {
  assert.deepEqual(rules(run(base({ at: NOW - 5 * M, stageAt: [NOW - 5 * M] }))), ["confirm:amber"]);
  assert.deepEqual(rules(run(base({ at: NOW - 9 * M, stageAt: [NOW - 9 * M] }))), ["confirm:red"]);
});

test("express orders use shorter timers", () => {
  assert.deepEqual(rules(run(base({ speed: "express", at: NOW - 3.5 * M, stageAt: [NOW - 3.5 * M] }))), ["confirm:amber"]);
});

test("a held prescription is the Rx desk's problem, not the pharmacy's", () => {
  const ps = rules(run(base({ rxPending: true, at: NOW - 12 * M, stageAt: [NOW - 12 * M] })));
  assert.deepEqual(ps, ["rx:amber"]);
});

test("an open customer question replaces the pharmacy problem", () => {
  const ps = rules(run(base({ at: NOW - 9 * M, stageAt: [NOW - 9 * M], issue: { kind: "item", id: "p1", ph: "hf", at: NOW - 6 * M } })));
  assert.deepEqual(ps, ["customer:amber"]);
});

test("packed with no rider raises a rider problem", () => {
  const o = base({ stage: 1, stageAt: [NOW - 20 * M, NOW - 16 * M], at: NOW - 20 * M });
  assert.ok(rules(run(o)).includes("rider:red"));
});

test("rider assigned but not picked up after 15 min", () => {
  const o = base({ stage: 1, stageAt: [NOW - 20 * M, NOW - 16 * M], at: NOW - 20 * M, rider: { name: "Ravi", phone: "9876543210" } });
  assert.ok(rules(run(o)).includes("pickup:amber"));
});

test("out for delivery with no fresh GPS for 5 min", () => {
  const o = base({ stage: 2, stageAt: [NOW - 20 * M, NOW - 15 * M, NOW - 8 * M], at: NOW - 20 * M, rider: { name: "Ravi", phone: "9876543210" } });
  assert.ok(rules(run(o, { riderLocAt: NOW - 7 * M })).includes("gps:amber"));
  assert.ok(!rules(run(o, { riderLocAt: NOW - 1 * M })).includes("gps:amber"));
});

test("rider who cannot complete is red", () => {
  const o = base({ stage: 2, stageAt: [NOW - 9 * M, NOW - 6 * M, NOW - 3 * M], delayed: true, failNote: "Customer not answering" });
  assert.deepEqual(rules(run(o)), ["riderfail:red"]);
});

test("promise: amber 5 min before, red once broken; scheduled has no promise", () => {
  const due = deadlineOf(base(), 20); // standard: eta + 35 min
  assert.equal(due, NOW - 2 * M + 55 * M);
  const atRisk = base({ at: NOW - 52 * M, stage: 2, stageAt: [NOW - 52 * M, NOW - 40 * M, NOW - 2 * M] });
  assert.ok(rules(run(atRisk, { riderLocAt: NOW })).includes("late:amber"));
  const late = base({ at: NOW - 60 * M, stage: 2, stageAt: [NOW - 60 * M, NOW - 40 * M, NOW - 2 * M] });
  assert.ok(rules(run(late, { riderLocAt: NOW })).includes("late:red"));
  assert.equal(deadlineOf(base({ speed: "scheduled" }), 20), null);
});

test("cancelled and delivered orders raise nothing", () => {
  assert.deepEqual(run(base({ status: "cancelled", at: NOW - 30 * M })), []);
  assert.deepEqual(run(base({ stage: 3, at: NOW - 90 * M })), []);
});

test("parcels: order stage is the slowest live parcel, each parcel raised on its own", () => {
  const o = base({ at: NOW - 20 * M, stage: undefined, parcels: [
    { n: 1, stage: 2, stageAt: [NOW - 20 * M, NOW - 15 * M, NOW - 5 * M], rider: { name: "A", phone: "9000000001" } },
    { n: 2, stage: 1, stageAt: [NOW - 20 * M, NOW - 16 * M] },
    { n: 3, stage: 0, cancelled: true },
  ] });
  assert.equal(stageOf(o), 1);
  const ps = run(o);
  assert.ok(ps.some((p) => p.rule === "rider" && p.parcel === 2));
  assert.ok(!ps.some((p) => p.parcel === 3));
});

test("an order unfinished for 12 hours is one stuck problem, not a pile of timers", () => {
  const o = base({ at: NOW - 13 * 60 * M, stage: 1, stageAt: [NOW - 13 * 60 * M, NOW - 12.5 * 60 * M] });
  const ps = run(o);
  assert.deepEqual(rules(ps), ["stuck:amber"]);
  assert.match(ps[0].title, /13 h/);
});

test("red comes before amber before grey", () => {
  const o = base({ at: NOW - 60 * M, stage: 1, stageAt: [NOW - 60 * M, NOW - 9 * M], issue: { kind: "item", ph: "hf", at: NOW - 1 * M } });
  const levels = run(o).map((p) => p.level);
  assert.deepEqual(levels, [...levels].sort((a, b) => ["red", "amber", "grey"].indexOf(a) - ["red", "amber", "grey"].indexOf(b)));
});

test("cold-chain: red 35 min after pickup, and says when the 45 min limit is passed", () => {
  const out = (m) => base({ at: NOW - (m + 5) * M, stage: 2, stageAt: [NOW - (m + 5) * M, NOW - (m + 2) * M, NOW - m * M], coldChain: true, rider: { name: "R", phone: "9000000001" } });
  assert.ok(!rules(run(out(30), { riderLocAt: NOW })).includes("cold:red"));
  const warn = run(out(36), { riderLocAt: NOW }).find((p) => p.rule === "cold");
  assert.equal(warn.level, "red"); assert.match(warn.title, /limit 45 min/);
  assert.match(run(out(50), { riderLocAt: NOW }).find((p) => p.rule === "cold").title, /limit passed/);
});

test("safety: SOS and a locked delivery code are red and come first", () => {
  const o = base({ stage: 2, stageAt: [NOW - 9 * M, NOW - 6 * M, NOW - 3 * M], sos: { at: NOW - M, by: "Ravi" }, otpLocked: true, otpFails: 3 });
  const ps = run(o, { riderLocAt: NOW });
  assert.deepEqual(ps.slice(0, 2).map((p) => p.rule).sort(), ["otp", "sos"]);
  assert.deepEqual(rules(run({ ...o, sos: { ...o.sos, cleared: true }, otpLocked: false }, { riderLocAt: NOW })), []);
});

test("customer unreachable: watched for 10 min, then a return to approve; returning stops the late alarm", () => {
  const o = (w) => base({ at: NOW - 70 * M, stage: 2, stageAt: [NOW - 70 * M, NOW - 60 * M, NOW - 20 * M], unreachable: { at: NOW - w * M } });
  assert.ok(rules(run(o(4), { riderLocAt: NOW })).includes("unreachable:grey"));
  assert.ok(rules(run(o(11), { riderLocAt: NOW })).includes("unreachable:amber"));
  const back = rules(run({ ...o(11), returning: { at: NOW, by: "Vikram" } }, { riderLocAt: NOW }));
  assert.ok(back.includes("returning:grey") && !back.some((r) => r.startsWith("late")));
});

test("timers come from settings", () => {
  const o = base({ at: NOW - 5 * M, stageAt: [NOW - 5 * M] });
  assert.deepEqual(rules(run(o)), ["confirm:amber"]);
  assert.deepEqual(rules(run(o, { timers: { ...TIMERS, confirmAmber: 6, confirmRed: 9 } })), []);
});
