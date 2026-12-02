import { randomBytes } from "crypto";
import { dbGet, dbGetMany, dbList, dbSet } from "./db";
import { HttpError } from "./http";
import { notify } from "./notify";
import { loadUser, orderRows, updateUser } from "./user";
import { getSettings } from "./tower/settings";
import type { Staff } from "./tower/staff";

/**
 * Customer support cases (Tier 2, item 10) and the refunds ledger (item 12).
 *
 * A case is a customer's complaint: wrong or missing item, damaged pack, overcharged, late, rude behaviour, other.
 * Staff open one from a call, WhatsApp or email; a rating of 1 or 2 stars opens one by itself. Each case has a
 * deadline (Settings: hours to resolve), notes, and a resolution: refund, MedMate Money credit, replacement, or none.
 *
 * Refunds by rule: a refund up to the set amount is approved at once when it is the customer's first refund in 30 days
 * and the complaint is about the order (wrong, missing, damaged, overcharged, late). Anything else needs a shift lead
 * or city manager. A refund to MedMate Money is paid at once; a refund to UPI or bank stays "to pay" until Finance
 * records the bank reference (UTR). Customers get a message at each step.
 */
export const CASE_KINDS = { wrong: "Wrong item", missing: "Missing item", damaged: "Damaged or opened pack", overcharged: "Charged too much", late: "Very late", rude: "Rude rider or pharmacy", other: "Something else" } as const;
export type CaseKind = keyof typeof CASE_KINDS;
export const CASE_SOURCES = { call: "Phone call", chat: "Support chat", whatsapp: "WhatsApp", email: "Email", rating: "Low rating", staff: "Staff noticed" } as const;
const RULE_KINDS: CaseKind[] = ["wrong", "missing", "damaged", "overcharged", "late"];

export type Note = { at: number; by: string; text: string };
export type Case = {
  id: string; at: number; phone: string; ref: string; orderId?: string; kind: CaseKind; source: keyof typeof CASE_SOURCES; text: string;
  status: "open" | "resolved"; dueAt: number; owner?: string; notes: Note[];
  resolution?: { kind: "refund" | "credit" | "replace" | "none"; amount?: number; method?: Refund["method"]; refundId?: string; note: string; by: string; at: number; rule?: boolean };
};
export type Refund = {
  id: string; at: number; phone: string; orderId?: string; caseId?: string; amount: number; method: "wallet" | "upi" | "bank";
  status: "to_pay" | "paid" | "failed"; approvedBy: string; rule: boolean; utr?: string; paidAt?: number; paidBy?: string; note?: string;
};

const stamp = () => `${Date.now().toString(36).padStart(9, "0")}-${randomBytes(3).toString("hex")}`;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const phoneOf = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "").slice(-10) : "");
const keyOf = (id: string) => `case:${id}`;

/** Opens a case for a customer (by phone, or by order number). */
export async function openCase(by: string, b: { phone?: unknown; orderId?: unknown; kind?: unknown; source?: unknown; text?: unknown }) {
  const kind = (Object.keys(CASE_KINDS) as CaseKind[]).find((k) => k === b.kind);
  if (!kind) throw new HttpError(400, "Choose what the complaint is about");
  const source = (Object.keys(CASE_SOURCES) as (keyof typeof CASE_SOURCES)[]).find((k) => k === b.source) ?? "call";
  const text = clip(b.text, 1000);
  if (text.length < 5) throw new HttpError(400, "Write what the customer said");
  let phone = phoneOf(b.phone), orderId = clip(b.orderId, 24).toUpperCase() || undefined, ref = "";
  if (orderId) {
    const row = (await orderRows({ placedSince: Date.now() - 90 * 864e5 })).find((r) => r.id === orderId);
    if (!row) throw new HttpError(404, "No order with that number in the last 90 days");
    phone = row.phone; ref = row.user_key;
  } else {
    if (phone.length !== 10) throw new HttpError(400, "Enter the customer's mobile number or an order number");
    const u = await loadUser(phone);
    if (!u) throw new HttpError(404, "No customer with that number");
  }
  if (!ref) ref = (await import("./db")).keyOf(phone);
  const s = await getSettings();
  const c: Case = { id: stamp(), at: Date.now(), phone, ref, orderId, kind, source, text, status: "open", dueAt: Date.now() + s.ops.caseHours * 3600e3, notes: [], owner: by };
  await dbSet("cases", keyOf(c.id), c);
  await notify(phone, `MedMate: we've noted your complaint${orderId ? ` about order ${orderId}` : ""} (${CASE_KINDS[kind].toLowerCase()}). We'll sort it out within ${s.ops.caseHours} hours. Ref ${c.id.slice(-6).toUpperCase()}.`, "case", orderId, by);
  return c;
}

