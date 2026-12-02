import { dbGet, dbGetMany, dbKeys, dbList, dbSet, dbAdd } from "./db";
import { HttpError } from "./http";
import { orderRows } from "./user";
import { PHARMACIES, pharmacy } from "@/lib/data";
import type { Staff } from "./tower/staff";

/**
 * Partner records for the control tower (Tier 2, items 13 and 14).
 *
 * Pharmacies: drug licence number and expiry (Form 20/21), GST, the registered pharmacist and their registration,
 * agreement date, commission and whether the payout bank account is verified (only the last 4 digits are kept). A
 * pharmacy whose drug licence has expired is closed for orders until the record is updated. Monthly scorecard (offers,
 * acceptance, answer time, misses, shorts, cancellations, rating) and payout statement (items delivered less
 * commission), which a city manager marks paid with the bank reference.
 *
 * Riders: driving licence and expiry, vehicle number, registration and insurance expiry, police verification date,
 * emergency contact, status. A suspended rider can't sign in to trips; the reason is recorded and shown to them, as
 * the Karnataka gig workers law asks. Earnings per period (trips, return trips, pay, welfare fee) and hours on duty.
 */
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const date = (v: unknown) => { const s = clip(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const daysTo = (d: string) => (d ? Math.floor((Date.parse(`${d}T23:59:59+05:30`) - Date.now()) / 864e5) : null);

// ------------------------------------------------------------------ pharmacies
export type PartnerDoc = {
  licenceNo: string; licenceExpires: string; gst: string; pharmacist: string; pharmacistReg: string; pharmacistRegExpires: string;
  agreementDate: string; commissionPct: number | null; bankVerified: boolean; bankLast4: string; notes: string; updatedAt?: number; updatedBy?: string;
  /** Who the tower calls at the pharmacy, and on which number. */
  contactName?: string; contactPhone?: string;
};
const blankPartner = (ph: string): PartnerDoc => {
  const p = PHARMACIES.find((x) => x.id === ph) as (typeof PHARMACIES)[number] & { licence?: string; pharmacist?: { name: string; reg: string } };
  return { licenceNo: p?.licence ?? "", licenceExpires: "", gst: "", pharmacist: p?.pharmacist?.name ?? "", pharmacistReg: p?.pharmacist?.reg ?? "", pharmacistRegExpires: "", agreementDate: "", commissionPct: null, bankVerified: false, bankLast4: "", notes: "", contactName: "", contactPhone: "" };
};
export async function partner(ph: string): Promise<PartnerDoc> { return { ...blankPartner(ph), ...((await dbGet<Partial<PartnerDoc>>("partners", `ph:${ph}`)) ?? {}) }; }

/** Warnings for a pharmacy's papers: expired (red) or within 30 days (amber), or missing. */
export function partnerAlerts(d: PartnerDoc) {
  const out: { level: "red" | "amber"; text: string }[] = [];
  const check = (what: string, exp: string) => { const n = daysTo(exp); if (n === null) out.push({ level: "amber", text: `${what}: expiry date not recorded` }); else if (n < 0) out.push({ level: "red", text: `${what} expired ${exp}` }); else if (n <= 30) out.push({ level: "amber", text: `${what} expires in ${n} days` }); };
  check("Drug licence", d.licenceExpires);
  check("Pharmacist registration", d.pharmacistRegExpires);
  if (!d.gst) out.push({ level: "amber", text: "GST number not recorded" });
  if (!d.bankVerified) out.push({ level: "amber", text: "Payout bank account not verified" });
  return out;
}
/** Pharmacies whose drug licence has expired: closed for orders (used by the public store list). */
export async function licenceExpired(): Promise<string[]> {
  const out = [];
  for (const p of PHARMACIES) { const d = await partner(p.id); const n = daysTo(d.licenceExpires); if (n !== null && n < 0) out.push(p.id); }
  return out;
}

export async function savePartner(s: Staff, ph: string, b: Record<string, unknown>) {
  if (s.role !== "manager") throw new HttpError(403, "Only a city manager changes partner records");
  if (!PHARMACIES.some((p) => p.id === ph)) throw new HttpError(404, "Unknown pharmacy");
  const gst = clip(b.gst, 15).toUpperCase();
  if (gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gst)) throw new HttpError(400, "That isn't a valid GSTIN (15 characters)");
  const pct = b.commissionPct === "" || b.commissionPct === null || b.commissionPct === undefined ? null : Number(b.commissionPct);
  if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 40)) throw new HttpError(400, "Commission must be 0 to 40 per cent");
  const phone = clip(b.contactPhone, 16).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  if (phone && !/^[6-9]\d{9}$|^0\d{9,10}$/.test(phone)) throw new HttpError(400, "Contact phone: a 10-digit mobile or a landline with its STD code");
  const last4 = clip(b.bankLast4, 4);
  if (last4 && !/^\d{4}$/.test(last4)) throw new HttpError(400, "Only the last 4 digits of the account");
  const d: PartnerDoc = {
    licenceNo: clip(b.licenceNo, 60), licenceExpires: date(b.licenceExpires), gst, pharmacist: clip(b.pharmacist, 60), pharmacistReg: clip(b.pharmacistReg, 30),
    pharmacistRegExpires: date(b.pharmacistRegExpires), agreementDate: date(b.agreementDate), commissionPct: pct, bankVerified: b.bankVerified === true, bankLast4: last4,
    notes: clip(b.notes, 500), updatedAt: Date.now(), updatedBy: s.name, contactName: clip(b.contactName, 60), contactPhone: phone,
  };
  await dbSet("partners", `ph:${ph}`, d);
  return d;
}

