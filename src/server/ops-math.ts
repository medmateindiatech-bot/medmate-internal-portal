/**
 * Pure maths for Tier 2 operations, with no imports, so tests can run it directly with Node:
 * distance, rider ranking for automatic dispatch, and delivery-time statistics.
 */
export const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

export type Candidate = { phone: string; name: string; km: number; active: number; grouped?: string; score: number };

/** Pure ranking, so it can be tested: riders for one order, best first. */
export function rankRiders(order: { id: string; phId: string; at: { lat: number; lng: number }; drop: { lat: number; lng: number } | null; cash: number }, riders: { phone: string; name: string; at: { lat: number; lng: number }; active: { id: string; phId: string; stage: number; drop: { lat: number; lng: number } | null }[]; cashOk: boolean }[], o: { maxActive: number; groupKm: number; exclude?: string[] }): Candidate[] {
  const ph = order.at;
  const out: Candidate[] = [];
  for (const r of riders) {
    if (o.exclude?.includes(r.phone)) continue;
    if (order.cash > 0 && !r.cashOk) continue;
    if (r.active.length >= o.maxActive) continue;
    const d = km(r.at, ph);
    // Grouping: the rider is still to collect from this pharmacy and the two drops are close together.
    const g = r.active.find((t) => t.stage === 1 && t.phId === order.phId && t.drop && order.drop && km(t.drop, order.drop) <= o.groupKm);
    if (r.active.length && !g && d > 0.5) continue; // a busy rider only takes another trip when it fits the one they have
    const score = d + 1.5 * r.active.length - (g ? 3 : 0);
    out.push({ phone: r.phone, name: r.name, km: Math.round(d * 10) / 10, active: r.active.length, grouped: g?.id, score });
  }
  return out.sort((a, b) => a.score - b.score);
}


export const PARTS = [["morning", "6 am–12 pm", 6, 12], ["afternoon", "12–5 pm", 12, 17], ["evening", "5–10 pm", 17, 22], ["night", "10 pm–6 am", 22, 30]] as const;
export type Part = (typeof PARTS)[number][0];
const partOf = (t: number): Part => { const h = new Date(t + 5.5 * 3600e3).getUTCHours(); const hh = h < 6 ? h + 24 : h; return (PARTS.find(([, , a, b]) => hh >= a && hh < b)?.[0] ?? "night") as Part; };
const q = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

type Ord = { id: string; at: number; stage?: number; stageAt?: number[]; status?: string; phId?: string; eta?: number; parcels?: unknown[]; speed?: string };
export type EtaStat = { ph: string; pharmacy: string; part: Part | "all"; n: number; handoverMin: number | null; minPerKm: number | null; medianMin: number | null; p80Min: number | null; promisedMin: number | null; onTimePct: number | null; suggested: number | null };

/** Pure: stats from delivered orders, so it can be tested. */
export function etaStats(rows: { o: Ord; drop: { lat: number; lng: number } | null }[], where: (ph: string) => { lat: number; lng: number; name: string }): EtaStat[] {
  const groups = new Map<string, { ph: string; part: Part | "all"; total: number[]; hand: number[]; perKm: number[]; promised: number[]; onTime: number }>();
  for (const { o, drop } of rows) {
    const a = o.stageAt ?? [];
    if (o.status === "cancelled" || (o.stage ?? 0) !== 3 || o.parcels?.length || o.speed === "scheduled" || !a[2] || !a[3] || !o.phId) continue;
    const total = (a[3] - o.at) / 60000, hand = (a[2] - o.at) / 60000, ride = (a[3] - a[2]) / 60000;
    if (total <= 0 || total > 240) continue;
    const dist = drop ? km(where(o.phId), drop) : null;
    for (const part of [partOf(o.at), "all"] as const) {
      const k = `${o.phId}|${part}`;
      const g = groups.get(k) ?? { ph: o.phId, part, total: [], hand: [], perKm: [], promised: [], onTime: 0 };
      g.total.push(total); g.hand.push(hand);
      if (dist && dist > 0.2) g.perKm.push(ride / dist);
      if (o.eta) { g.promised.push(o.eta); if (total <= o.eta) g.onTime++; }
      groups.set(k, g);
    }
  }
  return [...groups.values()].map((g) => {
    const p80 = q(g.total, 0.8);
    return {
      ph: g.ph, pharmacy: where(g.ph).name, part: g.part, n: g.total.length,
      handoverMin: r1(q(g.hand, 0.5)), minPerKm: r1(q(g.perKm, 0.5)), medianMin: r1(q(g.total, 0.5)), p80Min: r1(p80),
      promisedMin: r1(q(g.promised, 0.5)), onTimePct: g.promised.length ? Math.round((g.onTime / g.promised.length) * 100) : null,
      suggested: g.total.length >= 10 && p80 !== null ? Math.max(10, Math.ceil(p80 / 5) * 5) : null,
    };
  }).sort((a, b) => a.pharmacy.localeCompare(b.pharmacy) || PARTS.findIndex(([p]) => p === a.part) - PARTS.findIndex(([p]) => p === b.part));
}


