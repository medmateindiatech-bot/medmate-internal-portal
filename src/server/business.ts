import { createHash, randomBytes, randomInt } from "crypto";
import { PHARMACIES, product, SHOP_OFFERS, type Pharmacy } from "@/lib/data";
import { DEFAULT_COORDS } from "@/lib/family";
import { dbGet, dbGetMany, dbList, dbSet } from "./db";
import { HttpError } from "./http";
import { notify } from "./notify";
import { partner, scorecards } from "./partners";
import { setExtraStoreAccounts } from "./store/auth";
import { orderRows } from "./user";
import { docProblems, promoSpend } from "./ops-math";
export { docProblems, promoSpend };
import { getSettings, saveSettings, type Plan, type Settings } from "./tower/settings";
import type { Staff } from "./tower/staff";

/**
 * Pharmacy business, run from the tower: offers each pharmacy gives, paid promotions (pharmacies paying for more
 * orders), subscription plans and monthly bills, and the sales and onboarding pipeline from first call to "live".
 *
 * Promotions: a promoted pharmacy is listed first, marked "Promoted", and is recommended over another pharmacy that
 * is at most `promoMaxBoost` rupees cheaper and no faster (never over one that has more of the basket). It pays
 * `cpo` rupees per delivered order it led while promoted, up to its daily budget; once the day's budget is used the
 * promotion rests until tomorrow. Spend is taken from the pharmacy's monthly payout. Medicines themselves are never
 * advertised: promotion is of the pharmacy, never of a prescription product.
 *
 * Going live from the pipeline creates the pharmacy for the customer app, its partner record, a trial subscription and
 * an owner login for the pharmacy dashboard, with no code change or redeploy.
 */
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const dayStart = (d: string) => Date.parse(`${d}T00:00:00+05:30`);
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const stamp = () => `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const manager = (s: Staff, what: string) => { if (s.role !== "manager") throw new HttpError(403, `Only a city manager ${what}`); };
const notSupport = (s: Staff) => { if (s.role === "support") throw new HttpError(403, "Support is view only"); };
const known = (ph: string) => { if (!PHARMACIES.some((p) => p.id === ph)) throw new HttpError(404, "Unknown pharmacy"); };

// ------------------------------------------------------------------ pharmacies created from the tower
type StoreLogin = { id: string; name: string; role: "owner" | "pharmacist" | "counter"; ph: string; pinSha256: string };
let syncedAt = 0;
/**
 * Pharmacies that went live from the tower live in the database. This adds them to the app's pharmacy list and their
 * dashboard logins to the sign-in list. Cheap enough to call at the top of any route that needs pharmacies.
 */
export async function syncStores(force = false) {
  if (!force && Date.now() - syncedAt < 15_000) return;
  syncedAt = Date.now();
  const stores = (await dbGetMany<Pharmacy>("partners", await dbList("partners", "store:"))).map((x) => x.value);
  for (const p of stores) {
    const i = PHARMACIES.findIndex((x) => x.id === p.id);
    if (i < 0) PHARMACIES.push(p); else Object.assign(PHARMACIES[i], p);
  }
  const logins = (await dbGetMany<StoreLogin>("partners", await dbList("partners", "login:"))).map((x) => x.value);
  setExtraStoreAccounts(logins);
}
export async function addedStores() { return (await dbGetMany<Pharmacy>("partners", await dbList("partners", "store:"))).map((x) => x.value); }

// ------------------------------------------------------------------ offers
export type ShopOffer = { id: string; ph: string; kind: "pct" | "item"; pct?: number; productId?: string; off?: number; from: string; to: string; fundedBy: "pharmacy" | "medmate"; note: string; by: string; at: number; ended?: boolean };

async function seedOffers() {
  if (await dbGet("partners", "offers-seeded")) return;
  const from = ymd(Date.now()), to = ymd(Date.now() + 90 * 864e5);
  for (const [ph, o] of Object.entries(SHOP_OFFERS)) {
    if (o.pct) await dbSet("partners", `offer:${ph}:${stamp()}`, { id: stamp(), ph, kind: "pct", pct: o.pct, from, to, fundedBy: "pharmacy", note: "Sample offer", by: "MedMate", at: Date.now() } satisfies ShopOffer);
    for (const [pid, off] of Object.entries(o.items ?? {})) await dbSet("partners", `offer:${ph}:${stamp()}`, { id: stamp(), ph, kind: "item", productId: pid, off, from, to, fundedBy: "pharmacy", note: "Sample offer", by: "MedMate", at: Date.now() } satisfies ShopOffer);
  }
  await dbSet("partners", "offers-seeded", { at: Date.now() });
}
export async function listOffers(ph?: string) {
  await seedOffers();
  const keys = await dbList("partners", ph ? `offer:${ph}:` : "offer:");
  return (await dbGetMany<ShopOffer>("partners", keys)).map((x) => ({ ...x.value, key: x.key })).sort((a, b) => b.at - a.at);
}
const liveOffer = (o: ShopOffer, today: string) => !o.ended && o.from <= today && o.to >= today;
/** What the customer app applies: each pharmacy's percent off health products and rupees off single items. */
export async function activeOffers() {
  const today = ymd(Date.now());
  const out: Record<string, { pct?: number; items?: Record<string, number> }> = {};
  for (const o of await listOffers()) {
    if (!liveOffer(o, today)) continue;
    const x = (out[o.ph] ??= {});
    if (o.kind === "pct") x.pct = Math.max(x.pct ?? 0, o.pct ?? 0);
    else if (o.productId) (x.items ??= {})[o.productId] = Math.max(x.items?.[o.productId] ?? 0, o.off ?? 0);
  }
  return out;
}
export async function saveOffer(s: Staff, b: Record<string, unknown>) {
  notSupport(s);
  const ph = clip(b.ph, 12); known(ph);
  const kind = b.kind === "item" ? "item" : "pct";
  const from = isDate(b.from) ? (b.from as string) : ymd(Date.now()), to = isDate(b.to) ? (b.to as string) : "";
  if (!to || to < from) throw new HttpError(400, "Choose when the offer ends (on or after it starts)");
  const o: ShopOffer = { id: stamp(), ph, kind, from, to, fundedBy: b.fundedBy === "medmate" ? "medmate" : "pharmacy", note: clip(b.note, 120), by: s.name, at: Date.now() };
  if (kind === "pct") {
    const pct = Math.round(Number(b.pct));
    if (!(pct >= 1 && pct <= 30)) throw new HttpError(400, "Percent off must be 1 to 30");
    o.pct = pct;
  } else {
    const p = product(clip(b.productId, 40));
    if (!p) throw new HttpError(404, "Choose a product");
    if (p.rx) throw new HttpError(400, "Prescription medicines can't carry offers");
    const off = Math.round(Number(b.off));
    if (!(off >= 1 && off < p.price)) throw new HttpError(400, `Rupees off must be 1 to ${p.price - 1}`);
    o.productId = p.id; o.off = off;
  }
  if (o.fundedBy === "medmate") manager(s, "approves offers MedMate pays for");
  await dbSet("partners", `offer:${ph}:${o.id}`, o);
  return o;
}
export async function endOffer(s: Staff, key: string) {
  notSupport(s);
  const o = await dbGet<ShopOffer>("partners", key);
  if (!o || !key.startsWith("offer:")) throw new HttpError(404, "Offer not found");
  await dbSet("partners", key, { ...o, ended: true, to: ymd(Date.now() - 864e5) < o.from ? o.from : ymd(Date.now() - 864e5) });
}

// ------------------------------------------------------------------ promotions
export type Promo = { id: string; ph: string; name: string; dailyBudget: number; cpo: number; from: string; to: string; status: "active" | "paused" | "ended"; by: string; at: number; note?: string };
export async function listPromos() {
  return (await dbGetMany<Promo>("partners", await dbList("partners", "promo:"))).map((x) => x.value).sort((a, b) => b.at - a.at);
}
type Ord = { id: string; at: number; phId?: string; stage?: number; status?: string; total?: number; stageAt?: number[] };
/** Pharmacies promoted right now: active, in dates, and today's budget not yet used. */
export async function promotedNow() {
  const today = ymd(Date.now());
  const live = (await listPromos()).filter((p) => p.status === "active" && p.from <= today && p.to >= today);
  if (!live.length) return [];
  const rows = (await orderRows({ placedSince: dayStart(today) })).map((r) => r.data as unknown as Ord);
  return [...new Set(live.filter((p) => promoSpend(p, rows).spend < p.dailyBudget).map((p) => p.ph))];
}
export async function savePromo(s: Staff, b: Record<string, unknown>, settings: Settings) {
  if (s.role !== "manager" && s.role !== "lead") throw new HttpError(403, "A shift lead or city manager sets up promotions");
  const ph = clip(b.ph, 12); known(ph);
  const from = isDate(b.from) ? (b.from as string) : ymd(Date.now()), to = isDate(b.to) ? (b.to as string) : "";
  if (!to || to < from) throw new HttpError(400, "Choose when the promotion ends");
  const cpo = Math.round(Number(b.cpo)), dailyBudget = Math.round(Number(b.dailyBudget));
  if (!(cpo >= settings.business.promoMinCpo && cpo <= 500)) throw new HttpError(400, `Cost per order must be ₹${settings.business.promoMinCpo} to ₹500`);
  if (!(dailyBudget >= cpo && dailyBudget <= 50000)) throw new HttpError(400, "Daily budget must cover at least one order (up to ₹50,000)");
  const p: Promo = { id: stamp(), ph, name: clip(b.name, 60) || "Top of the list", dailyBudget, cpo, from, to, status: "active", by: s.name, at: Date.now(), note: clip(b.note, 200) || undefined };
  await dbSet("partners", `promo:${p.id}`, p);
  return p;
}
export async function setPromoStatus(s: Staff, id: string, status: unknown) {
  if (s.role !== "manager" && s.role !== "lead") throw new HttpError(403, "A shift lead or city manager changes promotions");
  const p = await dbGet<Promo>("partners", `promo:${clip(id, 20)}`);
  if (!p) throw new HttpError(404, "Promotion not found");
  const st = (["active", "paused", "ended"] as const).find((x) => x === status);
  if (!st) throw new HttpError(400, "Choose active, paused or ended");
  if (p.status === "ended") throw new HttpError(409, "This promotion has ended");
  await dbSet("partners", `promo:${p.id}`, { ...p, status: st, to: st === "ended" ? ymd(Date.now()) : p.to });
  return p;
}

// ------------------------------------------------------------------ subscriptions and bills
export type Sub = { ph: string; plan: Plan["id"]; since: number; trialEnds?: string; status: "trial" | "active" | "cancelled"; history: { at: number; by: string; text: string }[] };
export type Bill = { key: string; month: string; ph: string; kind: "subscription"; plan: string; amount: number; status: "due" | "paid" | "deducted" | "waived"; ref?: string; at: number; by?: string; remindedAt?: number };
export async function subOf(ph: string): Promise<Sub> {
  return (await dbGet<Sub>("partners", `sub:${ph}`)) ?? { ph, plan: "starter", since: 0, status: "active", history: [] };
}
export async function setPlan(s: Staff, ph: string, plan: unknown, settings: Settings, trial = false) {
  manager(s, "changes a pharmacy's plan");
  known(ph);
  const p = settings.business.plans.find((x) => x.id === plan);
  if (!p) throw new HttpError(400, "Choose a plan");
  const cur = await subOf(ph);
  const next: Sub = { ...cur, ph, plan: p.id, since: cur.since || Date.now(), status: trial && settings.business.trialDays ? "trial" : "active", trialEnds: trial && settings.business.trialDays ? ymd(Date.now() + settings.business.trialDays * 864e5) : undefined, history: [...cur.history, { at: Date.now(), by: s.name, text: `${p.name}${trial ? ` (free trial ${settings.business.trialDays} days)` : ""}` }].slice(-50) };
  await dbSet("partners", `sub:${ph}`, next);
  return next;
}
export async function cancelSub(s: Staff, ph: string) {
  manager(s, "cancels a subscription");
  const cur = await subOf(ph);
  await dbSet("partners", `sub:${ph}`, { ...cur, status: "cancelled", history: [...cur.history, { at: Date.now(), by: s.name, text: "Cancelled" }] });
}
const planOf = (settings: Settings, id: string) => settings.business.plans.find((p) => p.id === id) ?? settings.business.plans[0];
/** The commission a pharmacy pays: its own agreed rate, else its plan's. */
export async function commissionFor(ph: string, settings: Settings) {
  const d = await partner(ph);
  return d.commissionPct ?? planOf(settings, (await subOf(ph)).plan).commissionPct;
}

let billedAt = 0;
/**
 * Monthly bills, made automatically: on the first visit each month, every pharmacy on a paid plan (trial over, not
 * cancelled) gets a bill for the month and a message. A bill still due after the 10th is overdue on the tower.
 */
export async function billingSweep(force = false) {
  if (!force && Date.now() - billedAt < 3600e3) return;
  billedAt = Date.now();
  const settings = await getSettings();
  const month = ymd(Date.now()).slice(0, 7), today = ymd(Date.now());
  for (const ph of PHARMACIES) {
    const sub = await subOf(ph.id);
    if (sub.status === "cancelled") continue;
    if (sub.status === "trial") {
      if (sub.trialEnds && sub.trialEnds < today) await dbSet("partners", `sub:${ph.id}`, { ...sub, status: "active", history: [...sub.history, { at: Date.now(), by: "MedMate", text: "Free trial ended" }] });
      else continue;
    }
    const plan = planOf(settings, sub.plan);
    if (!plan.fee) continue;
    const key = `bill:${month}:${ph.id}`;
    if (await dbGet("partners", key)) continue;
    const bill: Bill = { key, month, ph: ph.id, kind: "subscription", plan: plan.name, amount: plan.fee, status: "due", at: Date.now() };
    await dbSet("partners", key, bill);
    const phone = (await ownerPhone(ph.id));
    if (phone) await notify(phone, `MedMate: your ${plan.name} plan for ${month} is ₹${plan.fee}. It will be taken from this month's payout unless you pay it first.`, "partner", undefined, "MedMate").then(() => dbSet("partners", key, { ...bill, remindedAt: Date.now() })).catch(() => {});
  }
}
export async function listBills(month?: string) {
  return (await dbGetMany<Bill>("partners", await dbList("partners", month ? `bill:${month}:` : "bill:"))).map((x) => x.value).sort((a, b) => b.at - a.at);
}
export async function markBill(s: Staff, key: string, b: Record<string, unknown>) {
  manager(s, "records plan payments");
  const bill = await dbGet<Bill>("partners", key);
  if (!bill || !key.startsWith("bill:")) throw new HttpError(404, "Bill not found");
  const status = (["paid", "deducted", "waived"] as const).find((x) => x === b.status);
  if (!status) throw new HttpError(400, "Mark it paid, taken from payout, or waived");
  const ref = clip(b.ref, 30).toUpperCase();
  if (status === "paid" && !/^[A-Z0-9]{8,30}$/.test(ref)) throw new HttpError(400, "Enter the bank reference (UTR)");
  if (status === "waived" && clip(b.ref, 120).length < 5) throw new HttpError(400, "Say why it is waived");
  await dbSet("partners", key, { ...bill, status, ref: status === "waived" ? clip(b.ref, 120) : ref || undefined, by: s.name });
}