type Ord = { id: string; at: number; stage?: number; stageAt?: number[]; status?: string; phId?: string; via?: string; lines?: { id: string; qty: number; price?: number; ph?: string }[];
  offers?: Record<string, { sentAt: number; answer?: string; at?: number }>; issue?: { kind: string; ph: string }; rating?: { stars: number }; cancelledBy?: string; rider?: { phone: string; name: string };
  returning?: { back?: number }; pay?: string; total?: number };
const monthRange = (m: string) => { const [y, mo] = m.split("-").map(Number); const from = Date.parse(`${m}-01T00:00:00+05:30`); const to = Date.parse(`${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}-01T00:00:00+05:30`); return { from, to }; };

/** Scorecard and payout for every pharmacy for one month ("YYYY-MM"). */
export async function scorecards(month: string, defaultPct: number) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, "Month is YYYY-MM");
  const { from, to } = monthRange(month);
  const rows = (await orderRows({ placedSince: from })).map((r) => r.data as unknown as Ord).filter((o) => o.at < to);
  const paid = new Map((await dbGetMany<{ ref: string; at: number; by: string; amount: number }>("partners", (await dbList("partners", `payout:${month}:`)))).map((x) => [x.key.split(":")[2], x.value]));
  const out = [];
  for (const p of PHARMACIES) {
    const mine = rows.filter((o) => o.phId === p.id || (o.via ?? "").split(",").includes(p.id) || o.offers?.[p.id]);
    const offers = mine.map((o) => o.offers?.[p.id]).filter((x): x is NonNullable<typeof x> => !!x);
    const accepted = offers.filter((x) => x.answer === "accepted");
    const answerSecs = accepted.filter((x) => x.at).map((x) => (x.at! - x.sentAt) / 1000).sort((a, b) => a - b);
    const delivered = mine.filter((o) => o.status !== "cancelled" && (o.stage ?? 0) === 3);
    const value = delivered.reduce((s, o) => s + (o.lines ?? []).filter((l) => (l.ph ?? o.phId) === p.id).reduce((t, l) => t + (l.price ?? 0) * l.qty, 0), 0);
    const ratings = delivered.filter((o) => o.phId === p.id && o.rating).map((o) => o.rating!.stars);
    const d = await partner(p.id);
    const pct = d.commissionPct ?? defaultPct;
    const commission = Math.round((value * pct) / 100);
    out.push({
      id: p.id, name: p.name, offers: offers.length, acceptedPct: offers.length ? Math.round((accepted.length / offers.length) * 100) : null,
      answerSec: answerSecs.length ? Math.round(answerSecs[Math.floor(answerSecs.length / 2)]) : null,
      missed: offers.filter((x) => x.answer === "timeout").length, declined: offers.filter((x) => x.answer === "declined").length,
      shorts: mine.filter((o) => o.issue?.kind === "item" && o.issue.ph === p.id).length,
      cancelled: mine.filter((o) => o.status === "cancelled").length, delivered: delivered.length,
      rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
      value, pct, commission, payable: value - commission, paid: paid.get(p.id) ?? null, alerts: partnerAlerts(d),
    });
  }
  return out;
}

