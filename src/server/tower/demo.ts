import { dbDel, dbList, dbSet, keyOf } from "../db";
import { HttpError } from "../http";
import { createUser, loadUser, saveUser } from "../user";

/**
 * Local demo data for the control tower: a customer (+91 9000000777) whose orders show every kind of problem, with
 * times relative to now. Run again to reset. Refused on any deployment (see the route that calls it).
 */
export const DEMO_PHONE = "9000000777";

/** `onTestSite`: the caller has checked this is a test deployment that allows demo data (MM_DEMO_DATA=1). */
export async function seedTowerDemo(onTestSite = false) {
  if (!onTestSite && (process.env.NETLIFY || process.env.NODE_ENV === "production")) throw new HttpError(404, "Not found");
  const now = Date.now(), M = 60_000;
  const ago = (m: number) => now - m * M;
  const ravi = { name: "Ravi Kumar", phone: "9876501234" };
  const imran = { name: "Imran Pasha", phone: "9845011122" };
  const deepa = { name: "Deepa N", phone: "9741033344" };
  type L = { id: string; qty: number; price: number };
  const dolo: L = { id: "p1", qty: 2, price: 28 }, crocin: L = { id: "p2", qty: 1, price: 25 }, vicks: L = { id: "p5", qty: 1, price: 38 };
  const volini: L = { id: "p4", qty: 1, price: 118 }, rxMed: L = { id: "DRS003256", qty: 1, price: 47 }, insulin: L = { id: "p1", qty: 1, price: 28 };
  const h1Med: L = { id: "ab6", qty: 1, price: 120 }; // cefixime: Schedule H1, goes in the H1 register when packed
  const total = (lines: L[]) => lines.reduce((s, l) => s + l.price * l.qty, 0) + 5;
  const o = (id: string, lines: L[], extra: Record<string, unknown>) => ({
    id, at: ago(10), phId: "hf", lines: lines.map((l) => ({ ...l, ph: (extra.phId as string) ?? "hf" })), total: total(lines), pay: "cod", speed: "standard", eta: 15, dest: "a1", code: "4821", ...extra,
  });
  const orders = [
    o("NM-TD0001", [dolo, vicks], { at: ago(9), stage: 0, stageAt: [ago(9)], offers: { hf: { round: 1, sentAt: ago(9), until: now + 10 * M } } }), // pharmacy silent 9 min
    o("NM-TD0002", [crocin], { at: ago(4), speed: "express", phId: "jm", stage: 0, stageAt: [ago(4)], dest: "a2", offers: { jm: { round: 1, sentAt: ago(4), until: now + 10 * M } } }), // express, 4 min
    o("NM-TD0003", [dolo, volini], { at: ago(8), stage: 0, stageAt: [ago(8)], issue: { kind: "item", id: "p4", ph: "hf", at: ago(7) } }), // customer must answer
    o("NM-TD0004", [rxMed, crocin], { at: ago(12), stage: 0, stageAt: [ago(12)], rxPending: true, dest: "a2", offers: { hf: { round: 1, sentAt: ago(12), until: now + 10 * M, answer: "accepted", at: ago(11), by: "Meena Rao" } } }), // prescription waiting
    o("NM-TD0005", [vicks], { at: ago(16), phId: "ss", stage: 1, stageAt: [ago(16), ago(11)] }), // no rider
    o("NM-TD0006", [dolo], { at: ago(25), phId: "lp", stage: 1, stageAt: [ago(25), ago(17)], rider: imran, dest: "a3" }), // not picked up
    o("NM-TD0007", [crocin, vicks], { at: ago(22), stage: 2, stageAt: [ago(22), ago(18), ago(9)], rider: deepa, dest: "a3" }), // no GPS
    o("NM-TD0008", [volini], { at: ago(30), phId: "jm", stage: 2, stageAt: [ago(30), ago(26), ago(14)], rider: ravi, delayed: true, failNote: "Gate locked, customer not answering", dest: "a2" }), // rider can't complete
    o("NM-TD0009", [dolo, crocin], { at: ago(70), phId: "na", stage: 2, stageAt: [ago(70), ago(60), ago(20)], rider: ravi, pay: "upi", paid: { ref: "demo", at: ago(70), sample: true } }), // late
    o("NM-TD0010", [vicks], { at: ago(12), stage: 2, stageAt: [ago(12), ago(9), ago(3)], rider: imran }), // healthy, live GPS
    o("NM-TD0011", [dolo], { at: ago(95), stage: 3, stageAt: [ago(95), ago(90), ago(80), ago(62)], rider: deepa, cash: { amount: 61, at: ago(62), by: deepa },
      ret: { id: "R-DEMO11", at: ago(20), items: [{ id: "p1", qty: 1 }], reason: "damaged", want: "refund", note: "Strip was crushed", status: "reported" } }), // delivered today, return reported
    { ...o("NM-TD0012", [dolo, volini], { at: ago(20), stage: 1, stageAt: [ago(20), ago(12)], via: "ss" }), // two parcels
      lines: [{ ...dolo, ph: "hf" }, { ...volini, ph: "ss" }], total: 184,
      parcels: [
        { n: 1, stops: ["hf"], ids: ["p1"], eta: 15, amount: 61, wallet: 0, rx: false, stage: 2, stageAt: [ago(20), ago(16), ago(6)], rider: imran },
        { n: 2, stops: ["ss"], ids: ["p4"], eta: 18, amount: 123, wallet: 0, rx: false, stage: 1, stageAt: [ago(20), ago(12)] },
      ] },
    o("NM-TD0013", [insulin], { at: ago(40), stage: 2, stageAt: [ago(40), ago(38), ago(37)], rider: deepa, coldChain: true, dest: "a3" }), // cold-chain near its limit
    o("NM-TD0014", [dolo, vicks], { at: now, stage: 0, stageAt: [now], dest: "a1" }), // fresh: HealthFirst has 90 s to accept
    o("NM-TD0015", [h1Med], { at: now, phId: "ss", stage: 0, stageAt: [now], rxPending: true, rxId: "UP-DEMO15", dest: "a3" }), // fresh, prescription
  ];
  const u = (await loadUser(DEMO_PHONE)) ?? (await createUser(DEMO_PHONE));
  u.data = {
    ...u.data,
    profile: { name: "Tower Demo" },
    // Test account: terms already accepted, so the demo opens straight to its orders.
    consent: { at: now, version: "2026-10", age: true, health: true, analytics: false, marketing: false, payment: false },
    addresses: [
      { id: "a1", label: "Home", icon: "home", line: "18, 2nd Main, BTM Layout 2nd Stage, Bengaluru 560076", pin: "560076", lat: 12.9135, lng: 77.6155 },
      { id: "a2", label: "Office", icon: "work", line: "Prestige Tower, 80 Feet Rd, Koramangala, Bengaluru 560095", pin: "560095", lat: 12.9352, lng: 77.6245 },
      { id: "a3", label: "Parents", icon: "home", line: "44, 11th Cross, Jayanagar 3rd Block, Bengaluru 560011", pin: "560011", lat: 12.9299, lng: 77.5838 },
    ],
    addressId: "a1",
    // An uploaded prescription waiting at the Rx desk, for order NM-TD0015 (no file: the desk shows it as text only).
    rx: { id: "UP-DEMO15", kind: "upload", status: "pending", meds: ["ab6"], at: now },
    orders,
    wallet: typeof u.data.wallet === "number" ? u.data.wallet : 0,
  };
  u.rev += 1;
  await saveUser(u);
  await dbSet("riderloc", "NM-TD0009", { lat: 12.9302, lng: 77.6011, at: ago(0.5) });
  await dbSet("riderloc", "NM-TD0010", { lat: 12.915, lng: 77.612, at: ago(0.3) });
  await dbSet("riderloc", "NM-TD0013", { lat: 12.9262, lng: 77.5899, at: ago(0.2) });
  await dbDel("riderloc", "NM-TD0007");
  // Start each demo with every pharmacy open and no missed offers on record.
  for (const prefix of ["miss:", "closed:", "pause:"]) for (const k of await dbList("tower", prefix)) await dbDel("tower", k);
  return { phone: DEMO_PHONE, ref: keyOf(DEMO_PHONE), orders: orders.length };
}

/** Demo data is allowed locally and on a test site (MM_DEMO_DATA=1), never on the live site. */
export const demoSite = () => !(process.env.NETLIFY || process.env.NODE_ENV === "production") || process.env.MM_DEMO_DATA === "1";

/**
 * Everything at once, so every tab has something to show: the live orders above, 30 days of order history
 * (reports, customers, riders, payments, returns), the business side (offers, promotions, plans, sales pipeline)
 * and desk work (cases, chats, handovers, messages, compliance, team views, activity). Each part resets its own
 * demo items when run again. Callers check `demoSite()` first.
 */
export async function seedDemo() {
  const now = Date.now();
  const { seedDemoHistory } = await import("./demo-history");
  const { seedDemoBusiness } = await import("./demo-business");
  const { seedDemoDesk } = await import("./demo-desk");
  const history = await seedDemoHistory(now);
  const live = await seedTowerDemo(true);
  const business = await seedDemoBusiness(now);
  const desk = await seedDemoDesk(now);
  const counts: Record<string, number> = { "live orders": live.orders, ...history, ...business, ...desk };
  const summary = Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(", ");
  return { phone: live.phone, orders: live.orders, counts, summary };
}