/** Scorecards with plan commission, promotion spend and the plan fee taken from the payout. */
export async function businessCards(month: string) {
  const settings = await getSettings();
  const cards = await scorecards(month, settings.ops.commissionPct);
  const from = dayStart(`${month}-01`);
  const rows = (await orderRows({ placedSince: from })).map((r) => r.data as unknown as Ord);
  const promos = await listPromos();
  const bills = await listBills(month);
  const out = [];
  for (const c of cards) {
    const sub = await subOf(c.id);
    const plan = planOf(settings, sub.plan);
    const doc = await partner(c.id);
    const pct = doc.commissionPct ?? plan.commissionPct;
    const commission = Math.round((c.value * pct) / 100);
    const inMonth = rows.filter((o) => ymd(o.at).startsWith(month));
    const spend = promos.filter((p) => p.ph === c.id).map((p) => promoSpend(p, inMonth)).reduce((s, x) => s + x.spend, 0);
    const promoCharge = Math.max(0, spend - plan.promoCredit);
    const bill = bills.find((b) => b.ph === c.id);
    const fee = bill && (bill.status === "due" || bill.status === "deducted") ? bill.amount : 0;
    out.push({ ...c, pct, commission, plan: plan.name, planId: plan.id, subStatus: sub.status, trialEnds: sub.trialEnds, promoSpend: spend, promoCredit: Math.min(spend, plan.promoCredit), promoCharge, planFee: fee, payable: Math.max(0, c.value - commission - promoCharge - fee) });
  }
  return out;
}

