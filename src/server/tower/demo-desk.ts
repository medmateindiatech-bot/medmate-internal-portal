import { dbDel, dbList, dbSet, keyOf } from "../db";
import { updateUser } from "../user";
import type { Case, Refund } from "../cases";
import type { ChatMsg, Thread } from "../chat";
import type { Breach, Concern, PrivacyReq } from "../compliance";
import type { OutMsg } from "../notify";
import { pharmacy } from "@/lib/data";
import type { TowerTab } from "@/lib/tower-tabs";
import { DEMO_PHONE } from "./demo";
import type { LogLine } from "./service";
import { getSettings } from "./settings";
import { DEMO_STAFF, ROLE_NAME } from "./staff";
import type { SavedView } from "./views";

/**
 * Demo desk work for the control tower: cases, the support chat inbox, shift handovers, the outbox (Operations →
 * Messages), compliance records (privacy requests, data breaches, rider concerns, a recall batch), team saved views and
 * a few days of activity log. Runs after the live seed (demo.ts) and refers only to its customer (+91 9000000777) and
 * orders NM-TD0001..NM-TD0015, plus a few made-up chat-only numbers (90000007 71..75) that have no account.
 *
 * Everything is written as stored records, with past times where the screens need them. Nothing is sent: notify() and
 * the other senders are never called. Every record this writes has "DEMODESK" in its key (or is one of the fixed demo
 * chat threads), and a re-run deletes exactly those before writing them again; nothing else is touched.
 *
 * Recall: batch DOLO650-DEMO26 (Compliance → Recall) finds four of the demo orders.
 */
export const DEMO_DESK_BATCH = "DOLO650-DEMO26";
const TAG = "DEMODESK";
/** Chat-only demo numbers (no customer account behind them). */
const CHAT_PHONES = ["9000000771", "9000000772", "9000000773", "9000000774", "9000000775"] as const;

const M = 60_000, H = 3600e3, D = 864e5;
const t36 = (t: number) => Math.round(t).toString(36).padStart(9, "0");
const dayKey = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10); // India date, as service.ts
const ymd = dayKey;

type Who = { id: string; name: string; role: string };
const staffWho = (id: string): Who => { const s = DEMO_STAFF.find((x) => x.id === id)!; return { id: s.id, name: s.name, role: ROLE_NAME[s.role] }; };
const ASHA = staffWho("asha"), VIKRAM = staffWho("vikram"), MEERA = staffWho("meera");
const SYSTEM: Who = { id: "system", name: "MedMate", role: "Automatic" };

/** Deletes every key with the demo tag under these prefixes. */
async function wipe(bucket: Parameters<typeof dbList>[0], prefixes: string[]) {
  let n = 0;
  for (const p of prefixes) for (const k of await dbList(bucket, p)) if (k.includes(TAG)) { await dbDel(bucket, k); n++; }
  return n;
}

