import { dbAdd, dbGetMany, dbList } from "../db";
import { orderRows } from "../user";
import { needsCold, pharmacy } from "@/lib/data";
import { localityOf } from "../ops-math";
import { deadlineOf, stageOf, type Problem, type RuleOrder } from "./rules";
import { getSettings, placeOf, visiblePharmacies } from "./settings";
import type { LogLine } from "./service";
import type { Staff } from "./staff";

/**
 * Shift and weekly reports (spec item 13), built from the order records, the activity log and the problems the tower
 * has raised, so nobody counts by hand. Every number is limited to the zones the person works.
 */
const MIN = 60_000;
const dayKey = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
/** India dates from `from` up to (not including) `to`. */
const days = (from: number, to: number) => { const out: string[] = []; for (let t = from; t < to; t += 864e5) { const k = dayKey(t); if (!out.includes(k)) out.push(k); } const last = dayKey(to - 1); if (!out.includes(last)) out.push(last); return out; };
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
const round1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

// ------------------------------------------------------------------ problem history
const seen = new Set<string>();
/** Records the first time each urgent or "soon" problem was seen (one row each), for reports. Cheap to call often. */
export async function recordProblems(problems: Problem[], now = Date.now()) {
  for (const p of problems) {
    if (p.level === "grey" || seen.has(p.id)) continue;
    seen.add(p.id);
    await dbAdd("tower", `prob:${dayKey(now)}:${p.id}`, { at: now, rule: p.rule, level: p.level, orderId: p.orderId });
  }
}

/**
 * Every urgent or "soon" problem first seen between two times, with the first staff action on its order after it
 * appeared (who and how long after), for the Problems tab's history. Pharmacy and rider problems have no order, so no
 * first action is matched for them.
 */
export async function problemHistory(from: number, to: number) {
  const dayList = days(from, to);
  const keys = (await Promise.all(dayList.map((d) => dbList("tower", `prob:${d}:`)))).flat();
  const probs = (await dbGetMany<{ at: number; rule: string; level: string; orderId: string }>("tower", keys)).map((x) => ({ ...x.value, id: x.key.split(":").slice(2).join(":") })).filter((p) => p.at >= from && p.at < to);
  const logKeys = (await Promise.all([...dayList, ...days(to, Math.min(to + 2 * 864e5, Date.now() + 864e5))].map((d) => dbList("tower", `log:${d}:`)))).flat();
  const logs = (await dbGetMany<LogLine>("tower", [...new Set(logKeys)])).map((x) => x.value).filter((l) => l.orderId && l.by !== "system" && !l.by.startsWith("store:") && !l.by.startsWith("rider:") && l.action !== "reveal").sort((a, b) => a.at - b.at);
  const byOrder = new Map<string, LogLine[]>();
  for (const l of logs) { const list = byOrder.get(l.orderId!) ?? []; list.push(l); byOrder.set(l.orderId!, list); }
  return probs.sort((a, b) => b.at - a.at).map((p) => {
    const first = p.orderId ? (byOrder.get(p.orderId) ?? []).find((l) => l.at >= p.at) : undefined;
    return { ...p, firstAt: first?.at ?? null, firstBy: first?.name ?? null, firstAction: first?.action ?? null };
  });
}

type Ord = RuleOrder & { phId: string; via?: string; pay?: string; total?: number; cancelledBy?: string; cancelReason?: string; cancelledAt?: number; offers?: Record<string, { round: number; answer?: string }>; packed?: Record<string, { at: number }>; lines?: { id: string }[]; rider?: { name?: string }; rating?: { stars?: number }; ret?: { status?: string } };