// ------------------------------------------------------------------ sales and onboarding
export const STAGES = [["new", "New"], ["contacted", "Called"], ["visit", "Visit or demo"], ["documents", "Collecting documents"], ["verified", "Documents checked"], ["agreement", "Agreement signed"], ["training", "Training"], ["live", "Live"], ["lost", "Not joining"]] as const;
export type Stage = (typeof STAGES)[number][0];
export type LeadDocs = { licenceNo: string; licenceExpires: string; gst: string; pharmacist: string; pharmacistReg: string; pharmacistRegExpires: string; bankLast4: string; bankVerified: boolean; agreementDate: string };
export type Lead = {
  id: string; shop: string; phone: string; area: string; source: "website" | "sales" | "referral"; at: number; stage: Stage; owner?: string; nextAt?: string;
  ownerName?: string; address?: string; lat?: number; lng?: number; plan?: Plan["id"]; disc?: number; fee?: number; freeAbove?: number | null; hours?: string;
  docs: LeadDocs; notes: { at: number; by: string; text: string }[]; history: { at: number; by: string; text: string }[]; lostReason?: string; liveId?: string;
};
const blankDocs = (): LeadDocs => ({ licenceNo: "", licenceExpires: "", gst: "", pharmacist: "", pharmacistReg: "", pharmacistRegExpires: "", bankLast4: "", bankVerified: false, agreementDate: "" });
const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

