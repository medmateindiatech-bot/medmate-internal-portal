import { PHARMACIES, product } from "@/lib/data";
import { dbDel, dbGet, dbList, dbSet, type Bucket } from "../db";
import type { Bill, Lead, LeadDocs, Promo, ShopOffer, Sub } from "../business";
import type { PartnerDoc } from "../partners";
import { listPlaces, type Place } from "../places";
import type { OutEntry, StockDoc } from "../stock";
import { orderRows } from "../user";
import { getSettings, type Plan } from "./settings";

/**
 * Demo data for the tower's Business tab, Pharmacies and the partner map: offers, promotions, plans and bills, the
 * sales pipeline, hospitals/nursing homes/clinics, stock-outs, partner papers and one pharmacy paused for today.
 * Times are relative to `now`. Data only: nothing here sends a message or moves money.
 *
 * Re-runnable. Records with their own key carry "DEMO-" in the id (offers, promotions, leads, places) and are deleted
 * and written again. Records keyed by a real pharmacy (sub:<ph>, bill:<month>:<ph>, ph:<ph>, stock/<ph> entries) are
 * marked `demo: true`; they are written only where there is no record yet or the record is an earlier demo one, so
 * real records are never overwritten. tower/closed:<ph> and tower/pause:<ph> (one pharmacy paused today) are plain
 * overwrites: call this after anything that clears those prefixes.
 */
const DAY = 864e5;
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const isDemo = (v: unknown) => !!v && typeof v === "object" && (v as { demo?: unknown }).demo === true;
const monthsBack = (now: number, n: number) => {
  const [y, m] = ymd(now).slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
};
/** IST midnight + hours of a month's day, e.g. at(month, 1, 10) = 10 am on the 1st. */
const at = (month: string, day: number, hour = 10) => Date.parse(`${month}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00+05:30`);

const MEERA = "Meera K", VIKRAM = "Vikram S", ASHA = "Asha R";

/** Writes a record keyed by a real pharmacy only if there is none yet or it is an earlier demo record. */
async function putDemo(bucket: Bucket, key: string, value: object): Promise<boolean> {
  const cur = await dbGet<unknown>(bucket, key);
  if (cur && !isDemo(cur)) return false;
  await dbSet(bucket, key, { ...value, demo: true });
  return true;
}
const known = (ph: string) => PHARMACIES.some((p) => p.id === ph);