export async function seedDemoDesk(now: number): Promise<Record<string, number>> {
  const ago = (m: number) => now - m * M;
  const hrs = (h: number) => now - h * H;
  const s = await getSettings();
  const caseH = s.ops.caseHours, grievanceDays = s.compliance.grievanceDays, concernDays = s.compliance.concernDays;
  const ref = keyOf(DEMO_PHONE);
  const counts: Record<string, number> = {};

  // ------------------------------------------------------------ reset: only our own records
  await wipe("cases", ["case:", "refund:"]);
  await wipe("tower", ["handover:", "handoverack:handover:", "view:", "log:", "olog:NM-TD"]);
  await wipe("outbox", ["msg:"]);
  await wipe("compliance", ["breach:", "rcon:", ...[DEMO_PHONE, ...CHAT_PHONES].map((p) => `prq:${keyOf(p)}:`)]);
  for (const p of [DEMO_PHONE, ...CHAT_PHONES]) await dbDel("chats", `t:${p}`);

  // ------------------------------------------------------------ activity log (stored shape, past times)
  let seq = 0;
  const logs: LogLine[] = [];
  const log = async (at: number, who: Who, action: string, detail: string, orderId?: string, amount?: number) => {
    const entry: LogLine = { at, by: who.id, name: who.name, role: who.role, action, detail, ...(orderId ? { orderId } : {}), ...(amount ? { amount } : {}) };
    const id = `${t36(at)}-${TAG}${String(++seq).padStart(3, "0")}`;
    await dbSet("tower", `log:${dayKey(at)}:${id}`, entry);
    if (orderId) await dbSet("tower", `olog:${orderId}:${id}`, entry);
    logs.push(entry);
  };

  // ------------------------------------------------------------ cases (and the two refunds they made)
  const caseId = (at: number, n: string) => `${t36(at)}-${TAG}-${n}`; // last 6 letters are the customer's reference
  const note = (at: number, by: Who, text: string) => ({ at, by: by.name, text });
  const base = { phone: DEMO_PHONE, ref };
  const c3At = now - (caseH + 5) * H; // overdue by 5 hours
  const c4At = now - caseH * H + 80 * M; // due in 80 minutes
  const c6At = now - 4 * D - 3 * H, c7At = now - 6 * D - 5 * H, c8At = now - 3 * D - 2 * H;
  const refund6: Refund = { id: `${t36(c6At + 2 * H)}-${TAG}-RF0006`, at: c6At + 2 * H, phone: DEMO_PHONE, amount: 45, method: "upi", status: "to_pay", approvedBy: VIKRAM.name, rule: false, note: "Missing Vicks strip, earlier order" };
  const refund7: Refund = { id: `${t36(c7At + 40 * M)}-${TAG}-RF0007`, at: c7At + 40 * M, phone: DEMO_PHONE, amount: 30, method: "wallet", status: "paid", approvedBy: ASHA.name, rule: false, paidAt: c7At + 40 * M, paidBy: ASHA.name };
  const cases: Case[] = [
    { ...base, id: caseId(ago(8), "CS1001"), at: ago(8), orderId: "NM-TD0009", kind: "late", source: "call", status: "open", dueAt: ago(8) + caseH * H, owner: ASHA.name,
      text: "Customer called: order placed over an hour ago and still not here. Needs the paracetamol for her father's fever.", notes: [] },
    { ...base, id: caseId(ago(17), "CS1002"), at: ago(17), orderId: "NM-TD0011", kind: "damaged", source: "chat", status: "open", dueAt: ago(17) + caseH * H, owner: ASHA.name,
      text: "Dolo strip came crushed, half the tablets broken. Wants a refund.",
      notes: [note(ago(16), ASHA, "Asked the customer for a photo of the strip in chat."), note(ago(9), ASHA, "Photo received: strip crushed, 4 tablets broken. Return R-DEMO11 is reported; waiting for HealthFirst to confirm before refunding.")] },
    { ...base, id: caseId(c3At, "CS1003"), at: c3At, kind: "overcharged", source: "email", status: "open", dueAt: c3At + caseH * H, owner: VIKRAM.name,
      text: "Email: charged twice on UPI for last week's order (₹184 two times). Attached bank SMS.",
      notes: [note(c3At + 2 * H, VIKRAM, "Checked the UPI reference with Finance: only one payment reached MedMate. Looks like a bank double debit."), note(c3At + 20 * H, VIKRAM, "Customer sent the bank statement. Waiting for Finance to confirm the bank reversed the second debit.")] },
    { ...base, id: caseId(c4At, "CS1004"), at: c4At, kind: "rude", source: "whatsapp", status: "open", dueAt: c4At + caseH * H, owner: ASHA.name,
      text: "WhatsApp: rider was rude at the gate and refused to come up to the 3rd floor even though the lift works.",
      notes: [note(c4At + 30 * M, ASHA, "Spoke to the rider: says security did not let him in. Asking the customer for the building's visitor rule.")] },
    { ...base, id: caseId(ago(10), "CS1005"), at: ago(10), orderId: "NM-TD0004", kind: "other", source: "staff", status: "resolved", dueAt: ago(10) + caseH * H, owner: ASHA.name,
      text: "Customer asked twice in the app why the order is not moving. Prescription is with the pharmacist.",
      notes: [note(ago(7), ASHA, "HealthFirst says the pharmacist is checking the prescription now.")],
      resolution: { kind: "none", note: "Told the customer the pharmacist is checking her prescription; the order moves as soon as it is approved.", by: ASHA.name, at: ago(4) } },
    { ...base, id: caseId(c6At, "CS1006"), at: c6At, kind: "missing", source: "call", status: "resolved", dueAt: c6At + caseH * H, owner: ASHA.name,
      text: "Vicks strip missing from last week's order; bill shows it.",
      notes: [note(c6At + 40 * M, ASHA, "Sri Sai confirmed the strip was left at the counter. Refund above my limit, asked Vikram.")],
      resolution: { kind: "refund", amount: 45, method: "upi", refundId: refund6.id, note: "Refunding ₹45 for the missing strip to your UPI account.", by: VIKRAM.name, at: c6At + 2 * H, rule: false } },
    { ...base, id: caseId(c7At, "CS1007"), at: c7At, kind: "late", source: "rating", status: "resolved", dueAt: c7At + caseH * H, owner: "MedMate (rating)",
      text: "Rated 2 stars: late, slow. Call the customer.", notes: [note(c7At + 25 * M, ASHA, "Called: delivery took 55 min in the rain. Customer happy with a goodwill credit.")],
      resolution: { kind: "credit", amount: 30, method: "wallet", refundId: refund7.id, note: "Sorry about the wait. ₹30 MedMate Money added.", by: ASHA.name, at: c7At + 40 * M, rule: false } },
    { ...base, id: caseId(c8At, "CS1008"), at: c8At, kind: "wrong", source: "whatsapp", status: "resolved", dueAt: c8At + caseH * H, owner: VIKRAM.name,
      text: "WhatsApp: got Crocin Advance instead of Crocin Pain Relief.",
      notes: [note(c8At + 3 * H, VIKRAM, "JanMed confirmed the mix-up; replacement needs tomorrow's stock."), note(c8At + caseH * H - 2 * H, VIKRAM, "Replacement packed, rider assigned.")],
      resolution: { kind: "replace", note: "Your replacement Crocin Pain Relief was delivered; please keep the wrong pack for the rider to collect.", by: VIKRAM.name, at: c8At + (caseH + 3) * H } },
  ];
  for (const c of cases) await dbSet("cases", `case:${c.id}`, c);
  refund6.caseId = cases[5].id; refund7.caseId = cases[6].id;
  for (const r of [refund6, refund7]) await dbSet("cases", `refund:${r.id}`, r);
  counts["support cases"] = cases.length;
  counts["case refunds"] = 2;

  // ------------------------------------------------------------ support chat inbox (chats/t:<phone>)
  let mn = 0;
  const m = (at: number, from: ChatMsg["from"], text: string, by?: Who, orderId?: string): ChatMsg => ({ id: `${t36(at)}${TAG}${++mn}`, at, from, text, ...(by ? { by: by.name } : {}), ...(orderId ? { orderId } : {}) });
  const closeMsg = "This chat is closed. Write again any time if you need us.";
  const threads: Thread[] = [
    { phone: DEMO_PHONE, name: "Tower Demo", status: "answered", assigned: ASHA.name, startedAt: ago(19), lastAt: ago(11), seenByCustomer: ago(10), caseId: cases[1].id, msgs: [
      m(ago(19), "customer", "Hi, the Dolo strip in today's order came crushed", undefined, "NM-TD0011"),
      m(ago(18.5), "customer", "Half the tablets are broken"),
      m(ago(16), "staff", "Sorry about that! Could you send a photo of the strip?", ASHA),
      m(ago(12), "customer", "Sent the photo. Can I get a refund?"),
      m(ago(11), "staff", "I've opened a complaint for you. You'll get a message with the outcome.", ASHA),
    ] },
    { phone: CHAT_PHONES[0], name: "Priya Menon", status: "waiting", startedAt: ago(9), lastAt: ago(8), waitingSince: ago(9), msgs: [
      m(ago(9), "customer", "Do you deliver insulin after 10 pm in HSR Layout?"),
      m(ago(8), "customer", "Need it for my mother tonight, the fridge one"),
    ] },
    { phone: CHAT_PHONES[1], name: "Arjun Shetty", status: "waiting", assigned: VIKRAM.name, startedAt: ago(40), lastAt: ago(3), waitingSince: ago(3), seenByCustomer: ago(36), msgs: [
      m(ago(40), "customer", "My prescription upload keeps failing"),
      m(ago(37), "staff", "Thanks for waiting. Could you try a photo (JPG) instead of the PDF?", VIKRAM),
      m(ago(3), "customer", "Tried a photo too, it still says the file is too large"),
    ] },
    { phone: CHAT_PHONES[2], name: "Kavya Rao", status: "answered", assigned: ASHA.name, startedAt: ago(70), lastAt: ago(64), seenByCustomer: ago(66), msgs: [
      m(ago(70), "customer", "When will my UPI refund arrive? It's been 3 days"),
      m(ago(66), "staff", "Your refund is approved. MedMate Money is added at once; UPI and bank refunds take up to 5 working days.", ASHA),
      m(ago(65), "customer", "Ok thanks"),
      m(ago(64), "staff", "Is there anything else I can help with?", ASHA),
    ] },
    { phone: CHAT_PHONES[3], name: "Mohammed Irfan", status: "closed", assigned: ASHA.name, startedAt: hrs(26), lastAt: hrs(25), seenByCustomer: hrs(25.3), msgs: [
      m(hrs(26), "customer", "Can I order Azithromycin without a prescription?"),
      m(hrs(25.8), "staff", "Azithromycin needs a valid prescription. You can upload it in the app and a pharmacist will check it.", ASHA),
      m(hrs(25.5), "customer", "Okay, I'll upload it"),
      m(hrs(25), "auto", closeMsg),
    ] },
    { phone: CHAT_PHONES[4], name: "Lakshmi Iyer", status: "closed", assigned: VIKRAM.name, startedAt: hrs(74), lastAt: hrs(73), seenByCustomer: hrs(73.2), msgs: [
      m(hrs(74), "customer", "I want to change the address on my order, I'm at my daughter's place"),
      m(hrs(73.8), "staff", "The order is already packed. I've asked the rider to deliver to the new address; it adds about 10 minutes.", VIKRAM),
      m(hrs(73.4), "customer", "Got it, thank you!"),
      m(hrs(73), "auto", closeMsg),
    ] },
  ];
  for (const t of threads) await dbSet("chats", `t:${t.phone}`, t);
  counts["support chats"] = threads.length;

  // ------------------------------------------------------------ shift handovers (+ who read them)
  const handovers: { at: number; who: Who; text: string; open: number; tags: string[]; stats: { delivered: number; onTimePct: number | null; cancelled: number; live: number; needsPerson: number }; ack?: { who: Who; at: number } }[] = [
    { at: hrs(70), who: VIKRAM, open: 3, tags: ["riders", "pharmacy"], stats: { delivered: 64, onTimePct: 88, cancelled: 3, live: 5, needsPerson: 2 }, ack: { who: MEERA, at: hrs(69.6) },
      text: "Evening shift. Short of 2 riders from 7 to 9 pm (Imran and one new joiner off sick); express promises were missed 4 times. JanMed was slow to accept after 8 pm, called the owner, they had one person at the counter. 3 orders still open, all with riders. Cash deposits: Deepa still to hand in ₹1,240 tomorrow morning." },
    { at: hrs(46), who: MEERA, open: 1, tags: ["cold", "app"], stats: { delivered: 71, onTimePct: 92, cancelled: 1, live: 2, needsPerson: 1 }, ack: { who: VIKRAM, at: hrs(45.7) },
      text: "Day shift. One insulin order hit the cold-chain warning (38 min out), delivered in range at 6.1°C. Rider app froze for about 10 minutes around 2 pm; dispatch done by hand meanwhile, nothing lost. Privacy request from a customer to erase her account is with me, due next week." },
    { at: hrs(22), who: VIKRAM, open: 2, tags: ["customer", "payment"], stats: { delivered: 58, onTimePct: 85, cancelled: 2, live: 3, needsPerson: 2 }, ack: { who: MEERA, at: hrs(21.5) },
      text: "Evening shift. Customer on the double-charge email case keeps calling, Finance says one payment only; case is with me, please don't refund before Finance confirms. Rain from 8 pm, rain mode on for 3 hours. Two orders cancelled: no pharmacy had Volini in stock." },
    { at: hrs(8), who: VIKRAM, open: 4, tags: ["riders", "customer"], stats: { delivered: 23, onTimePct: 91, cancelled: 0, live: 4, needsPerson: 3 },
      text: "Night to morning. Quiet night, 23 delivered. Ravi raised a concern about the security guard at Prestige Tower (Koramangala); please call the building before sending orders there. Customer chat about prescription upload failing is still open, assigned to me, needs the app team. 4 orders live at handover." },
  ];
  for (const [i, h] of handovers.entries()) {
    const key = `handover:${t36(h.at)}-${TAG}${i + 1}`;
    await dbSet("tower", key, { at: h.at, by: h.who.id, name: h.who.name, text: h.text, open: h.open, tags: h.tags, stats: h.stats });
    if (h.ack) await dbSet("tower", `handoverack:${key}`, { by: h.ack.who.name, at: h.ack.at });
    await log(h.at, h.who, "handover", "Shift handover written");
    if (h.ack) await log(h.ack.at, h.ack.who, "handover_ack", `Acknowledged ${h.who.name}'s handover`);
  }
  counts["shift handovers"] = handovers.length;

  // ------------------------------------------------------------ outbox / Messages: every kind, stored only, never sent
  let on = 0;
  const out: OutMsg[] = [];
  const msg = (at: number, phone: string, kind: OutMsg["kind"], text: string, x: Partial<OutMsg> = {}) =>
    out.push({ id: `${t36(at)}-${TAG}${String(++on).padStart(2, "0")}`, at, phone, kind, text, channel: "test", status: "test", ...x });
  const sent = (ch: "whatsapp" | "sms") => ({ channel: ch, status: "sent" as const, providerId: `demo-${ch}-${on + 1}` });
  const failed = (ch: "whatsapp" | "sms", error: string) => ({ channel: ch, status: "failed" as const, error });
  const ref6 = (id: string) => id.slice(-6).toUpperCase();
  msg(ago(9), DEMO_PHONE, "on_the_way", "MedMate: your order NM-TD0010 is on the way with Imran Pasha. Share delivery code 4821 only when you have the parcel.", { orderId: "NM-TD0010", ...sent("whatsapp") });
  msg(ago(8), DEMO_PHONE, "case", `MedMate: we've noted your complaint about order NM-TD0009 (very late). We'll sort it out within ${caseH} hours. Ref ${ref6(cases[0].id)}.`, { orderId: "NM-TD0009", by: ASHA.name });
  msg(ago(8.4), "9000022222", "escalation", "MedMate Tower: 1 urgent problem escalated to you (shift lead), nobody is working on it. #NM-TD0001 Pharmacy has not confirmed. Open the tower: Problems, Escalated.", { orderId: "NM-TD0001", by: "system" });
  msg(ago(62), DEMO_PHONE, "delivered", "MedMate: order NM-TD0011 was delivered. Something wrong? Reply or call us within 2 days.", { orderId: "NM-TD0011", ...sent("whatsapp") });
  msg(ago(11), DEMO_PHONE, "chat", "MedMate support: I've opened a complaint for you. You'll get a message with the outcome.", { by: ASHA.name, ...sent("whatsapp") });
  msg(ago(17), DEMO_PHONE, "case", `MedMate: we've noted your complaint about order NM-TD0011 (damaged or opened pack). We'll sort it out within ${caseH} hours. Ref ${ref6(cases[1].id)}.`, { orderId: "NM-TD0011", by: ASHA.name, ...sent("whatsapp") });
  msg(ago(14), DEMO_PHONE, "update", "MedMate, order NM-TD0008: Your order is running late because of heavy traffic. We'll update the time as soon as we can.", { orderId: "NM-TD0008", ...failed("whatsapp", "(#131047) Re-engagement message: more than 24 hours since the customer last replied; a template is needed") });
  msg(ago(4), DEMO_PHONE, "case", "MedMate: about your complaint on NM-TD0004: Told the customer the pharmacist is checking her prescription; the order moves as soon as it is approved.", { orderId: "NM-TD0004", by: ASHA.name });
  msg(ago(37), CHAT_PHONES[1], "chat", "MedMate support: Thanks for waiting. Could you try a photo (JPG) instead of the PDF?", { by: VIKRAM.name, ...failed("sms", "Message body rejected: no DLT template registered for this text") });
  msg(ago(66), CHAT_PHONES[2], "chat", "MedMate support: Your refund is approved. MedMate Money is added at once; UPI and bank refunds take up to 5 working days.", { by: ASHA.name });
  msg(c6At + 2 * H, DEMO_PHONE, "refund", "MedMate: your refund of ₹45 for your complaint is approved and will reach your UPI account within 5 working days. Refunding ₹45 for the missing strip to your UPI account.", { by: VIKRAM.name, ...sent("sms") });
  msg(c7At + 40 * M, DEMO_PHONE, "refund", "MedMate: ₹30 has been added to your MedMate Money for your complaint. Sorry about the wait. ₹30 MedMate Money added.", { by: ASHA.name });
  msg(hrs(30), "9000000881", "partner", "MedMate: your Growth plan for this month is ₹999. It will be taken from this month's payout unless you pay it first.", { by: "MedMate", ...sent("sms") });
  msg(hrs(29), "9000000882", "partner", "MedMate: thanks for asking to partner with us, Wellness Medicals. Our team will call you within one working day.", { by: "MedMate", ...failed("sms", "The 'To' number is not a mobile number") });
  msg(hrs(20), "9000033333", "escalation", "MedMate Tower: 2 urgent problems escalated to you (city manager), nobody is working on them. Rider has not picked up; Cold-chain parcel 38 min since pickup. Open the tower: Problems, Escalated.", { by: "system", ...failed("sms", "Twilio: trial account can only text verified numbers") });
  msg(hrs(5), "9000011111", "test", "MedMate: test message from the control tower. If you got this, customer messages work.", { by: MEERA.name });
  msg(hrs(4.9), "9000011111", "test", "MedMate: test message from the control tower. If you got this, customer messages work.", { by: MEERA.name, ...sent("sms") });
  for (const x of out) await dbSet("outbox", `msg:${x.id}`, x);
  counts["outbox messages"] = out.length;

  // ------------------------------------------------------------ privacy requests (one of each kind)
  let pn = 0;
  const pid = (at: number) => `${t36(at)}${TAG}${++pn}`;
  const prq = (phone: string, at: number, kind: PrivacyReq["kind"], text: string, close?: { status: "done" | "declined"; at: number; reply: string }): PrivacyReq => ({
    id: pid(at), key: keyOf(phone), at, phone, kind, text, status: close?.status ?? "open", dueAt: at + grievanceDays * D,
    ...(close ? { reply: close.reply, closedAt: close.at, closedBy: MEERA.name } : {}),
  });
  const privacy: PrivacyReq[] = [
    prq(DEMO_PHONE, now - 2 * D, "access", "Please send me a copy of all the data you hold about me, including my prescriptions."),
    prq(CHAT_PHONES[1], now - (grievanceDays + 2) * D, "correct", "My name is spelt wrong on the invoices: Arjun Shety should be Arjun Shetty."),
    prq(CHAT_PHONES[4], now - (grievanceDays - 2) * D, "erase", "Please delete my account and order history, I have moved out of Bengaluru."),
    prq(DEMO_PHONE, now - 12 * D, "withdraw", "Stop using my data for offers and marketing messages.", { status: "done", at: now - 10 * D, reply: "Done: marketing messages are off for your number. Order updates still reach you." }),
    prq(CHAT_PHONES[2], now - 20 * D, "nominate", "I want my son to be able to manage my account if I can't.", { status: "done", at: now - 15 * D, reply: "Your nominee is recorded. They can contact the grievance officer with proof if they ever need to act for you." }),
    prq(CHAT_PHONES[3], now - 9 * D, "complaint", "You sent me an SMS I never agreed to.", { status: "declined", at: now - 6 * D, reply: "We checked: the SMS was the delivery update for your own order, which we must send. No marketing messages went to your number." }),
  ];
  for (const r of privacy) await dbSet("compliance", `prq:${r.key}:${r.id}`, r);
  counts["privacy requests"] = privacy.length;

  // ------------------------------------------------------------ data breaches
  const b1 = now - 24 * D, b2 = now - 30 * H, b3 = now - 6 * D;
  const breaches: Breach[] = [
    { id: `${t36(b1)}${TAG}1`, foundAt: b1, loggedAt: b1 + 2 * H, by: MEERA.name, people: 18,
      what: "Label printer at a partner pharmacy printed 18 order slips with full phone numbers; the slips were left in the shared rider pickup tray for a day.",
      data: "Customer names, full mobile numbers, delivery addresses",
      boardAt: b1 + 40 * H, boardBy: MEERA.name, peopleAt: b1 + 50 * H, peopleBy: MEERA.name, closedAt: now - 18 * D, closedBy: MEERA.name,
      notes: [{ at: b1 + 3 * H, by: MEERA.name, text: "Slips collected and shredded; printer template changed to show the last 4 digits only." }, { at: b1 + 40 * H, by: MEERA.name, text: "Reported to the Data Protection Board through the portal." }, { at: b1 + 50 * H, by: MEERA.name, text: "All 18 customers told by SMS and email." }] },
    { id: `${t36(b2)}${TAG}2`, foundAt: b2, loggedAt: b2 + 1 * H, by: MEERA.name, people: 2,
      what: "A screenshot of the Problems queue (two customer first names and areas) was posted by mistake in a riders' WhatsApp group.",
      data: "Customer first names, delivery areas, last 4 digits of phone", notes: [{ at: b2 + 2 * H, by: MEERA.name, text: "Message deleted within 20 minutes; group admin confirmed nobody forwarded it." }] },
    { id: `${t36(b3)}${TAG}3`, foundAt: b3, loggedAt: b3 + 1 * H, by: MEERA.name, people: 6,
      what: "A rider's phone was stolen while signed in to the rider app, with 6 live and recent deliveries visible.",
      data: "Customer first names and delivery addresses of 6 orders", boardAt: b3 + 30 * H, boardBy: MEERA.name,
      notes: [{ at: b3 + 2 * H, by: MEERA.name, text: "Rider session ended from the tower; police complaint filed by the rider." }, { at: b3 + 30 * H, by: MEERA.name, text: "Reported to the Board. Still to tell the 6 customers." }] },
  ];
  for (const b of breaches) await dbSet("compliance", `breach:${b.id}`, b);
  counts["data breaches"] = breaches.length;
  // ------------------------------------------------------------ rider concerns
  const ravi = { name: "Ravi Kumar", phone: "9876501234" }, imran = { name: "Imran Pasha", phone: "9845011122" }, deepa = { name: "Deepa N", phone: "9741033344" };
  const con = (r: { name: string; phone: string }, at: number, kind: Concern["kind"], text: string, orderId?: string, close?: { at: number; by: Who; reply: string }): Concern => ({
    id: `${t36(at)}${TAG}${kind}`, at, phone: r.phone, name: r.name, kind, text, ...(orderId ? { orderId } : {}), status: close ? "resolved" : "open", dueAt: at + concernDays * D,
    ...(close ? { reply: close.reply, closedAt: close.at, closedBy: close.by.name } : {}),
  });
  const concernList: Concern[] = [
    con(ravi, ago(13), "safety", "Gate locked at Prestige Tower. The security guard shouted at me and pushed my bike. Customer is not answering.", "NM-TD0008"),
    con(deepa, now - 3 * D, "pay", "Last week's pay is ₹240 less than my trips. Three express trips on Saturday are missing."),
    con(deepa, now - (concernDays + 1) * D, "harassment", "A customer in Jayanagar keeps calling my personal number after the delivery."),
    con(imran, now - 9 * D, "app", "Rider app logs me out every time I lose network in the basement.", undefined, { at: now - 8 * D, by: VIKRAM, reply: "Fixed in the latest app update. Please update from the link we sent; you stay signed in for 12 hours now." }),
    con(ravi, now - 15 * D, "deactivation", "My account was blocked for 2 days and nobody told me why.", undefined, { at: now - 12 * D, by: MEERA, reply: "Sorry: you were blocked by mistake after a cash deposit was recorded late. It is reversed and the 2 days' minimum pay is added." }),
  ];
  for (const c of concernList) await dbSet("compliance", `rcon:${c.id}`, c);
  counts["rider concerns"] = concernList.length;

  // ------------------------------------------------------------ recall batch and cold readings on the demo orders
  try {
    const r = await updateUser(ref, (u) => {
      const orders = (Array.isArray(u.data.orders) ? u.data.orders : []) as { id: string; batches?: unknown; cold?: unknown; stageAt?: number[] }[];
      const set: Record<string, Record<string, { id: string; qty: number; batch: string; exp: string }[]>> = {
        "NM-TD0007": { hf: [{ id: "p2", qty: 1, batch: "CRC2409B", exp: "09/27" }, { id: "p5", qty: 1, batch: "VKS2311A", exp: "11/28" }] },
        "NM-TD0009": { na: [{ id: "p1", qty: 2, batch: DEMO_DESK_BATCH, exp: "08/27" }, { id: "p2", qty: 1, batch: "CRC2409B", exp: "09/27" }] },
        "NM-TD0010": { hf: [{ id: "p5", qty: 1, batch: "VKS2311A", exp: "11/28" }] },
        "NM-TD0011": { hf: [{ id: "p1", qty: 1, batch: DEMO_DESK_BATCH, exp: "08/27" }] },
        "NM-TD0012": { hf: [{ id: "p1", qty: 2, batch: DEMO_DESK_BATCH, exp: "08/27" }] },
        "NM-TD0013": { hf: [{ id: "p1", qty: 1, batch: DEMO_DESK_BATCH, exp: "08/27" }] },
      };
      let n = 0;
      for (const o of orders) {
        if (set[o.id]) { o.batches = set[o.id]; n++; }
        if (o.id === "NM-TD0013") {
          const packed = o.stageAt?.[1] ?? ago(38), picked = o.stageAt?.[2] ?? ago(37);
          o.cold = [{ at: packed, temp: 4.6, by: "Meena Rao", where: "pack", box: `CB-${TAG}` }, { at: picked, temp: 5.2, by: "Deepa N", where: "pickup" }];
        }
      }
      return n;
    });
    counts["orders with recall batch"] = r.out;
  } catch { counts["orders with recall batch"] = 0; } // the live demo customer isn't there yet

  // ------------------------------------------------------------ team saved views
  const view = (n: number, tab: TowerTab, name: string, params: Record<string, string>, who: Who, at: number): SavedView =>
    ({ id: `${TAG}V${n}`, tab, name, params: new URLSearchParams(params).toString(), by: who.id, byName: who.name, shared: true, at, updatedAt: at });
  const views: SavedView[] = [
    view(1, "queue", "Escalated only", { f: "esc" }, VIKRAM, hrs(50)),
    view(2, "riders", "On shift now", { filter: "active" }, VIKRAM, hrs(49)),
    view(3, "returns", "Waiting for a decision", { status: "reported" }, ASHA, hrs(30)),
    view(4, "cases", "Overdue complaints", { status: "overdue" }, MEERA, hrs(28)),
    view(5, "chat", "Waiting 5+ min", { status: "waiting", f: JSON.stringify({ late: true }) }, ASHA, hrs(27)),
  ];
  for (const v of views) { await dbSet("tower", `view:${v.id}`, v); await log(v.at, staffWho(v.by), "view", `Shared a team view "${v.name}" (${v.tab})`); }
  counts["team views"] = views.length;

  // ------------------------------------------------------------ the rest of the activity log
  const L: [number, Who, string, string, string?, number?][] = [
    // three to four days ago
    [hrs(80), MEERA, "sign_in", "Signed in with Google"],
    [hrs(79.5), MEERA, "settings", `Case deadline ${caseH} h; refunds by rule up to ₹${s.ops.autoRefundUpTo}`],
    [hrs(78), MEERA, "export", `Downloaded the Schedule H1 register ${ymd(now - 34 * D)} to ${ymd(now - 4 * D)} (42 entries)`],
    [hrs(76), VIKRAM, "rain_mode", "Rain mode on: extra minutes added to every promise"],
    [hrs(75), MEERA, "eta_apply", `Promised times: ${pharmacy("hf").name} 18 min, ${pharmacy("jm").name} 22 min`],
    [hrs(73), VIKRAM, "rain_mode", "Rain mode off"],
    [hrs(72), ASHA, "stock", `${pharmacy("ss").name}: Volini Gel out of stock`],
    [hrs(73.1), VIKRAM, "chat_close", `Closed a chat with ••••${CHAT_PHONES[4].slice(-4)}`],
    [c6At, ASHA, "case_open", "Case: Missing item (Phone call)"],
    [c6At + 40 * M, ASHA, "approval_asked", "Asked a shift lead to approve a ₹45 refund (above the desk limit)"],
    [c6At + 2 * H, VIKRAM, "case_resolve", "Missing item: refund ₹45", undefined, 45],
    [c8At, ASHA, "case_open", "Case: Wrong item (WhatsApp)"],
    [c8At + (caseH + 3) * H, VIKRAM, "case_resolve", "Wrong item: replace"],
    [c7At + 40 * M, ASHA, "case_resolve", "Very late: credit ₹30", undefined, 30],
    // two days ago
    [hrs(60), VIKRAM, "close_store", `${pharmacy("lp").name} marked closed for today`],
    [hrs(56), VIKRAM, "close_store", `${pharmacy("lp").name} reopened`],
    [hrs(54), MEERA, "partner_record", `${pharmacy("na").name}: partner record updated`],
    [hrs(53), MEERA, "rider_record", "Rider record: Deepa N"],
    [hrs(52), VIKRAM, "rider_status", "Suspended rider ••••1122: two cash deposits missed"],
    [hrs(48), ASHA, "stock", `${pharmacy("ss").name}: Volini Gel back in stock`],
    [hrs(47), VIKRAM, "fraud_review", "Fraud flag reviewed: same address, 4 accounts; a family, no action"],
    [hrs(46), VIKRAM, "reveal_phone", "Saw the phone number of rider Deepa N"],
    [c3At, VIKRAM, "case_open", "Case: Charged too much (Email)"],
    [hrs(30), VIKRAM, "rider_status", "Reinstated rider ••••1122: deposits handed in, explained the rule"],
    [hrs(29), ASHA, "dispatch_open", "Opened to every rider on duty"],
    [hrs(28), ASHA, "approval_asked", "Asked for approval: ₹100 goodwill credit for a late order"],
    [hrs(27.8), VIKRAM, "approval_given", "Approved ₹100 goodwill credit asked by Asha R"],
    [hrs(27.7), VIKRAM, "credit", `MedMate Money to customer ••••${CHAT_PHONES[2].slice(-4)}: Late delivery`, undefined, 100],
    [hrs(26), VIKRAM, "printed", "Printed the fallback sheet (14 live orders)"],
    [hrs(25), ASHA, "chat_close", `Closed a chat with ••••${CHAT_PHONES[3].slice(-4)}`],
    [c4At, ASHA, "case_open", "Case: Rude rider or pharmacy (WhatsApp)"],
    [hrs(20), MEERA, "export", `Downloaded the rider welfare-fee report ${ymd(now - 30 * D)} to ${ymd(now - D)}`],
    [hrs(19.9), SYSTEM, "escalation_sms", "Texted Meera K (city manager) about 2 escalated problems, but it failed: Twilio: trial account can only text verified numbers"],
    [hrs(9), ASHA, "sign_in", "Signed in with Google"],
    [hrs(8.6), VIKRAM, "sign_in", "Signed in with Google"],
    [hrs(5), MEERA, "settings", "Sent a test message to check customer messages"],
    // today, on the live demo orders
    [ago(17), SYSTEM, "auto_dispatch", "Offered to Imran Pasha (1.4 km away)", "NM-TD0006"],
    [ago(17), ASHA, "case_open", "Case opened from support chat", "NM-TD0011"],
    [ago(15), ASHA, "dispatch_open", "Opened to every rider on duty", "NM-TD0005"],
    [ago(13), { id: `rider:${ravi.phone}`, name: ravi.name, role: "Rider" }, "rider_concern", "Raised a concern: Safety or accident"],
    [ago(12), ASHA, "note", "Rider says the gate is locked; called the customer twice, no answer. Trying the office reception.", "NM-TD0008"],
    [ago(11.5), ASHA, "call", "Test mode: would call the customer (no phone provider set up)", "NM-TD0008"],
    [ago(11), { id: "store:hf-pharmacist", name: `Meena Rao · ${pharmacy("hf").name}`, role: "Registered pharmacist" }, "store_accept", "Accepted the order", "NM-TD0004"],
    [ago(10), VIKRAM, "reveal", "Viewed customer number: building security needs it to let the rider in", "NM-TD0008"],
    [ago(10), ASHA, "case_open", "Case: Something else (Staff noticed)", "NM-TD0004"],
    [ago(9), SYSTEM, "escalated", "To the shift lead: Pharmacy has not confirmed (#NM-TD0001). Urgent for 5 min and nobody is working on it", "NM-TD0001"],
    [ago(8.4), SYSTEM, "escalation_sms", "Texted Vikram S (shift lead) about 1 escalated problem (test mode: kept in Messages, not sent)"],
    [ago(8), ASHA, "case_open", "Case: Very late (Phone call)", "NM-TD0009"],
    [ago(7.5), VIKRAM, "claim", "confirm", "NM-TD0001"],
    [ago(7), VIKRAM, "call", `Test mode: would call ${pharmacy("hf").name} (no phone provider set up)`, "NM-TD0001"],
    [ago(6), VIKRAM, "claim", "pickup", "NM-TD0006"],
    [ago(4), ASHA, "case_resolve", "Something else: none", "NM-TD0004"],
    [ago(3), VIKRAM, "release", "pickup", "NM-TD0006"],
  ];
  for (const [at, who, action, detail, orderId, amount] of L) await log(at, who, action, detail, orderId, amount);
  // The compliance records' own lines.
  for (const r of privacy) if (r.closedAt) await log(r.closedAt, MEERA, "privacy_closed", `Privacy request ${r.id} (${r.kind}) marked ${r.status}`);
  for (const b of breaches) {
    await log(b.loggedAt, MEERA, "breach_logged", `Data breach logged (${b.people} people): ${b.what.slice(0, 120)}`);
    if (b.boardAt) await log(b.boardAt, MEERA, "breach_updated", `Data breach ${b.id}: board`);
    if (b.peopleAt) await log(b.peopleAt, MEERA, "breach_updated", `Data breach ${b.id}: people`);
    if (b.closedAt) await log(b.closedAt, MEERA, "breach_updated", `Data breach ${b.id}: close`);
  }
  for (const c of concernList) if (c.closedAt) await log(c.closedAt, c.closedBy === VIKRAM.name ? VIKRAM : MEERA, "concern_resolved", `Rider concern ${c.id} answered`);
  counts["activity lines"] = logs.length;
  return counts;
}