/**
 * Each pharmacy's activity between two times (the Pharmacies tab): orders offered and how it answered, how fast it
 * confirmed, what was delivered, cancelled or short, sales, ratings from MedMate orders, returns and the last order.
 */
export async function pharmacyActivity(from: number, to: number) {
  const rows = (await orderRows({ placedSince: from })).map((r) => r.data as unknown as Ord).filter((o) => o.at < to);
  return PHARMACIES.map((p) => {
    const mine = rows.filter((o) => o.phId === p.id || (o.via ?? "").split(",").includes(p.id) || o.offers?.[p.id]);
    const offers = mine.map((o) => o.offers?.[p.id]).filter((x): x is NonNullable<typeof x> => !!x);
    const accepted = offers.filter((x) => x.answer === "accepted");
    const mins = accepted.filter((x) => x.at).map((x) => (x.at! - x.sentAt) / 60000);
    const delivered = mine.filter((o) => o.status !== "cancelled" && (o.stage ?? 0) === 3);
    const ratings = delivered.filter((o) => o.phId === p.id && o.rating).map((o) => o.rating!.stars);
    return {
      id: p.id, orders: mine.length, offers: offers.length, accepted: accepted.length,
      acceptedPct: offers.length ? Math.round((accepted.length / offers.length) * 100) : null,
      declined: offers.filter((x) => x.answer === "declined").length, missed: offers.filter((x) => x.answer === "timeout").length,
      confirmMin: mins.length ? Math.round((mins.reduce((a, b) => a + b, 0) / mins.length) * 10) / 10 : null,
      delivered: delivered.length, cancelled: mine.filter((o) => o.status === "cancelled").length,
      shorts: mine.filter((o) => o.issue?.kind === "item" && o.issue.ph === p.id).length,
      sales: delivered.reduce((s, o) => s + (o.lines ?? []).filter((l) => (l.ph ?? o.phId) === p.id).reduce((t, l) => t + (l.price ?? 0) * l.qty, 0), 0),
      rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null, ratings: ratings.length,
      returns: mine.filter((o) => o.phId === p.id && (o as { ret?: unknown }).ret).length,
      lastOrderAt: mine.length ? Math.max(...mine.map((o) => o.at)) : null,
    };
  });
}

export async function markPayout(s: Staff, month: string, ph: string, b: { ref?: unknown; amount?: unknown }) {
  if (s.role !== "manager") throw new HttpError(403, "Only a city manager records pharmacy payouts");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !PHARMACIES.some((p) => p.id === ph)) throw new HttpError(400, "Choose a month and pharmacy");
  const ref = clip(b.ref, 30).toUpperCase();
  if (!/^[A-Z0-9]{8,30}$/.test(ref)) throw new HttpError(400, "Enter the bank reference (UTR)");
  const amount = Math.round(Number(b.amount));
  if (!(await dbAdd("partners", `payout:${month}:${ph}`, { ref, at: Date.now(), by: s.name, amount }))) throw new HttpError(409, "Already marked paid");
}