/** A 1- or 2-star rating opens a case by itself, once per order. */
export async function caseFromRating(phone: string, orderId: string, stars: number, tags: string[]) {
  if (stars > 2) return;
  const all = await listCases({});
  if (all.some((c) => c.orderId === orderId && c.source === "rating")) return;
  const kind: CaseKind = tags.some((t) => /late|slow/i.test(t)) ? "late" : tags.some((t) => /damag|open/i.test(t)) ? "damaged" : tags.some((t) => /rude|behav/i.test(t)) ? "rude" : tags.some((t) => /wrong/i.test(t)) ? "wrong" : "other";
  await openCase("MedMate (rating)", { orderId, kind, source: "rating", text: `Rated ${stars} star${stars === 1 ? "" : "s"}${tags.length ? `: ${tags.join(", ")}` : ""}. Call the customer.` }).catch(() => {});
}

export async function listCases(f: { status?: string; since?: number }) {
  const keys = await dbList("cases", "case:");
  const all = (await dbGetMany<Case>("cases", keys)).map((x) => x.value);
  return all.filter((c) => (!f.status || c.status === f.status) && (!f.since || c.at >= f.since)).sort((a, b) => (a.status === b.status ? a.dueAt - b.dueAt : a.status === "open" ? -1 : 1));
}

export async function addNote(id: string, by: string, text: unknown) {
  const c = await dbGet<Case>("cases", keyOf(id));
  if (!c) throw new HttpError(404, "Case not found");
  const t = clip(text, 500);
  if (t.length < 2) throw new HttpError(400, "Write a note");
  await dbSet("cases", keyOf(id), { ...c, notes: [...c.notes, { at: Date.now(), by, text: t }], owner: c.owner ?? by });
}

/** Refunds for this customer in the last 30 days (ledger and approved returns). */
async function recentRefunds(phone: string) {
  const since = Date.now() - 30 * 864e5;
  const n = (await listRefunds({ since })).filter((r) => r.phone === phone && r.status !== "failed").length;
  const rows = await orderRows({ placedSince: since - 30 * 864e5 });
  const ret = rows.filter((r) => r.phone === phone && (r.data as { ret?: { status?: string; at?: number } }).ret?.status === "refunded" && ((r.data as { ret?: { at?: number } }).ret?.at ?? 0) >= since).length;
  return n + ret;
}

/** Whether a refund of this size would be approved by rule, and why not. */
export async function ruleCheck(c: Case, amount: number) {
  const s = await getSettings();
  if (!RULE_KINDS.includes(c.kind)) return { ok: false, why: "This kind of complaint needs a person to decide" };
  if (!c.orderId) return { ok: false, why: "No order on the case" };
  if (amount > s.ops.autoRefundUpTo) return { ok: false, why: `Above ₹${s.ops.autoRefundUpTo}` };
  if ((await recentRefunds(c.phone)) > 0) return { ok: false, why: "Already refunded in the last 30 days" };
  const total = (await orderRows({ placedSince: Date.now() - 90 * 864e5 })).find((r) => r.id === c.orderId);
  if (total && amount > Number((total.data as { total?: number }).total ?? 0)) return { ok: false, why: "More than the order total" };
  return { ok: true, why: "" };
}

