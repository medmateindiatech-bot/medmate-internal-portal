// What customers read after a control tower action. Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelText, creditText, delayText, parcelText } from "../src/server/tower/messages.ts";

test("cancel: reason in customer words, and what happens to the money", () => {
  assert.equal(cancelText("No rider available", { total: 312, walletBack: 0, prepaid: false }), "We're sorry, we had to cancel your order because no delivery partner was free. You won't be charged.");
  assert.equal(cancelText("No pharmacy can supply it", { total: 1250, walletBack: 40, prepaid: true }), "We're sorry, we had to cancel your order because no nearby pharmacy could supply it. Your ₹1,250 will be back in 3 to 5 working days. ₹40 MedMate Money is back in your wallet.");
});

test("cancel: internal reasons are never shown", () => {
  for (const r of ["Other", "Stuck or test order", "anything typed"]) assert.equal(cancelText(r, { total: 99, walletBack: 0, prepaid: false }), "We're sorry, we had to cancel your order. You won't be charged.");
});

test("credit, delay and parcel wording", () => {
  assert.equal(creditText("Late delivery", 50), "Sorry about the wait. We've added ₹50 MedMate Money to your wallet.");
  assert.equal(creditText("Other", 20), "Sorry for the trouble. We've added ₹20 MedMate Money to your wallet.");
  assert.equal(delayText("Heavy traffic"), "Your order is running late because of heavy traffic. We'll update the time as soon as we can.");
  assert.match(delayText("Pharmacy busy"), /because the pharmacy is busy\./);
  assert.equal(delayText("Other"), "Your order is running a little late. We'll update the time as soon as we can.");
  assert.equal(parcelText(2, "Sri Sai Medicals", true), "Parcel 2 from Sri Sai Medicals is cancelled, and you won't pay for it. The rest of your order is still on its way.");
});

test("no message names a person", () => {
  const all = [cancelText("Customer not reachable", { total: 1, walletBack: 0, prepaid: false }), creditText("Rider or pharmacy behaviour", 10), delayText("Rider changed")];
  for (const m of all) assert.doesNotMatch(m, /Asha|Vikram|agent|lead/i);
});