// ------------------------------------------------------------------ riders
export type RiderRecord = {
  phone: string; name: string; dlNo: string; dlExpires: string; vehicleNo: string; rcExpires: string; insuranceExpires: string;
  policeVerified: string; emergencyName: string; emergencyPhone: string; joined: string; status: "active" | "suspended";
  suspendReason?: string; suspendedAt?: number; suspendedBy?: string; updatedAt?: number; updatedBy?: string;
};
type RiderDoc = { name: string; phone: string; onDuty: boolean; since?: number; seen?: number; suspended?: boolean; suspendReason?: string };

export function riderAlerts(r: RiderRecord) {
  const out: { level: "red" | "amber"; text: string }[] = [];
  for (const [what, exp] of [["Driving licence", r.dlExpires], ["Vehicle registration", r.rcExpires], ["Vehicle insurance", r.insuranceExpires]] as const) {
    const n = daysTo(exp);
    if (n === null) out.push({ level: "amber", text: `${what}: expiry not recorded` });
    else if (n < 0) out.push({ level: "red", text: `${what} expired ${exp}` });
    else if (n <= 30) out.push({ level: "amber", text: `${what} expires in ${n} days` });
  }
  if (!r.policeVerified) out.push({ level: "amber", text: "Police verification not recorded" });
  return out;
}