export async function buildReport(me: Staff, opts: { from: number; to: number; city?: string }) {
  const { from, to } = opts;
  const settings = await getSettings();
  const vis = visiblePharmacies(settings, me, opts.city);
  const inScope = (o: Ord) => [o.phId, ...(o.via ? o.via.split(",") : [])].some((id) => vis.pharmacies.has(id));
  const raw = (await orderRows({ placedSince: from })).filter((r) => r.placed_at < to && r.placed_at >= from && inScope(r.data as unknown as Ord));
  const rows = raw.map((r) => r.data as unknown as Ord);
  const areaOf = new Map(raw.map((r) => { const parts = (r.addr?.line ?? "").split(",").map((x) => x.trim()).filter(Boolean); const a = parts.length > 2 ? parts[parts.length - 2] : parts[0] ?? ""; return [r.id, a ? localityOf(a.replace(/\s*\d{6}$/, "")) : ""]; }));
  const ids = new Set(rows.map((o) => o.id));

  const dayList = days(from, to);
  const logKeys = (await Promise.all(dayList.map((d) => dbList("tower", `log:${d}:`)))).flat();
  const logs = (await dbGetMany<LogLine>("tower", logKeys)).map((x) => x.value).filter((l) => l.at >= from && l.at < to && (!l.orderId || ids.has(l.orderId)));
  const probKeys = (await Promise.all(dayList.map((d) => dbList("tower", `prob:${d}:`)))).flat();
  const probs = (await dbGetMany<{ at: number; rule: string; level: string; orderId: string }>("tower", probKeys)).map((x) => x.value).filter((p) => p.at >= from && p.at < to && (!p.orderId || ids.has(p.orderId)));
  const staffLog = (l: LogLine) => l.by !== "system" && !l.by.startsWith("store:") && !["claim", "release", "reveal"].includes(l.action);

  // One row per order, for the CSV and the totals.
  const perOrder = rows.map((o) => {
    const st = stageOf(o);
    const at = (i: number) => o.stageAt?.[i] ?? null;
    const cancelled = o.status === "cancelled";
    const delivered = !cancelled && st === 3;
    const due = deadlineOf(o, pharmacy(o.phId).eta);
    const t3 = at(3);
    const place = placeOf(settings, o.phId);
    const first = Object.values(o.offers ?? {}).find((x) => x.round === 1);
    const ride = t3 && at(2) ? (t3 - at(2)!) / MIN : null;
    return {
      id: o.id, placed: new Date(o.at).toISOString(), pharmacy: pharmacy(o.phId).name, zone: place?.zone.name ?? "", speed: o.speed ?? "", pay: o.pay ?? "", total: Number(o.total) || 0,
      status: cancelled ? `cancelled by ${o.cancelledBy === "medmate" ? "MedMate" : "customer"}` : ["placed", "packing", "out for delivery", "delivered"][st],
      cancelReason: o.cancelReason ?? "",
      confirmMin: at(1) ? round1((at(1)! - o.at) / MIN) : null, pickupMin: at(2) && at(1) ? round1((at(2)! - at(1)!) / MIN) : null, rideMin: round1(ride),
      onTime: delivered ? (due === null || (t3 ?? Infinity) <= due) : null,
      firstOffer: first ? (first.answer ?? "open") : "",
      coldBreach: needsCold(o) && ride !== null && ride > settings.timers.coldLimit,
      problems: [...new Set(probs.filter((p) => p.orderId === o.id).map((p) => p.rule))].join(" "),
      needsPerson: probs.some((p) => p.orderId === o.id),
      delivered, cancelled, day: dayKey(o.at), hour: new Date(o.at + 5.5 * 3600e3).getUTCHours(), area: areaOf.get(o.id) || "Not known", rider: o.rider?.name ?? "", phId: o.phId,
      sales: delivered ? Number(o.total) || 0 : 0, stars: o.rating?.stars ?? null, returned: !!o.ret?.status,
    };
  });

  // Time from a problem appearing to the first staff action on that order.
  const firstAction = probs.filter((p) => p.orderId).map((p) => {
    const l = logs.filter((x) => x.orderId === p.orderId && x.at >= p.at && staffLog(x)).sort((a, b) => a.at - b.at)[0];
    return l ? (l.at - p.at) / MIN : null;
  }).filter((x): x is number => x !== null);

  const summarise = (list: typeof perOrder, lg: LogLine[], pr: typeof probs) => {
    const delivered = list.filter((o) => o.delivered);
    return {
      orders: list.length, delivered: delivered.length,
      onTimePct: pct(delivered.filter((o) => o.onTime).length, delivered.length),
      cancelledByMedmate: list.filter((o) => o.status === "cancelled by MedMate").length, cancelledByCustomer: list.filter((o) => o.status === "cancelled by customer").length,
      needsPersonPct: pct(list.filter((o) => o.needsPerson).length, list.length),
      avgConfirmMin: round1(avg(list.map((o) => o.confirmMin).filter((x): x is number => x !== null))),
      avgPickupMin: round1(avg(list.map((o) => o.pickupMin).filter((x): x is number => x !== null))),
      avgRideMin: round1(avg(list.map((o) => o.rideMin).filter((x): x is number => x !== null))),
      firstOfferAcceptPct: pct(list.filter((o) => o.firstOffer === "accepted").length, list.filter((o) => o.firstOffer).length),
      coldBreaches: list.filter((o) => o.coldBreach).length,
      problems: pr.length,
      credits: lg.filter((l) => l.action === "credit").reduce((s, l) => s + (l.amount ?? 0), 0),
      refunds: lg.filter((l) => l.action === "return_decision" && (l.amount ?? 0) > 0).reduce((s, l) => s + (l.amount ?? 0), 0),
      handDelivered: lg.filter((l) => l.action === "advance" && (l.detail ?? "").startsWith("Marked delivered by hand")).length,
      staffActions: lg.filter(staffLog).length,
      sales: delivered.reduce((t, o) => t + o.sales, 0), avgOrder: delivered.length ? Math.round(delivered.reduce((t, o) => t + o.sales, 0) / delivered.length) : null,
      rating: round1(avg(list.map((o) => o.stars).filter((x): x is number => x !== null))), ratings: list.filter((o) => o.stars !== null).length,
      returns: list.filter((o) => o.returned).length, cashPct: pct(list.filter((o) => o.pay === "cod").length, list.length), expressPct: pct(list.filter((o) => o.speed === "express").length, list.length),
    };
  };
  const totals = { ...summarise(perOrder, logs, probs), medianFirstActionMin: round1(median(firstAction)) };
  const byDay = dayList.map((d) => ({ day: d, ...summarise(perOrder.filter((o) => o.day === d), logs.filter((l) => dayKey(l.at) === d), probs.filter((p) => dayKey(p.at) === d)) }));
  // The same measures split by pharmacy, drop area, rider, hour of day, speed and payment (orders only, no log lines).
  const split = (key: (o: (typeof perOrder)[number]) => string) => {
    const groups = new Map<string, typeof perOrder>();
    for (const o of perOrder) { const k = key(o); if (!k) continue; groups.set(k, [...(groups.get(k) ?? []), o]); }
    return [...groups.entries()].map(([k, list]) => { const sm = summarise(list, [], probs.filter((p) => list.some((o) => o.id === p.orderId))); return { key: k, orders: sm.orders, delivered: sm.delivered, onTimePct: sm.onTimePct, cancelled: sm.cancelledByMedmate + sm.cancelledByCustomer, cancelledByMedmate: sm.cancelledByMedmate, needsPersonPct: sm.needsPersonPct, avgConfirmMin: sm.avgConfirmMin, avgPickupMin: sm.avgPickupMin, avgRideMin: sm.avgRideMin, sales: sm.sales, avgOrder: sm.avgOrder, rating: sm.rating, ratings: sm.ratings, returns: sm.returns, problems: sm.problems, firstOfferAcceptPct: sm.firstOfferAcceptPct, coldBreaches: sm.coldBreaches }; });
  };
  const breakdowns = {
    pharmacy: split((o) => o.pharmacy), area: split((o) => o.area), rider: split((o) => o.rider), hour: split((o) => String(o.hour).padStart(2, "0")),
    speed: split((o) => o.speed || "standard"), pay: split((o) => (o.pay === "cod" ? "Cash" : (o.pay || "Not known").toUpperCase())), zone: split((o) => o.zone),
  };
  const count = <T,>(xs: T[], key: (x: T) => string) => Object.entries(xs.reduce<Record<string, number>>((m, x) => { const k = key(x); m[k] = (m[k] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  return {
    from, to, city: vis.city.name,
    totals, byDay, breakdowns,
    problemsByRule: count(probs, (p) => p.rule),
    cancelReasons: count(perOrder.filter((o) => o.status === "cancelled by MedMate"), (o) => o.cancelReason || "No reason"),
    actionsByType: count(logs.filter(staffLog), (l) => l.action),
    perOrder,
  };
}

/** The per-order rows as CSV (opens in Excel or Google Sheets). */
export function toCsv(rows: Awaited<ReturnType<typeof buildReport>>["perOrder"]) {
  const head = ["Order", "Placed (UTC)", "Pharmacy", "Zone", "Drop area", "Rider", "Speed", "Payment", "Total (₹)", "Status", "Cancel reason", "Minutes to confirm", "Minutes to pickup", "Minutes on the road", "On time", "First offer", "Cold-chain breach", "Problems", "Rating", "Returned"];
  const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [head, ...rows.map((r) => [r.id, r.placed, r.pharmacy, r.zone, r.area, r.rider, r.speed, r.pay, r.total, r.status, r.cancelReason, r.confirmMin, r.pickupMin, r.rideMin, r.onTime === null ? "" : r.onTime ? "yes" : "no", r.firstOffer, r.coldBreach ? "yes" : "", r.problems, r.stars ?? "", r.returned ? "yes" : ""])].map((r) => r.map(cell).join(",")).join("\n");
}
