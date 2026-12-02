// Who gets an escalation text, and what it says. Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseRecipients, smsText } from "../src/server/tower/escalation-pick.ts";

const M = 60_000;
const NOW = 1_800_000_000_000;
const staff = [
  { id: "asha", name: "Asha", role: "agent" }, { id: "vik", name: "Vik", role: "lead" }, { id: "ravi", name: "Ravi", role: "lead" },
  { id: "meera", name: "Meera", role: "manager" }, { id: "dev", name: "Dev", role: "manager" },
];
const step = (level, id = "p1") => ({ p: { id, orderId: `NM-${id}`, title: "Late by 21 min" }, level, phId: "ph1" });
const everywhere = () => true;
const names = (r) => r.list.map((x) => x.s.name).sort();

test("step 1 texts shift leads only, step 2 city managers only", () => {
  assert.deepEqual(names(chooseRecipients([step(1)], staff, new Map(), everywhere, false, NOW)), ["Ravi", "Vik"]);
  assert.deepEqual(names(chooseRecipients([step(2)], staff, new Map(), everywhere, false, NOW)), ["Dev", "Meera"]);
});

test("only people signed in this shift, unless nobody is or 'everyone' is on", () => {
  const pres = new Map([["vik", { activeAt: NOW - 20 * M, sessionEnds: NOW + 3600e3 }], ["ravi", { activeAt: NOW - 20 * M, sessionEnds: NOW - 1 }]]);
  assert.deepEqual(names(chooseRecipients([step(1)], staff, pres, everywhere, false, NOW)), ["Vik"]);
  assert.deepEqual(names(chooseRecipients([step(1)], staff, pres, everywhere, true, NOW)), ["Ravi", "Vik"]);
  assert.deepEqual(names(chooseRecipients([step(2)], staff, pres, everywhere, false, NOW)), ["Dev", "Meera"], "no manager signed in: all managers");
});

test("someone who acted in the last 2 minutes is at the desk and is not texted", () => {
  const pres = new Map([["vik", { activeAt: NOW - 30_000, sessionEnds: NOW + 3600e3 }], ["ravi", { activeAt: NOW - 10 * M, sessionEnds: NOW + 3600e3 }]]);
  const r = chooseRecipients([step(1)], staff, pres, everywhere, false, NOW);
  assert.deepEqual(names(r), ["Ravi"]);
  assert.deepEqual(r.atDesk, ["Vik"]);
});

test("people outside the problem's city are left out; several problems make one text per person", () => {
  const r = chooseRecipients([step(1, "a"), step(1, "b")], staff, new Map(), (s) => s.id !== "ravi", false, NOW);
  assert.deepEqual(names(r), ["Vik"]);
  assert.equal(r.list[0].steps.length, 2);
});

test("the text names the step, the orders and the link, and nothing about the customer", () => {
  const t = smsText([step(1, "a"), step(1, "b")], 1, "https://tower.example");
  assert.match(t, /^MedMate Tower: 2 urgent problems escalated to you \(shift lead\), nobody is working on them\./);
  assert.match(t, /#NM-a Late by 21 min; #NM-b Late by 21 min/);
  assert.match(t, /https:\/\/tower\.example\/tower\?tab=queue&f=esc$/);
  const many = smsText([1, 2, 3, 4, 5].map((i) => step(2, `x${i}`)), 2, "");
  assert.match(many, /\(city manager\)/);
  assert.match(many, /and 2 more\. Open the tower: Problems, Escalated\.$/);
});