export async function seedDemoBusiness(now: number): Promise<Record<string, number>> {
  const s = await getSettings();
  const today = ymd(now);
  const d = (n: number) => ymd(now + n * DAY); // a date n days from today (negative: ago)
  const ago = (days: number, hours = 0) => now - days * DAY - hours * 3600e3;
  const m0 = monthsBack(now, 0), m1 = monthsBack(now, 1), m2 = monthsBack(now, 2);
  const counts: Record<string, number> = {};

  // ---------------------------------------------------------------- clear earlier demo records
  for (const k of await dbList("partners", "offer:")) if (k.includes(":DEMO-")) await dbDel("partners", k);
  for (const k of await dbList("partners", "promo:DEMO-")) await dbDel("partners", k);
  for (const k of await dbList("partners", "place:DEMO-")) await dbDel("partners", k);
  for (const k of await dbList("leads", "p:DEMO-")) await dbDel("leads", k);
  for (const k of await dbList("partners", "bill:")) if (isDemo(await dbGet("partners", k))) await dbDel("partners", k);

  // ---------------------------------------------------------------- offers (tower only; the customer app doesn't read them yet)
  const offers: (Omit<ShopOffer, "id" | "by" | "at"> & { n: number; by: string; atDaysAgo: number })[] = [
    { n: 1, ph: "hf", kind: "pct", pct: 10, from: d(-7), to: d(21), fundedBy: "pharmacy", note: "Winter wellness: 10% off health products", by: VIKRAM, atDaysAgo: 8 },
    { n: 2, ph: "hf", kind: "item", productId: "p10", off: 50, from: d(-3), to: d(11), fundedBy: "medmate", note: "Diabetes care week, MedMate pays", by: MEERA, atDaysAgo: 4 },
    { n: 3, ph: "ss", kind: "item", productId: "DR077275", off: 5, from: d(-12), to: d(2), fundedBy: "pharmacy", note: "Clearing old stock", by: ASHA, atDaysAgo: 12 },
    { n: 4, ph: "jm", kind: "item", productId: "p4", off: 15, from: d(-5), to: d(25), fundedBy: "medmate", note: "Koramangala launch push", by: MEERA, atDaysAgo: 6 },
    { n: 5, ph: "lp", kind: "pct", pct: 8, from: d(5), to: d(35), fundedBy: "pharmacy", note: "New year health week", by: ASHA, atDaysAgo: 1 },
    { n: 6, ph: "mk", kind: "item", productId: "p28", off: 200, from: d(2), to: d(32), fundedBy: "pharmacy", note: "Launch offer on BP monitors", by: VIKRAM, atDaysAgo: 1 },
    { n: 7, ph: "na", kind: "pct", pct: 5, from: d(-40), to: d(-9), fundedBy: "pharmacy", note: "Ended early: plan cancelled", by: ASHA, atDaysAgo: 41, ended: true },
    { n: 8, ph: "cc", kind: "item", productId: "DR298216", off: 10, from: d(-30), to: d(-2), fundedBy: "pharmacy", note: "Deepavali offer", by: VIKRAM, atDaysAgo: 31 },
  ];
  counts["shop offers"] = 0;
  for (const { n, by, atDaysAgo, ...o } of offers) {
    if (!known(o.ph)) continue;
    if (o.kind === "item") { const p = product(o.productId ?? ""); if (!p || p.rx || !(o.off! >= 1 && o.off! < p.price)) continue; }
    const id = `DEMO-o${n}`;
    await dbSet("partners", `offer:${o.ph}:${id}`, { ...o, id, by, at: ago(atDaysAgo) } satisfies ShopOffer);
    counts["shop offers"]++;
  }

  // ---------------------------------------------------------------- promotions
  // The pharmacy with the most orders delivered today gets a promotion one order short of its daily budget.
  const delivered = new Map<string, number>();
  for (const r of await orderRows({ placedSince: Date.parse(`${today}T00:00:00+05:30`) })) {
    const o = r.data as { phId?: string; stage?: number; status?: string; at?: number };
    if (o.phId && o.stage === 3 && o.status !== "cancelled" && typeof o.at === "number" && ymd(o.at) === today) delivered.set(o.phId, (delivered.get(o.phId) ?? 0) + 1);
  }
  const busiest = [...delivered.entries()].filter(([ph]) => known(ph)).sort((a, b) => b[1] - a[1])[0] ?? ["hf", 0];
  const cpo = (x: number) => Math.min(500, Math.max(s.business.promoMinCpo, x));
  const nearCpo = cpo(30);
  const nearBudget = busiest[1] ? busiest[1] * nearCpo + Math.ceil(nearCpo / 2) : nearCpo;
  const promos: Omit<Promo, "by">[] = [
    { id: "DEMO-p1", ph: busiest[0], name: "Top of the list", cpo: nearCpo, dailyBudget: nearBudget, from: d(-10), to: d(20), status: "active", at: ago(10), note: "Small daily budget: close to used up today" },
    { id: "DEMO-p2", ph: "ss", name: "Weekend push", cpo: cpo(25), dailyBudget: 500, from: d(-5), to: d(25), status: "active", at: ago(5), note: "Jayanagar evenings" },
    { id: "DEMO-p3", ph: "lp", name: "Monsoon health week", cpo: cpo(20), dailyBudget: 300, from: d(-14), to: d(16), status: "paused", at: ago(14), note: "Paused while the pharmacy is short of staff" },
    { id: "DEMO-p4", ph: "jm", name: "Deepavali boost", cpo: cpo(35), dailyBudget: 700, from: d(-45), to: d(-25), status: "ended", at: ago(46) },
    { id: "DEMO-p5", ph: "mk", name: "New store launch", cpo: s.business.promoMinCpo, dailyBudget: 200, from: d(3), to: d(33), status: "active", at: ago(1), note: "Starts after staff training" },
  ];
  counts.promotions = 0;
  for (const p of promos) {
    if (!known(p.ph) || p.dailyBudget < p.cpo || p.dailyBudget > 50000) continue;
    await dbSet("partners", `promo:${p.id}`, { ...p, by: p.id === "DEMO-p5" || p.id === "DEMO-p3" ? VIKRAM : MEERA } satisfies Promo);
    counts.promotions++;
  }

  // ---------------------------------------------------------------- plans and bills
  const plan = (id: Plan["id"]) => s.business.plans.find((p) => p.id === id)!;
  const subs: Sub[] = [
    { ph: "hf", plan: "pro", since: at(m2, 1) - 120 * DAY, status: "active", history: [{ at: at(m2, 1) - 120 * DAY, by: MEERA, text: "Starter" }, { at: at(m2, 1) - 60 * DAY, by: MEERA, text: "Growth" }, { at: at(m2, 1) - 5 * DAY, by: MEERA, text: "Pro" }] },
    { ph: "ss", plan: "growth", since: at(m2, 1) - 90 * DAY, status: "active", history: [{ at: at(m2, 1) - 90 * DAY, by: MEERA, text: "Starter" }, { at: at(m2, 1) - 20 * DAY, by: MEERA, text: "Growth" }] },
    { ph: "lp", plan: "growth", since: at(m2, 1) - 30 * DAY, status: "active", history: [{ at: at(m2, 1) - 30 * DAY, by: MEERA, text: `Growth (free trial ${s.business.trialDays} days)` }, { at: at(m2, 1), by: "MedMate", text: "Free trial ended" }] },
    { ph: "jm", plan: "starter", since: ago(200), status: "active", history: [{ at: ago(200), by: MEERA, text: "Starter" }] },
    { ph: "na", plan: "growth", since: at(m2, 1) - 45 * DAY, status: "cancelled", history: [{ at: at(m2, 1) - 45 * DAY, by: MEERA, text: "Growth" }, { at: at(m1, 20), by: MEERA, text: "Cancelled" }] },
    { ph: "cc", plan: "growth", since: ago(25), status: "trial", trialEnds: d(5), history: [{ at: ago(25), by: MEERA, text: `Growth (free trial ${s.business.trialDays} days)` }] },
    { ph: "mk", plan: "starter", since: ago(2), status: "trial", trialEnds: d(Math.max(1, s.business.trialDays - 2)), history: [{ at: ago(2), by: MEERA, text: `Starter (free trial ${s.business.trialDays} days)` }] },
  ];
  counts["pharmacy plans"] = 0;
  for (const x of subs) if (known(x.ph) && (await putDemo("partners", `sub:${x.ph}`, x))) counts["pharmacy plans"]++;

  // Every paid, active plan has this month's bill, so the monthly sweep has nothing to make (and no message to send).
  type B = { month: string; ph: string; plan: Plan["id"]; status: Bill["status"]; ref?: string; by?: string; day?: number };
  const bills: B[] = [
    { month: m2, ph: "hf", plan: "pro", status: "paid", ref: `UTR${m2.replace("-", "")}HF4821`, by: MEERA, day: 6 },
    { month: m2, ph: "ss", plan: "growth", status: "paid", ref: `UTR${m2.replace("-", "")}SS7730`, by: MEERA, day: 8 },
    { month: m2, ph: "lp", plan: "growth", status: "waived", ref: "First paid month waived after the trial", by: MEERA },
    { month: m2, ph: "na", plan: "growth", status: "paid", ref: `UTR${m2.replace("-", "")}NA1904`, by: MEERA, day: 9 },
    { month: m1, ph: "hf", plan: "pro", status: "deducted", by: MEERA },
    { month: m1, ph: "ss", plan: "growth", status: "due" }, // overdue: last month, not paid
    { month: m1, ph: "lp", plan: "growth", status: "paid", ref: `UTR${m1.replace("-", "")}LP3358`, by: MEERA, day: 4 },
    { month: m1, ph: "na", plan: "growth", status: "due" }, // overdue, and the plan has since been cancelled
    { month: m0, ph: "hf", plan: "pro", status: "due" },
    { month: m0, ph: "ss", plan: "growth", status: "due" },
    { month: m0, ph: "lp", plan: "growth", status: "paid", ref: `UTR${m0.replace("-", "")}LP9012`, by: MEERA, day: 2 },
  ];
  counts["plan bills"] = 0;
  for (const b of bills) {
    if (!known(b.ph)) continue;
    const key = `bill:${b.month}:${b.ph}`;
    const bill: Bill = { key, month: b.month, ph: b.ph, kind: "subscription", plan: plan(b.plan).name, amount: plan(b.plan).fee, status: b.status, ref: b.ref, by: b.by, at: Math.min(now, at(b.month, 1, 6)), remindedAt: Math.min(now, at(b.month, 1, 6)) };
    if (await putDemo("partners", key, bill)) counts["plan bills"]++;
  }

  // ---------------------------------------------------------------- partner papers and contacts (Pharmacies, Pharmacy partners)
  const docs: Record<string, Partial<PartnerDoc>> = {
    hf: { licenceExpires: "2028-06-30", gst: "29AAKFH4821M1Z6", pharmacistRegExpires: "2027-12-31", agreementDate: "2026-03-12", bankVerified: true, bankLast4: "4821", contactName: "Meena Rao", contactPhone: "9000000851" },
    ss: { licenceExpires: "2027-09-30", gst: "29ABDPS7730K1Z2", pharmacistRegExpires: "2027-03-31", agreementDate: "2026-05-02", bankVerified: true, bankLast4: "7730", contactName: "Sai Prasad", contactPhone: "9000000852" },
    lp: { licenceExpires: "2028-01-31", gst: "29AAGFL3358B1Z9", pharmacistRegExpires: d(12), agreementDate: "2026-07-18", bankVerified: true, bankLast4: "3358", contactName: "Lakshmi Devi", contactPhone: "9000000853" },
    jm: { licenceExpires: "2027-11-30", gst: "", pharmacistRegExpires: "2027-06-30", agreementDate: "2026-02-20", bankVerified: false, bankLast4: "6610", commissionPct: 11, contactName: "Ravi Kumar", contactPhone: "9000000854" },
    na: { licenceExpires: "2027-04-30", gst: "29AAJFN1904Q1Z4", pharmacistRegExpires: d(-13), agreementDate: "2026-06-10", bankVerified: true, bankLast4: "1904", contactName: "Anitha Shetty", contactPhone: "9000000855" },
    cc: { licenceExpires: "2028-02-29", gst: "29ABCFC5006R1Z8", pharmacistRegExpires: "2027-08-31", agreementDate: ymd(ago(26)), bankVerified: true, bankLast4: "5006", contactName: "Farhan Ali", contactPhone: "9000000856" },
    mk: { licenceExpires: "2028-08-31", gst: "29AAMFM3902C1Z1", pharmacistRegExpires: "2027-10-31", agreementDate: ymd(ago(9)), bankVerified: true, bankLast4: "3902", contactName: "Divya N", contactPhone: "9000000857" },
  };
  counts["partner records"] = 0;
  for (const [ph, x] of Object.entries(docs)) {
    const p = PHARMACIES.find((y) => y.id === ph) as (typeof PHARMACIES)[number] & { licence?: string; pharmacist?: { name: string; reg: string } } | undefined;
    if (!p) continue;
    const doc: PartnerDoc = { licenceNo: p.licence ?? "", licenceExpires: "", gst: "", pharmacist: p.pharmacist?.name ?? "", pharmacistReg: p.pharmacist?.reg ?? "", pharmacistRegExpires: "", agreementDate: "", commissionPct: null, bankVerified: false, bankLast4: "", notes: "Demo record", updatedAt: ago(3), updatedBy: MEERA, ...x };
    if (await putDemo("partners", `ph:${ph}`, doc)) counts["partner records"]++;
  }

  // ---------------------------------------------------------------- stock-outs, hours ago (merged into each pharmacy's list; demo entries replaced)
  const outs: Record<string, [string, number, OutEntry["how"], string][]> = {
    hf: [["p28", 3, "marked", "Meena Rao"], ["DR204293", 20, "short", "Meena Rao"], ["p29", 50, "marked", `${VIKRAM} (MedMate)`]],
    ss: [["p23", 26, "short", "Sai Prasad"]],
    jm: [["p10", 4, "file", "Stock file"], ["DR186576", 4, "file", "Stock file"], ["DR142816", 4, "file", "Stock file"], ["DR064280", 4, "file", "Stock file"], ["p4", 1, "short", "Ravi Kumar"]],
    mk: [["DR176290", 30, "marked", "Divya N"], ["DR071885", 6, "marked", "Divya N"]],
  };
  counts["stock-outs"] = 0;
  for (const p of PHARMACIES) {
    const cur = await dbGet<StockDoc & { importedDemo?: boolean }>("stock", p.id);
    const mine = outs[p.id] ?? [];
    if (!cur && !mine.length) continue;
    const doc: StockDoc & { importedDemo?: boolean } = { ...(cur ?? {}), out: Object.fromEntries(Object.entries(cur?.out ?? {}).filter(([, e]) => !isDemo(e))) };
    if (doc.importedDemo) { delete doc.importedAt; delete doc.importedBy; delete doc.importedDemo; }
    for (const [id, hoursAgo, how, by] of mine) {
      if (!product(id) || doc.out[id]) continue;
      doc.out[id] = { at: now - hoursAgo * 3600e3, by, how, demo: true } as OutEntry;
      counts["stock-outs"]++;
    }
    if (p.id === "jm" && !doc.importedAt) { doc.importedAt = ago(0, 4); doc.importedBy = "Ravi Kumar"; doc.importedDemo = true; }
    await dbSet("stock", p.id, doc);
  }

  // ---------------------------------------------------------------- one pharmacy paused for today (missed offers)
  counts["pharmacies paused"] = 0;
  if (known("cc")) {
    await dbSet("tower", "closed:cc", today);
    await dbSet("tower", "pause:cc", { at: ago(0, 1), misses: 3, reason: "Missed 3 offers in 30 min", demo: true });
    counts["pharmacies paused"] = 1;
  }

  // ---------------------------------------------------------------- sales and onboarding pipeline
  const blank: LeadDocs = { licenceNo: "", licenceExpires: "", gst: "", pharmacist: "", pharmacistReg: "", pharmacistRegExpires: "", bankLast4: "", bankVerified: false, agreementDate: "" };
  const full = (licenceNo: string, gst: string, pharmacist: string, reg: string, last4: string, agreement = ""): LeadDocs => ({ licenceNo, licenceExpires: "2028-03-31", gst, pharmacist, pharmacistReg: reg, pharmacistRegExpires: "2027-09-30", bankLast4: last4, bankVerified: true, agreementDate: agreement });
  type L = Omit<Lead, "id" | "notes" | "history"> & { n: string; notes?: [number, string, string][]; history: [number, string, string][] };
  const phone = (n: number) => `90000008${String(n).padStart(2, "0")}`;
  const leads: L[] = [
    { n: "01", shop: "Sri Raghavendra Medicals", phone: phone(1), area: "Banashankari 2nd Stage", source: "website", at: ago(2, 3), stage: "new", docs: blank, history: [[ago(2, 3), "Website", "Asked to join"]] },
    { n: "02", shop: "Annapoorna Pharma", phone: phone(2), area: "Rajajinagar", source: "website", at: ago(0, 5), stage: "new", docs: blank, history: [[ago(0, 5), "Website", "Asked to join"]] },
    { n: "03", shop: "Ganesh Medical & General Stores", phone: phone(3), area: "Malleshwaram", source: "sales", at: ago(6), stage: "contacted", owner: ASHA, nextAt: d(-1), ownerName: "Ganesh Hegde", docs: blank,
      notes: [[ago(5), ASHA, "Owner interested, wants to know the commission. Call back after he talks to his son."]], history: [[ago(6), ASHA, "Added"], [ago(5), ASHA, "Moved to Called"]] },
    { n: "04", shop: "Vinayaka Pharmacy", phone: phone(4), area: "Basaveshwaranagar", source: "referral", at: ago(9), stage: "contacted", owner: VIKRAM, nextAt: d(2), ownerName: "Prakash V", docs: blank,
      notes: [[ago(8), VIKRAM, "Referred by Sri Sai Medicals. Already does home delivery on WhatsApp."]], history: [[ago(9), VIKRAM, "Added"], [ago(8), VIKRAM, "Moved to Called"]] },
    { n: "05", shop: "Sanjeevini Chemists", phone: phone(5), area: "Electronic City Phase 1", source: "sales", at: ago(15), stage: "visit", owner: ASHA, nextAt: d(-3), ownerName: "Ramesh Gowda", address: "Neeladri Road, Electronic City Phase 1", docs: blank,
      notes: [[ago(13), ASHA, "Visited. Busy store, two pharmacists. Demo of the dashboard on Thursday."], [ago(10), ASHA, "Demo done, they liked the stock file import."]], history: [[ago(15), ASHA, "Added"], [ago(14), ASHA, "Moved to Called"], [ago(13), ASHA, "Moved to Visit or demo"]] },
    { n: "06", shop: "Arogya Plus Medicals", phone: phone(6), area: "Whitefield", source: "sales", at: ago(20), stage: "documents", owner: VIKRAM, nextAt: d(1), ownerName: "Syed Imran", plan: "growth",
      docs: { ...blank, licenceNo: "KA-BLR-20B/21B 131877", licenceExpires: "2027-12-31", pharmacist: "Syed Imran", pharmacistReg: "KSPC 45190", pharmacistRegExpires: "2027-05-31" },
      notes: [[ago(7), VIKRAM, "Licence and pharmacist papers received. GSTIN and cancelled cheque pending."]], history: [[ago(20), VIKRAM, "Added"], [ago(18), VIKRAM, "Moved to Called"], [ago(14), VIKRAM, "Moved to Visit or demo"], [ago(9), VIKRAM, "Moved to Collecting documents"]] },
    { n: "07", shop: "Shree Durga Medical Hall", phone: phone(7), area: "Yelahanka New Town", source: "referral", at: ago(28), stage: "documents", owner: ASHA, nextAt: d(-2), ownerName: "Durga Prasad",
      docs: { ...blank, licenceNo: "KA-BLR-20B/21B 088412", licenceExpires: d(-20), gst: "29ABHPD8841E1Z3", pharmacist: "Durga Prasad", pharmacistReg: "KSPC 30127", pharmacistRegExpires: "2027-01-31", bankLast4: "8841" },
      notes: [[ago(12), ASHA, "Drug licence copy is the old one (expired). Asked for the renewed licence."], [ago(4), ASHA, "Renewal applied for, waiting on the drugs controller."]], history: [[ago(28), ASHA, "Added"], [ago(26), ASHA, "Moved to Called"], [ago(21), ASHA, "Moved to Visit or demo"], [ago(16), ASHA, "Moved to Collecting documents"]] },
    { n: "08", shop: "Kaveri Medicals", phone: phone(8), area: "Marathahalli", source: "sales", at: ago(30), stage: "verified", owner: VIKRAM, nextAt: d(0), ownerName: "Kiran Shetty", plan: "growth", address: "Outer Ring Road, near Kalamandir, Marathahalli",
      docs: full("KA-BLR-20B/21B 129904", "29AAKFK2990N1Z7", "Kiran Shetty", "KSPC 44871", "2990"), notes: [[ago(3), VIKRAM, "All papers checked, penny drop OK. Agreement to sign today."]],
      history: [[ago(30), VIKRAM, "Added"], [ago(28), VIKRAM, "Moved to Called"], [ago(22), VIKRAM, "Moved to Visit or demo"], [ago(15), VIKRAM, "Moved to Collecting documents"], [ago(3), VIKRAM, "Moved to Documents checked"]] },
    { n: "09", shop: "Nandini Pharma", phone: phone(9), area: "Sahakara Nagar", source: "website", at: ago(35), stage: "agreement", owner: MEERA, nextAt: d(3), ownerName: "Nandini R", plan: "pro", hours: "Open till 10 pm", address: "Sahakara Nagar Main Road, Bengaluru 560092", lat: 13.0621, lng: 77.5868, disc: 12, fee: 20,
      docs: full("KA-BLR-20B/21B 125561", "29AAQFN5561H1Z2", "Nandini R", "KSPC 43312", "5561", d(-4)), notes: [[ago(4), MEERA, "Agreement signed on Pro. Training slot booked."]],
      history: [[ago(35), "Website", "Asked to join"], [ago(33), MEERA, "Took the lead"], [ago(33), MEERA, "Moved to Called"], [ago(27), MEERA, "Moved to Visit or demo"], [ago(20), MEERA, "Moved to Collecting documents"], [ago(9), MEERA, "Moved to Documents checked"], [ago(4), MEERA, "Moved to Agreement signed"]] },
    { n: "10", shop: "Lifeline Medicos", phone: phone(10), area: "Bellandur", source: "sales", at: ago(40), stage: "training", owner: VIKRAM, nextAt: d(1), ownerName: "Joseph Thomas", plan: "growth", hours: "Open till 11 pm", address: "Green Glen Layout, Bellandur, Bengaluru 560103", lat: 12.9256, lng: 77.6782, disc: 10, fee: 25,
      docs: full("KA-BLR-20B/21B 127745", "29AALFL7745D1Z5", "Joseph Thomas", "KSPC 44010", "7745", d(-8)), notes: [[ago(2), VIKRAM, "Staff trained on accepting offers. Second session for packing sign-off tomorrow."]],
      history: [[ago(40), VIKRAM, "Added"], [ago(38), VIKRAM, "Moved to Called"], [ago(33), VIKRAM, "Moved to Visit or demo"], [ago(25), VIKRAM, "Moved to Collecting documents"], [ago(12), VIKRAM, "Moved to Documents checked"], [ago(8), VIKRAM, "Moved to Agreement signed"], [ago(3), VIKRAM, "Moved to Training"]] },
    { n: "11", shop: "MedKart Chemists", phone: phone(11), area: "Indiranagar", source: "referral", at: ago(32), stage: "live", owner: MEERA, ownerName: "Divya N", plan: "starter", liveId: "mk", hours: "Open till 10 pm", address: "100 Feet Road, HAL 2nd Stage, Indiranagar", lat: 12.9719, lng: 77.6412, disc: 10, fee: 25,
      docs: full("KA-BLR-20B/21B 123902", "29AAMFM3902C1Z1", "Divya N", "KSPC 44125", "3902", ymd(ago(9))), notes: [[ago(2), MEERA, "Live. First week: watch acceptance closely."]],
      history: [[ago(32), MEERA, "Added"], [ago(30), MEERA, "Moved to Called"], [ago(25), MEERA, "Moved to Visit or demo"], [ago(18), MEERA, "Moved to Collecting documents"], [ago(11), MEERA, "Moved to Documents checked"], [ago(9), MEERA, "Moved to Agreement signed"], [ago(5), MEERA, "Moved to Training"], [ago(2), MEERA, "Live as mk"]] },
    { n: "12", shop: "Om Sai Drug House", phone: phone(12), area: "KR Puram", source: "sales", at: ago(26), stage: "lost", owner: ASHA, ownerName: "Suresh Babu", lostReason: "Already with another delivery app on an exclusive contract until June",
      docs: blank, notes: [[ago(19), ASHA, "Owner says the other app's contract is exclusive. Try again in June."]], history: [[ago(26), ASHA, "Added"], [ago(24), ASHA, "Moved to Called"], [ago(19), ASHA, "Moved to Not joining"]] },
    { n: "13", shop: "Sri Venkateshwara Pharma", phone: phone(13), area: "Hebbal", source: "sales", at: ago(21), stage: "visit", owner: VIKRAM, nextAt: d(-9), ownerName: "Venkatesh M", docs: blank,
      notes: [[ago(11), VIKRAM, "Owner travelling, asked to visit after he is back."]], history: [[ago(21), VIKRAM, "Added"], [ago(18), VIKRAM, "Moved to Called"], [ago(11), VIKRAM, "Moved to Visit or demo"]] },
  ];
  counts["sales leads"] = 0;
  for (const { n, notes, history, ...l } of leads) {
    const lead: Lead = { ...l, id: `DEMO-L${n}`, notes: (notes ?? []).map(([t, by, text]) => ({ at: t, by, text })), history: history.map(([t, by, text]) => ({ at: t, by, text })) };
    await dbSet("leads", `p:${lead.id}`, lead);
    counts["sales leads"]++;
  }

  // ---------------------------------------------------------------- hospitals, nursing homes, clinics (the built-in samples stay)
  await listPlaces(); // let places.ts add its own samples first, so it doesn't later mark these as old samples
  const places: (Omit<Place, "id" | "city" | "by" | "at" | "history" | "sample" | "note"> & { n: number; note?: string; addedDaysAgo: number; paused?: [number, string] })[] = [
    { n: 1, kind: "hospital", software: "crm", name: "Banashankari Ortho & Trauma Hospital", area: "Banashankari", address: "Outer Ring Road, Banashankari 3rd Stage", lat: 12.9255, lng: 77.5468, phone: "9000000861", contact: "Dr. Shankar (Medical Superintendent)", specialities: "Orthopaedics, trauma", beds: 80, hours: "24×7", since: d(-70), status: "active", addedDaysAgo: 70 },
    { n: 2, kind: "hospital", software: "none", name: "Hebbal Community Hospital", area: "Hebbal", address: "Bellary Road, Hebbal", lat: 13.0358, lng: 77.597, phone: "9000000862", contact: "Ms. Kavya (Admin)", specialities: "General medicine, emergency", beds: 150, hours: "24×7", since: d(-12), status: "active", note: "Signed up; software demo booked", addedDaysAgo: 12 },
    { n: 3, kind: "nursing_home", software: "erx", name: "Malleshwaram Maternity Home", area: "Malleshwaram", address: "8th Cross, Malleshwaram", lat: 13.0035, lng: 77.5709, phone: "9000000863", contact: "Dr. Latha", specialities: "Maternity, gynaecology", beds: 20, hours: "24×7", since: d(-45), status: "active", addedDaysAgo: 45 },
    { n: 4, kind: "nursing_home", software: "none", name: "Rajajinagar Care Nursing Home", area: "Rajajinagar", address: "Dr. Rajkumar Road, Rajajinagar", lat: 12.9915, lng: 77.5545, phone: "9000000864", contact: "Mr. Naveen (Manager)", specialities: "Elderly care", beds: 15, hours: "24×7", since: d(-30), status: "paused", addedDaysAgo: 30, paused: [8, "Paused"], note: "Paused: renovation till January" },
    { n: 5, kind: "clinic", software: "crm", name: "Whitefield ENT Clinic", area: "Whitefield", address: "ITPL Main Road, Whitefield", lat: 12.9698, lng: 77.7499, phone: "9000000865", contact: "Dr. Arvind", specialities: "ENT", beds: null, hours: "10 am – 8 pm", since: d(-20), status: "active", addedDaysAgo: 20 },
    { n: 6, kind: "clinic", software: "both", name: "Dr. Rao's Child Clinic", area: "Koramangala 5th Block", address: "17th Main, Koramangala 5th Block", lat: 12.9345, lng: 77.6189, phone: "9000000866", contact: "Dr. Srinivas Rao", specialities: "Paediatrics, vaccination", beds: null, hours: "9 am – 1 pm, 5 – 9 pm", since: d(-55), status: "paused", addedDaysAgo: 55, paused: [3, "Paused"], note: "Doctor on leave this week" },
  ];
  counts["hospitals and clinics"] = 0;
  for (const { n, addedDaysAgo, paused, note, ...p } of places) {
    const id = `DEMO-pl${n}`;
    const history = [{ at: ago(addedDaysAgo), by: VIKRAM, text: "Onboarded" }];
    if (p.software !== "none" && addedDaysAgo > 15) history.push({ at: ago(addedDaysAgo - 7), by: VIKRAM, text: `Software: ${p.software}` });
    if (paused) history.push({ at: ago(paused[0]), by: MEERA, text: paused[1] });
    await dbSet("partners", `place:${id}`, { ...p, id, city: "Bengaluru", note: note ?? "", sample: true, by: VIKRAM, at: ago(addedDaysAgo), history } satisfies Place);
    counts["hospitals and clinics"]++;
  }

  return counts;
}