let importedAt = 0;
/** Website sign-ups (the "Partner with us" page) join the pipeline as new leads, and get a message saying we'll call. */
async function importWebsiteLeads() {
  if (Date.now() - importedAt < 30_000) return;
  importedAt = Date.now();
  const all = (await dbGet<{ id: string; shop: string; phone: string; area: string; at: number }[]>("leads", "all")) ?? [];
  for (const w of all.slice(0, 300)) {
    if (await dbGet("leads", `p:${w.id}`)) continue;
    const l: Lead = { id: w.id, shop: w.shop, phone: w.phone, area: w.area, source: "website", at: w.at, stage: "new", docs: blankDocs(), notes: [], history: [{ at: w.at, by: "Website", text: "Asked to join" }] };
    await dbSet("leads", `p:${w.id}`, l);
    if (Date.now() - w.at < 7 * 864e5) await notify(w.phone, `MedMate: thanks for asking to partner with us, ${w.shop}. Our team will call you within one working day.`, "partner", undefined, "MedMate").catch(() => {});
  }
}
export async function listLeads() {
  await importWebsiteLeads();
  return (await dbGetMany<Lead>("leads", await dbList("leads", "p:"))).map((x) => x.value).sort((a, b) => b.at - a.at);
}
export async function addLead(s: Staff, b: Record<string, unknown>) {
  notSupport(s);
  const shop = clip(b.shop, 120), phone = clip(b.phone, 14).replace(/\D/g, "").slice(-10);
  if (shop.length < 3) throw new HttpError(400, "Enter the pharmacy name");
  if (!/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, "Enter a valid 10-digit mobile number");
  if ((await listLeads()).some((l) => l.phone === phone && l.stage !== "lost")) throw new HttpError(409, "A lead with this number is already in the pipeline");
  const l: Lead = { id: "S" + stamp(), shop, phone, area: clip(b.area, 120), source: b.source === "referral" ? "referral" : "sales", at: Date.now(), stage: "new", owner: s.name, docs: blankDocs(), notes: [], history: [{ at: Date.now(), by: s.name, text: "Added" }] };
  await dbSet("leads", `p:${l.id}`, l);
  return l;
}
const ORDER = STAGES.map(([k]) => k);
export async function updateLead(s: Staff, id: string, b: Record<string, unknown>, settings: Settings) {
  notSupport(s);
  const key = `p:${clip(id, 30)}`;
  const l = await dbGet<Lead>("leads", key);
  if (!l) throw new HttpError(404, "Lead not found");
  if (l.stage === "live") throw new HttpError(409, "Already live: change the pharmacy's records instead");
  const next: Lead = { ...l, docs: { ...l.docs }, notes: [...l.notes], history: [...l.history] };
  const log = (text: string) => next.history.push({ at: Date.now(), by: s.name, text });
  if (b.claim === true) { next.owner = s.name; log("Took the lead"); }
  if (isDate(b.nextAt) || b.nextAt === "") next.nextAt = (b.nextAt as string) || undefined;
  if (typeof b.note === "string" && b.note.trim().length >= 2) next.notes.push({ at: Date.now(), by: s.name, text: clip(b.note, 500) });
  for (const k of ["shop", "area"] as const) if (typeof b[k] === "string" && clip(b[k], 120)) next[k] = clip(b[k], 120);
  for (const k of ["ownerName", "address", "hours"] as const) if (typeof b[k] === "string") next[k] = clip(b[k], k === "address" ? 200 : 120) || undefined;
  if (typeof b.lat === "number" && typeof b.lng === "number" && Math.abs(b.lat - 12.97) < 1 && Math.abs(b.lng - 77.59) < 1) { next.lat = b.lat; next.lng = b.lng; }
  if (typeof b.plan === "string" && settings.business.plans.some((p) => p.id === b.plan)) next.plan = b.plan as Plan["id"];
  if (b.disc !== undefined) { const d = Number(b.disc); if (!(d >= 0 && d <= 30)) throw new HttpError(400, "Store discount must be 0 to 30%"); next.disc = d; }
  if (b.fee !== undefined) { const f = Math.round(Number(b.fee)); if (!(f >= 0 && f <= 100)) throw new HttpError(400, "Delivery fee must be ₹0 to ₹100"); next.fee = f; }
  if (b.docs && typeof b.docs === "object") {
    const d = b.docs as Record<string, unknown>;
    for (const k of ["licenceNo", "pharmacist", "pharmacistReg"] as const) if (typeof d[k] === "string") next.docs[k] = clip(d[k], 60);
    for (const k of ["licenceExpires", "pharmacistRegExpires", "agreementDate"] as const) if (isDate(d[k]) || d[k] === "") next.docs[k] = d[k] as string;
    if (typeof d.gst === "string") { const g = clip(d.gst, 15).toUpperCase(); if (g && !GST.test(g)) throw new HttpError(400, "That isn't a valid GSTIN (15 characters)"); next.docs.gst = g; }
    if (typeof d.bankLast4 === "string") { const x = clip(d.bankLast4, 4); if (x && !/^\d{4}$/.test(x)) throw new HttpError(400, "Only the last 4 digits of the account"); next.docs.bankLast4 = x; }
    if (typeof d.bankVerified === "boolean") next.docs.bankVerified = d.bankVerified;
  }
  if (typeof b.stage === "string" && b.stage !== l.stage) {
    const st = ORDER.find((x) => x === b.stage);
    if (!st || st === "live") throw new HttpError(400, "Use Go live to make a pharmacy live");
    if (st === "lost") { const why = clip(b.lostReason, 200); if (why.length < 5) throw new HttpError(400, "Say why they aren't joining"); next.lostReason = why; }
    const at = ORDER.indexOf(st);
    if (at >= ORDER.indexOf("verified") && st !== "lost") { const p = docProblems(next.docs); if (p.length) throw new HttpError(400, `Before "Documents checked": ${p.join(", ")}`); }
    if (at >= ORDER.indexOf("agreement") && st !== "lost" && !next.docs.agreementDate) throw new HttpError(400, "Enter the date the agreement was signed");
    next.stage = st;
    log(`Moved to ${STAGES.find(([k]) => k === st)![1]}`);
  }
  next.history = next.history.slice(-80); next.notes = next.notes.slice(-80);
  await dbSet("leads", key, next);
  return next;
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
async function ownerPhone(ph: string) {
  const l = (await dbGetMany<Lead>("leads", await dbList("leads", "p:"))).find((x) => x.value.liveId === ph);
  return l?.value.phone ?? null;
}
/**
 * Makes a lead a live pharmacy: in the customer app, on the pharmacy dashboard (with an owner login), with its partner
 * record and a free-trial subscription. Returns the owner's PIN once, to hand over in person; it is stored only as a hash.
 */
export async function goLive(s: Staff, id: string) {
  manager(s, "makes a pharmacy live");
  const key = `p:${clip(id, 30)}`;
  const l = await dbGet<Lead>("leads", key);
  if (!l) throw new HttpError(404, "Lead not found");
  if (l.stage === "live") throw new HttpError(409, "Already live");
  if (l.stage !== "training" && l.stage !== "agreement") throw new HttpError(400, "Sign the agreement (and train the staff) before going live");
  const probs = docProblems(l.docs);
  if (probs.length) throw new HttpError(400, `Still needed: ${probs.join(", ")}`);
  if (typeof l.lat !== "number" || typeof l.lng !== "number") throw new HttpError(400, "Set the shop's map position (latitude and longitude)");
  if (!l.address) throw new HttpError(400, "Enter the shop's address");
  const settings = await getSettings();
  await syncStores(true);
  let phId = l.shop.toLowerCase().replace(/[^a-z]/g, "").slice(0, 2) || "ph";
  for (let i = 2; PHARMACIES.some((p) => p.id === phId); i++) phId = `${phId.slice(0, 2)}${i}`;
  const words = l.shop.split(/\s+/).filter(Boolean);
  const kmAway = Math.round(Math.hypot((l.lat - DEFAULT_COORDS.lat) * 111, (l.lng - DEFAULT_COORDS.lng) * 108.5) * 10) / 10;
  const fee = l.fee ?? 25;
  const p: Pharmacy = {
    id: phId, name: l.shop, initials: (words[0]?.[0] ?? "M") + (words[1]?.[0] ?? words[0]?.[1] ?? "M"), area: l.area || "Bengaluru", km: kmAway, eta: 20, rating: 0, tag: "New on MedMate", offer: fee ? `Free delivery above ₹299` : "No delivery fee",
    open: true, missing: [], lat: l.lat, lng: l.lng, disc: (l.disc ?? 10) / 100, fee, freeAbove: fee ? 299 : null, gap: 15, ratings: "New", hours: l.hours || "Open till 10 pm", tags: ["Medicines"], perks: ["Rx accepted"],
    cover: PHARMACIES[0]?.cover ?? [], licence: l.docs.licenceNo, pharmacist: { name: l.docs.pharmacist, reg: l.docs.pharmacistReg },
  };
  await dbSet("partners", `store:${phId}`, p);
  await dbSet("partners", `ph:${phId}`, { licenceNo: l.docs.licenceNo, licenceExpires: l.docs.licenceExpires, gst: l.docs.gst, pharmacist: l.docs.pharmacist, pharmacistReg: l.docs.pharmacistReg, pharmacistRegExpires: l.docs.pharmacistRegExpires, agreementDate: l.docs.agreementDate, commissionPct: null, bankVerified: l.docs.bankVerified, bankLast4: l.docs.bankLast4, notes: `Onboarded from lead ${l.id}`, updatedAt: Date.now(), updatedBy: s.name });
  const pin = String(randomInt(100000, 1000000));
  const loginId = `${phId}-owner`;
  await dbSet("partners", `login:${loginId}`, { id: loginId, name: l.ownerName || `${l.shop} owner`, role: "owner", ph: phId, pinSha256: sha(pin) } satisfies StoreLogin);
  await syncStores(true);
  await setPlan(s, phId, l.plan ?? "starter", settings, true);
  // On the pharmacy dashboard, and in the first zone of the first city until a manager places it.
  const zone = settings.cities[0]?.zones[0];
  await saveSettings(s, { ...settings, dashboardStores: [...new Set([...settings.dashboardStores, phId])], cities: settings.cities.map((c, ci) => ({ ...c, zones: c.zones.map((z) => (ci === 0 && z === zone ? { ...z, pharmacies: [...z.pharmacies, phId] } : z)) })) });
  await dbSet("leads", key, { ...l, stage: "live", liveId: phId, history: [...l.history, { at: Date.now(), by: s.name, text: `Live as ${phId}` }] });
  await notify(l.phone, `MedMate: welcome, ${l.shop}! You're live. Sign in to the pharmacy dashboard as ${loginId}; your MedMate contact will give you your PIN.`, "partner", undefined, s.name).catch(() => {});
  return { phId, loginId, pin };
}
/** A new PIN for a pharmacy owner who lost theirs (shown once). */
export async function resetOwnerPin(s: Staff, phId: string) {
  manager(s, "resets a pharmacy PIN");
  const loginId = `${clip(phId, 12)}-owner`;
  const cur = await dbGet<StoreLogin>("partners", `login:${loginId}`);
  if (!cur) throw new HttpError(404, "This pharmacy has no owner login made in the tower");
  const pin = String(randomInt(100000, 1000000));
  await dbSet("partners", `login:${loginId}`, { ...cur, pinSha256: sha(pin) });
  await syncStores(true);
  return { loginId, pin };
}

/** Pipeline numbers: leads per stage, follow-ups due, conversion and each salesperson's leads. */
export function salesSummary(leads: Lead[]) {
  const today = ymd(Date.now());
  const by = new Map<string, { owner: string; open: number; live: number; lost: number }>();
  for (const l of leads) {
    const o = l.owner ?? "Not taken";
    const x = by.get(o) ?? { owner: o, open: 0, live: 0, lost: 0 };
    if (l.stage === "live") x.live++; else if (l.stage === "lost") x.lost++; else x.open++;
    by.set(o, x);
  }
  const closed = leads.filter((l) => l.stage === "live" || l.stage === "lost").length;
  return {
    stages: STAGES.map(([k, name]) => ({ k, name, n: leads.filter((l) => l.stage === k).length })),
    due: leads.filter((l) => l.stage !== "live" && l.stage !== "lost" && l.nextAt && l.nextAt <= today).length,
    untouched: leads.filter((l) => l.stage === "new" && Date.now() - l.at > 864e5).length,
    conversion: closed ? Math.round((leads.filter((l) => l.stage === "live").length / closed) * 100) : null,
    people: [...by.values()].sort((a, b) => b.live - a.live || b.open - a.open),
  };
}

/** For the customer app (/api/stores): live offers and promoted pharmacies. */
export async function publicBusiness() {
  return { offers: await activeOffers(), promoted: await promotedNow(), maxBoost: (await getSettings()).business.promoMaxBoost };
}