/** Resolves a case. Refunds above the rule need a lead or manager; support is view only. */
export async function resolveCase(s: Staff, id: string, b: { kind?: unknown; amount?: unknown; method?: unknown; note?: unknown }) {
  if (s.role === "support") throw new HttpError(403, "Support is view only");
  const c = await dbGet<Case>("cases", keyOf(id));
  if (!c) throw new HttpError(404, "Case not found");
  if (c.status !== "open") throw new HttpError(409, "Already resolved");
  const kind = (["refund", "credit", "replace", "none"] as const).find((k) => k === b.kind);
  if (!kind) throw new HttpError(400, "Choose refund, credit, replacement or no action");
  const note = clip(b.note, 500);
  if (note.length < 5) throw new HttpError(400, "Write what you told the customer");
  const settings = await getSettings();
  let amount: number | undefined, method: Refund["method"] | undefined, refundId: string | undefined, rule = false;
  if (kind === "refund" || kind === "credit") {
    amount = Math.round(Number(b.amount));
    if (!Number.isFinite(amount) || amount < 1 || amount > 5000) throw new HttpError(400, "Enter an amount from ₹1 to ₹5,000");
    method = kind === "credit" ? "wallet" : (["wallet", "upi", "bank"] as const).find((m) => m === b.method) ?? "upi";
    const check = await ruleCheck(c, amount);
    rule = check.ok;
    const limit = s.role === "agent" ? settings.creditLimit.agent : Infinity;
    if (!rule && s.role === "agent" && amount > limit) throw new HttpError(403, `${check.why}. A shift lead or city manager must approve this refund.`);
    const r: Refund = { id: stamp(), at: Date.now(), phone: c.phone, orderId: c.orderId, caseId: c.id, amount, method, status: method === "wallet" ? "paid" : "to_pay", approvedBy: rule ? `Rule (opened by ${s.name})` : s.name, rule, ...(method === "wallet" ? { paidAt: Date.now(), paidBy: s.name } : {}) };
    if (method === "wallet") await updateUser(c.ref, (u) => { u.data.wallet = (typeof u.data.wallet === "number" ? u.data.wallet : 0) + amount!; });
    await dbSet("cases", `refund:${r.id}`, r);
    refundId = r.id;
    await notify(c.phone, method === "wallet" ? `MedMate: ₹${amount} has been added to your MedMate Money for ${c.orderId ?? "your complaint"}. ${note}` : `MedMate: your refund of ₹${amount} for ${c.orderId ?? "your complaint"} is approved and will reach your ${method === "upi" ? "UPI account" : "bank account"} within 5 working days. ${note}`, "refund", c.orderId, s.name);
  } else {
    await notify(c.phone, `MedMate: about your complaint${c.orderId ? ` on ${c.orderId}` : ""}: ${note}`, "case", c.orderId, s.name);
  }
  const resolved: Case = { ...c, status: "resolved", resolution: { kind, amount, method, refundId, note, by: s.name, at: Date.now(), rule } };
  await dbSet("cases", keyOf(id), resolved);
  return resolved;
}

// ------------------------------------------------------------------ refunds ledger and cash
export async function listRefunds(f: { since?: number; status?: string }) {
  const keys = await dbList("cases", "refund:");
  return (await dbGetMany<Refund>("cases", keys)).map((x) => x.value).filter((r) => (!f.since || r.at >= f.since) && (!f.status || r.status === f.status)).sort((a, b) => b.at - a.at);
}