/** Everyone who has ridden for MedMate (from duty records) plus anyone with a record, with papers and alerts. */
export async function riderRecords() {
  const docs = (await dbGetMany<RiderDoc>("riders", await dbKeys("riders"))).map((x) => x.value);
  const recs = new Map((await dbGetMany<RiderRecord>("partners", await dbList("partners", "rider:"))).map((x) => [x.value.phone, x.value]));
  // Riders on orders in the last 60 days count too, even without a duty record.
  const onOrders = new Map<string, string>();
  for (const row of await orderRows({ placedSince: Date.now() - 60 * 864e5 })) { const rd = (row.data as unknown as Ord).rider; if (rd?.phone) onOrders.set(rd.phone, rd.name); }
  const phones = new Set([...docs.map((d) => d.phone), ...recs.keys(), ...onOrders.keys()]);
  return [...phones].map((phone) => {
    const d = docs.find((x) => x.phone === phone);
    const r: RiderRecord = recs.get(phone) ?? { phone, name: d?.name ?? onOrders.get(phone) ?? "", dlNo: "", dlExpires: "", vehicleNo: "", rcExpires: "", insuranceExpires: "", policeVerified: "", emergencyName: "", emergencyPhone: "", joined: "", status: "active" };
    return { ...r, phoneMasked: "••••••" + phone.slice(-4), onDuty: !!d?.onDuty, seen: d?.seen ?? null, alerts: riderAlerts(r) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveRider(s: Staff, b: Record<string, unknown>) {
  if (s.role !== "manager" && s.role !== "lead") throw new HttpError(403, "A shift lead or city manager keeps rider records");
  const phone = typeof b.phone === "string" ? b.phone.replace(/\D/g, "").slice(-10) : "";
  if (phone.length !== 10) throw new HttpError(400, "Rider's 10-digit mobile number");
  const cur = await dbGet<RiderRecord>("partners", `rider:${phone}`);
  const dl = clip(b.dlNo, 20).toUpperCase().replace(/\s/g, "");
  if (dl && !/^[A-Z]{2}\d{2}[0-9A-Z]{7,13}$/.test(dl)) throw new HttpError(400, "Driving licence number looks wrong (like KA0120190001234)");
  const veh = clip(b.vehicleNo, 12).toUpperCase().replace(/\s/g, "");
  if (veh && !/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(veh)) throw new HttpError(400, "Vehicle number looks wrong (like KA01AB1234)");
  const rec: RiderRecord = {
    phone, name: clip(b.name, 60) || cur?.name || "", dlNo: dl, dlExpires: date(b.dlExpires), vehicleNo: veh, rcExpires: date(b.rcExpires), insuranceExpires: date(b.insuranceExpires),
    policeVerified: date(b.policeVerified), emergencyName: clip(b.emergencyName, 60), emergencyPhone: clip(b.emergencyPhone, 10).replace(/\D/g, ""), joined: date(b.joined) || cur?.joined || ymd(Date.now()),
    status: cur?.status ?? "active", suspendReason: cur?.suspendReason, suspendedAt: cur?.suspendedAt, suspendedBy: cur?.suspendedBy, updatedAt: Date.now(), updatedBy: s.name,
  };
  if (!rec.name) throw new HttpError(400, "Rider's name");
  await dbSet("partners", `rider:${phone}`, rec);
  return rec;
}

/** Suspends or reinstates a rider. City managers only; a reason is required and is what the rider sees. */
export async function setRiderStatus(s: Staff, phone: string, suspend: boolean, reason: unknown) {
  if (s.role !== "manager") throw new HttpError(403, "Only a city manager suspends or reinstates a rider");
  const p = phone.replace(/\D/g, "").slice(-10);
  const why = clip(reason, 300);
  if (why.length < 10) throw new HttpError(400, "Write the reason the rider will be told (at least a sentence)");
  const cur = (await dbGet<RiderRecord>("partners", `rider:${p}`)) ?? (await riderRecords()).find((r) => r.phone === p);
  if (!cur) throw new HttpError(404, "Rider not found");
  await dbSet("partners", `rider:${p}`, { ...cur, status: suspend ? "suspended" : "active", suspendReason: suspend ? why : undefined, suspendedAt: suspend ? Date.now() : undefined, suspendedBy: suspend ? s.name : undefined, updatedAt: Date.now(), updatedBy: s.name });
  const doc = await dbGet<RiderDoc>("riders", p);
  if (doc) await dbSet("riders", p, { ...doc, suspended: suspend || undefined, suspendReason: suspend ? why : undefined, onDuty: suspend ? false : doc.onDuty });
}

/** Is this rider suspended? (Checked when they act in the rider app.) */
export async function suspension(phone: string): Promise<string | null> {
  const r = await dbGet<RiderRecord>("partners", `rider:${phone}`);
  return r?.status === "suspended" ? r.suspendReason ?? "Suspended" : null;
}

/** Records a duty change, for hours on duty. */
export async function logDuty(phone: string, on: boolean) {
  await dbSet("dispatch", `duty:${phone}:${Date.now().toString(36).padStart(9, "0")}`, { on, at: Date.now() });
}

/** Trips, pay, welfare fee and hours on duty per rider for a period. */
export async function earnings(from: number, to: number, perTrip: number, feePct: number) {
  const rows = (await orderRows({ placedSince: from - 2 * 864e5 })).map((r) => r.data as unknown as Ord);
  const recs = await riderRecords();
  const out = [];
  for (const r of recs) {
    const trips = rows.filter((o) => o.rider?.phone === r.phone && o.status !== "cancelled" && (o.stage ?? 0) === 3 && (o.stageAt?.[3] ?? 0) >= from && (o.stageAt?.[3] ?? 0) < to).length;
    const returns = rows.filter((o) => o.rider?.phone === r.phone && (o.returning?.back ?? 0) >= from && (o.returning?.back ?? 0) < to).length;
    const keys = await dbList("dispatch", `duty:${r.phone}:`);
    const events = (await dbGetMany<{ on: boolean; at: number }>("dispatch", keys)).map((x) => x.value).sort((a, b) => a.at - b.at);
    let ms = 0, start: number | null = null;
    for (const e of events) {
      if (e.on && start === null) start = e.at;
      else if (!e.on && start !== null) { ms += Math.max(0, Math.min(e.at, to) - Math.max(start, from)); start = null; }
    }
    if (start !== null) ms += Math.max(0, Math.min(Date.now(), to) - Math.max(start, from));
    const pay = (trips + returns) * perTrip;
    if (!trips && !returns && !ms) continue;
    out.push({ name: r.name, phone: r.phoneMasked, trips, returns, hours: Math.round((ms / 3600e3) * 10) / 10, pay, welfareFee: Math.round(pay * feePct) / 100, perHour: ms ? Math.round(pay / (ms / 3600e3)) : null });
  }
  return out.sort((a, b) => b.pay - a.pay);
}

export const pharmacyName = (id: string) => pharmacy(id).name;