// ------------------------------------------------------------------ pharmacy business and rider pay
/** Date in India (YYYY-MM-DD). */
export const ymdIST = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
type BizOrd = { at: number; phId?: string; stage?: number; status?: string };
const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
/** Orders each promotion paid for, per day, with the daily budget applied. */
export function promoSpend(p: { ph: string; from: string; to: string; cpo: number; dailyBudget: number }, orders: BizOrd[], untilDay = ymdIST(Date.now())) {
  const days = new Map<string, number>();
  for (const o of orders) {
    if (o.phId !== p.ph || o.status === "cancelled" || (o.stage ?? 0) !== 3) continue;
    const d = ymdIST(o.at);
    if (d < p.from || d > p.to || d > untilDay) continue;
    days.set(d, (days.get(d) ?? 0) + 1);
  }
  const list = [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, orders]) => ({ date, orders, spend: Math.min(p.dailyBudget, orders * p.cpo) }));
  return { days: list, orders: list.reduce((s, d) => s + d.orders, 0), spend: list.reduce((s, d) => s + d.spend, 0) };
}

/** What still stops a lead going further: the checks behind "Documents checked". */
export function docProblems(d: { licenceNo: string; licenceExpires: string; gst: string; pharmacist: string; pharmacistReg: string; pharmacistRegExpires: string; bankLast4: string; bankVerified: boolean }) {
  const out: string[] = [], today = ymdIST(Date.now());
  if (d.licenceNo.length < 5) out.push("Drug licence number");
  if (!d.licenceExpires || d.licenceExpires < today) out.push("Drug licence valid-until date (in the future)");
  if (!GST.test(d.gst)) out.push("A valid GSTIN");
  if (d.pharmacist.length < 3) out.push("Registered pharmacist's name");
  if (d.pharmacistReg.length < 3) out.push("Pharmacist registration number");
  if (!d.pharmacistRegExpires || d.pharmacistRegExpires < today) out.push("Pharmacist registration valid-until date");
  if (!/^\d{4}$/.test(d.bankLast4) || !d.bankVerified) out.push("Payout account checked (penny drop or cancelled cheque)");
  return out;
}


/** Pay for a set of delivered trips: per trip, per km (pharmacy to door), and the daily bonus on days the target was met. */
export function payFor(trips: { day: string; km: number | null }[], rp: { perTrip: number; perKm: number; dailyTarget: number; dailyBonus: number }) {
  const days = new Map<string, number>();
  for (const t of trips) days.set(t.day, (days.get(t.day) ?? 0) + 1);
  const base = trips.length * rp.perTrip;
  const distance = Math.round(trips.reduce((s, t) => s + (t.km ?? 0), 0) * rp.perKm);
  const bonusDays = rp.dailyTarget ? [...days.values()].filter((n) => n >= rp.dailyTarget).length : 0;
  const bonus = bonusDays * rp.dailyBonus;
  return { base, distance, bonusDays, bonus, total: base + distance + bonus };
}


/** Map areas: "Jayanagar 4th Block" → "Jayanagar", "HSR Layout Sector 2" → "HSR Layout". */
export const localityOf = (area: string) => area.replace(/[\s,]+(\d+(st|nd|rd|th)\s+)?(block|phase|stage|sector)(\s+\d+)?\b.*$/i, "").trim() || area.trim();