/** Finance records a UPI or bank refund as paid (with the bank reference) or failed. Leads and managers. */
export async function markRefund(s: Staff, id: string, b: { status?: unknown; utr?: unknown; note?: unknown }) {
  if (s.role !== "manager" && s.role !== "lead") throw new HttpError(403, "A shift lead or city manager records refund payments");
  const r = await dbGet<Refund>("cases", `refund:${id}`);
  if (!r) throw new HttpError(404, "Refund not found");
  if (r.status === "paid") throw new HttpError(409, "Already paid");
  const status = b.status === "paid" ? "paid" : b.status === "failed" ? "failed" : null;
  if (!status) throw new HttpError(400, "Mark it paid or failed");
  const utr = clip(b.utr, 30).toUpperCase();
  if (status === "paid" && !/^[A-Z0-9]{8,30}$/.test(utr)) throw new HttpError(400, "Enter the bank reference (UTR) from the payment");
  const next: Refund = { ...r, status, utr: utr || undefined, paidAt: Date.now(), paidBy: s.name, note: clip(b.note, 200) || r.note };
  await dbSet("cases", `refund:${id}`, next);
  if (status === "paid") await notify(r.phone, `MedMate: your refund of ₹${r.amount} has been sent. Bank reference ${utr}.`, "refund", r.orderId, s.name);
  return next;
}

type Ord = { id: string; at: number; stage?: number; stageAt?: number[]; status?: string; pay?: string; total?: number; paid?: { ref?: string; sample?: boolean }; cash?: { amount: number; at: number; by?: { name: string; phone: string } } };
type RiderDoc = { name: string; phone: string; deposits?: { at: number; amount: number; by: string }[] };
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);

/**
 * Daily money check: cash riders collected against cash handed in, per rider and day, and prepaid orders with no
 * payment reference (money MedMate may not have received).
 */
export async function reconciliation(from: number, to: number) {
  const rows = await orderRows({ placedSince: from - 2 * 864e5 });
  const byRider = new Map<string, { name: string; phone: string; days: Map<string, { collected: number; orders: number; deposited: number }> }>();
  const day = (phone: string, name: string, d: string) => {
    const r = byRider.get(phone) ?? { name, phone, days: new Map() };
    byRider.set(phone, r);
    const x = r.days.get(d) ?? { collected: 0, orders: 0, deposited: 0 };
    r.days.set(d, x);
    return x;
  };
  let prepaid = 0, cod = 0, codValue = 0, prepaidValue = 0;
  const unpaid: { id: string; at: number; total: number }[] = [];
  for (const r of rows) {
    const o = r.data as unknown as Ord;
    const done = o.stageAt?.[3];
    if (o.status === "cancelled" || (o.stage ?? 0) !== 3 || !done || done < from || done >= to) continue;
    if (o.pay === "cod") {
      cod++; codValue += Number(o.total) || 0;
      if (o.cash?.by) { const x = day(o.cash.by.phone, o.cash.by.name, ymd(o.cash.at)); x.collected += Number(o.cash.amount) || 0; x.orders++; }
    } else {
      prepaid++; prepaidValue += Number(o.total) || 0;
      if (!o.paid?.ref || o.paid.sample) unpaid.push({ id: o.id, at: o.at, total: Number(o.total) || 0 });
    }
  }
  const docs = (await dbGetMany<RiderDoc>("riders", await (await import("./db")).dbKeys("riders"))).map((x) => x.value);
  for (const d of docs) for (const dep of d.deposits ?? []) if (dep.at >= from && dep.at < to) day(d.phone, d.name, ymd(dep.at)).deposited += dep.amount;
  const riders = [...byRider.values()].map((r) => {
    const days = [...r.days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, x]) => ({ date, ...x, gap: x.collected - x.deposited }));
    return { name: r.name, phone: "••••••" + r.phone.slice(-4), collected: days.reduce((s, x) => s + x.collected, 0), deposited: days.reduce((s, x) => s + x.deposited, 0), days };
  }).map((r) => ({ ...r, gap: r.collected - r.deposited })).sort((a, b) => b.gap - a.gap);
  return { cod, codValue, prepaid, prepaidValue, unpaid, riders };
}
