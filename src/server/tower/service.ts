import { randomBytes } from "crypto";
import { dbAdd, dbDel, dbGet, dbGetMany, dbList, dbSet, keyOf as keyOfPhone } from "../db";
import { HttpError } from "../http";
import { flagOrder, setOrderStage } from "../orders";
import { loadUserByKey, orderRows, saveUser, updateUser, type UserDoc } from "../user";
import { needsCold, PHARMACIES, pharmacy, product } from "@/lib/data";
import { cancelParcelPatch } from "@/lib/order-change";
import type { Order } from "@/lib/store";
import { byUrgency, CLAIM_MS, coldBreaches, deadlineOf, isLive, problemsFor, stageOf, type Problem } from "./rules";
import { cancelText, creditText, delayText, parcelText, type CustomerMsg, type MsgKind } from "./messages";
import { getSettings, visiblePharmacies, type Settings } from "./settings";
import { can, ROLE_NAME, type Staff } from "./staff";

/**
 * The Order Control Tower's server side. It reads the same order records as the customer app, rider app and review
 * desk, so all four always agree. Its own notes, claims, handovers and the activity log live in the "tower" bucket,
 * one record per key, written with "create only if new", so two people acting at the same moment never overwrite
 * each other's lines. Keys: log:<day>:<time>-<rand> and olog:<order>:<time>-<rand> (the same line, indexed by order),
 * claim:<problem id>, handover:<time>-<rand>, handoverack:<handover key>, closed:<pharmacy id>.
 *
 * Every action is checked here against the person's role, writes a line to the activity log, and changes the
 * customer's order the same way the review desk does today (the customer app picks the change up on its next sync).
 */

type Person = { name: string; phone: string };
type Addr = { id?: string; label?: string; line?: string; lat?: number; lng?: number; pin?: string; receiver?: string };
/** `mmMsg` is the latest message from MedMate to the customer about this order (shown on the order screen and in notices). */
type Ord = Order & {
  failNote?: string; cash?: { amount: number; at: number; by: Person }; cancelledBy?: string; mmMsg?: CustomerMsg;
  otpFails?: number; otpLocked?: boolean; unreachable?: { at: number; calls?: number }; returning?: { at: number; by: string; reason?: string };
  coldCleared?: { at: number; by: string; why: string; decision: "deliver" | "return" };
  sos?: { at: number; by: string; lat?: number; lng?: number; cleared?: boolean }; coldChain?: boolean;
};
const msg = (kind: MsgKind, text: string): CustomerMsg => ({ at: Date.now(), kind, text });

/** MedMate Money every order earns, taken back when it is cancelled (same as the customer app's ORDER_REWARD). */
const ORDER_REWARD = 15;

const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayKey = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10); // India date
const mask = (phone: string) => (phone.length >= 4 ? `••••••${phone.slice(-4)}` : "••••");
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

// ------------------------------------------------------------------ tower records
type Claim = { by: string; name: string; at: number };
type RiderDoc = { name: string; phone: string; onDuty: boolean; since?: number; seen?: number; sos?: { at: number; lat?: number; lng?: number; cleared?: boolean }; deposits?: { at: number; amount: number; by: string }[] };
export type LogLine = { at: number; by: string; name: string; role: string; action: string; orderId?: string; parcel?: number; detail?: string; amount?: number };
/** Things a handover can be tagged with, so leads can find every handover about, say, a cold-chain problem. */
export const HANDOVER_TAGS = { accident: "Accident", theft: "Theft or loss", abuse: "Abuse or harassment", cold: "Cold chain", pharmacy: "Pharmacy problem", riders: "Short of riders", app: "App or system down", payment: "Payment problem", customer: "Difficult customer", other: "Other" } as const;
type Handover = { key: string; at: number; by: string; name: string; text: string; open: number; tags?: string[]; stats?: { delivered: number; onTimePct: number | null; cancelled: number; live: number; needsPerson: number }; ackBy?: string; ackAt?: number };

/** Time-ordered unique key part: sorts by time as text, and never collides between two writers. */
const stamp = () => `${Date.now().toString(36).padStart(9, "0")}-${randomBytes(4).toString("hex")}`;
const fetchAll = async <T>(keys: string[]) => (await Promise.all(keys.map((k) => dbGet<T>("tower", k)))).filter((x): x is Awaited<T> & NonNullable<T> => x != null);

async function log(s: Staff, line: Omit<LogLine, "at" | "by" | "name" | "role">) {
  await writeLog({ id: s.id, name: s.name, role: ROLE_NAME[s.role] }, line);
}

/** Writes one activity line for anyone: staff, a pharmacy, a rider or the system ("who" is shown as written). */
export async function writeLog(who: { id: string; name: string; role: string }, line: Omit<LogLine, "at" | "by" | "name" | "role">) {
  const entry: LogLine = { at: Date.now(), by: who.id, name: who.name, role: who.role, ...line };
  const id = stamp();
  // A key collision is close to impossible; retry once with a new key rather than lose the line.
  if (!(await dbAdd("tower", `log:${dayKey()}:${id}`, entry))) await dbAdd("tower", `log:${dayKey()}:${stamp()}`, entry);
  if (entry.orderId) await dbAdd("tower", `olog:${entry.orderId}:${id}`, entry);
}

/** Today's and yesterday's activity, newest first (at most 400 lines). With an order id, that order's whole history. */
export async function activity(orderId?: string) {
  const keys = orderId
    ? await dbList("tower", `olog:${orderId}:`)
    : [...(await dbList("tower", `log:${dayKey(Date.now() - 864e5)}:`)), ...(await dbList("tower", `log:${dayKey()}:`))];
  return (await fetchAll<LogLine>(keys.sort().reverse().slice(0, 400))).sort((a, b) => b.at - a.at);
}

/** Every activity line between two times (India days, at most 92), newest first, up to 20,000 lines; `more` counts the rest. */
export async function activityRange(from: number, to: number) {
  const days: string[] = [];
  for (let t = from; t < to && days.length < 93; t += 864e5) days.push(dayKey(t));
  if (!days.includes(dayKey(to - 1))) days.push(dayKey(to - 1));
  const keys = (await Promise.all(days.map((d) => dbList("tower", `log:${d}:`)))).flat().sort().reverse();
  const lines = (await dbGetMany<LogLine>("tower", keys)).map((x) => x.value).filter((l) => l.at >= from && l.at < to).sort((a, b) => b.at - a.at);
  return { items: lines.slice(0, 20000), more: Math.max(0, lines.length - 20000) };
}

async function liveClaims(): Promise<Record<string, Claim>> {
  const keys = await dbList("tower", "claim:");
  const out: Record<string, Claim> = {};
  await Promise.all(keys.map(async (k) => {
    const c = await dbGet<Claim>("tower", k);
    if (c && Date.now() - c.at < CLAIM_MS) out[k.slice(6)] = c;
    else if (c) await dbDel("tower", k); // expired: tidy up
  }));
  return out;
}

/** Every handover written between two times (newest first), with who acknowledged it. */
export async function listHandovers(from: number, to: number): Promise<Handover[]> {
  const keys = (await dbList("tower", "handover:")).sort().reverse();
  const docs = await dbGetMany<Omit<Handover, "key">>("tower", keys);
  const acks = new Map((await dbGetMany<{ by: string; at: number }>("tower", keys.map((k) => `handoverack:${k}`))).map((x) => [x.key.slice("handoverack:".length), x.value]));
  return docs.filter((x) => x.value.at >= from && x.value.at < to).map((x) => ({ ...x.value, key: x.key, ackBy: acks.get(x.key)?.by, ackAt: acks.get(x.key)?.at }));
}
async function recentHandovers(n: number): Promise<Handover[]> {
  const keys = (await dbList("tower", "handover:")).sort().reverse().slice(0, n);
  return Promise.all(keys.map(async (key) => {
    const h = (await dbGet<Omit<Handover, "key">>("tower", key))!;
    const ack = await dbGet<{ by: string; at: number }>("tower", `handoverack:${key}`);
    return { ...h, key, ackBy: ack?.by, ackAt: ack?.at };
  }));
}

async function closedToday(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const k of await dbList("tower", "closed:")) { const d = await dbGet<string>("tower", k); if (d === dayKey()) out[k.slice(7)] = d; }
  return out;
}

// ------------------------------------------------------------------ the live picture
type LiveRow = { key: string; phone: string; name: string | null; addr: Addr | null; o: Ord; rxStatus: string | null };

/** Live orders and those that changed today, from the orders table. Customer records are read only for prescription status. */
async function everyOrder(): Promise<LiveRow[]> {
  const rows = await orderRows({ live: true, since: today0() });
  const docs = new Map<string, UserDoc | null>();
  const out: LiveRow[] = [];
  for (const r of rows) {
    const o = r.data as unknown as Ord;
    let rxStatus: string | null = null;
    if (o.rxId) {
      if (!docs.has(r.user_key)) docs.set(r.user_key, await loadUserByKey(r.user_key));
      const rx = docs.get(r.user_key)?.data.rx as { id?: string; status?: string } | null | undefined;
      rxStatus = rx?.id === o.rxId ? (rx.status ?? "pending") : null;
    }
    out.push({ key: r.user_key, phone: r.phone, name: r.cust_name, addr: r.addr as Addr | null, o, rxStatus });
  }
  return out;
}

/** What the tower shows for one order. The customer's number is masked; the delivery code is never sent. */
function view({ key, phone, name, addr, o, rxStatus }: LiveRow, riderLoc: { lat: number; lng: number; at: number } | null) {
  const ph = pharmacy(o.phId);
  return {
    ref: key, id: o.id, at: o.at, phone: mask(phone), name: clip(name, 60) || "Customer",
    address: addr ? { label: addr.label, line: addr.line, lat: addr.lat, lng: addr.lng, pin: addr.pin } : null,
    phId: o.phId, phName: ph.name, via: o.via ? o.via.split(",").map((id) => ({ id, name: pharmacy(id).name })) : [],
    lines: o.lines.map((l) => { const p = product(l.id); return { id: l.id, name: p?.name ?? l.id, qty: l.qty, price: l.price ?? p?.price ?? 0, mrp: p?.mrp, rx: !!p?.rx, ph: l.ph ?? o.phId }; }),
    total: o.total, pay: o.pay, paid: !!o.paid, speed: o.speed, eta: o.eta ?? ph.eta, deadline: deadlineOf(o, ph.eta),
    stage: stageOf(o), stageAt: o.stageAt ?? [o.at], status: o.status, cancelledAt: o.cancelledAt, cancelReason: o.cancelReason, cancelledBy: o.cancelledBy,
    rxPending: !!o.rxPending, rxStatus,
    issue: o.issue ?? null, delayed: !!o.delayed, failNote: o.failNote ?? null, rider: o.rider ?? null, note: o.note ?? null,
    parcels: (o.parcels ?? []).map((p) => ({ n: p.n, stops: p.stops.map((id) => ({ id, name: pharmacy(id).name })), amount: p.amount, rx: p.rx, stage: p.stage, stageAt: p.stageAt, rider: p.rider ?? null, delayed: !!p.delayed, cancelled: !!p.cancelled })),
    cash: o.cash ?? null, walletUsed: o.walletUsed ?? 0, mmMsg: o.mmMsg ?? null, rating: o.rating?.stars ?? null, ret: o.ret ? { status: o.ret.status, reason: o.ret.reason } : null,
    riderLoc,
    coldChain: needsCold(o), cold: (o as { cold?: unknown[] }).cold ?? [], coldHeld: coldBreaches(o as Parameters<typeof coldBreaches>[0]).length > 0, coldCleared: o.coldCleared ?? null, otpLocked: !!o.otpLocked, otpFails: o.otpFails ?? 0, unreachable: o.unreachable ?? null, returning: o.returning ?? null,
    sos: o.sos && !o.sos.cleared ? o.sos : null,
  };
}
export type TowerOrder = ReturnType<typeof view>;

/** Everything the tower screens need in one call: live and today's orders, problems, claims and the numbers strip. */
export async function snapshot(me: Staff, cityId?: string) {
  const now = Date.now(), t0 = today0();
  const settings = await getSettings();
  const vis = visiblePharmacies(settings, me, cityId);
  const mine = (o: Ord) => [o.phId, ...(o.via ? o.via.split(",") : [])].some((id) => !!id && vis.pharmacies.has(id));
  const mineById = (_id: string) => false; // approvals are shown only for orders in view
  const orders: TowerOrder[] = [];
  const problems: (Problem & { ref: string })[] = [];
  const rows = (await everyOrder()).filter((r) => mine(r.o));
  const locs = new Map((await dbGetMany<{ lat: number; lng: number; at: number }>("riderloc", rows.filter((r) => isLive(r.o) && stageOf(r.o) === 2).map((r) => r.o.id))).map((x) => [x.key, x.value]));
  for (const row of rows) {
    const { key, o } = row;
    const liveNow = isLive(o);
    const doneToday = (o.status === "cancelled" && (o.cancelledAt ?? o.at) >= t0) || (stageOf(o) === 3 && (o.stageAt?.[3] ?? 0) >= t0);
    if (!liveNow && !doneToday) continue;
    const loc = liveNow ? locs.get(o.id) ?? null : null;
    orders.push(view(row, loc));
    if (liveNow) problems.push(...problemsFor({ ...o, coldChain: needsCold(o) }, { now, storeEta: pharmacy(o.phId).eta, riderLocAt: loc?.at ?? null, timers: settings.timers }).map((p) => ({ ...p, ref: key })));
  }
  // Pharmacies paused automatically for missing offers (E14), in this person's zones.
  const { closedStores } = await import("../store/service");
  for (const c of await closedStores()) {
    if (!c.paused || !vis.pharmacies.has(c.id)) continue;
    problems.push({ id: `store:${c.id}:storequiet`, orderId: "", rule: "storequiet", code: "E14", level: "amber", title: `${pharmacy(c.id).name} paused: ${c.paused.reason}`, since: c.paused.at, target: { kind: "store", id: c.id }, ref: "" });
  }
  // Riders: duty, cash held against the limit (E15) and an SOS pressed with no trip (E13).
  const { cashHeld } = await import("../fulfil");
  const riderDocs = (await dbGetMany<RiderDoc>("riders", await dbList("riders", ""))).map((x) => x.value);
  const riderList = [];
  for (const d of riderDocs) {
    const cash = await cashHeld(d.phone, d);
    const over = cash > settings.riderCashLimit;
    const onTrip = rows.some((r) => isLive(r.o) && (r.o.rider?.phone === d.phone || (r.o.parcels ?? []).some((p) => p.rider?.phone === d.phone)));
    riderList.push({ name: d.name, phone: d.phone, onDuty: d.onDuty, since: d.since ?? null, seen: d.seen ?? null, cash, over, sos: d.sos && !d.sos.cleared ? d.sos : null, onTrip });
    if (over) problems.push({ id: `rider:${d.phone}:cash`, orderId: "", rule: "cash", code: "E15", level: "amber", title: `${d.name} holds ${"\u20b9"}${cash.toLocaleString("en-IN")} cash (limit ${"\u20b9"}${settings.riderCashLimit.toLocaleString("en-IN")})`, since: now, target: { kind: "rider", id: d.phone }, ref: "" });
    if (d.sos && !d.sos.cleared && !onTrip && now - d.sos.at < 6 * 3600e3) problems.push({ id: `rider:${d.phone}:sos`, orderId: "", rule: "sos", code: "E13", level: "red", title: `${d.name} pressed SOS (not on a trip)`, since: d.sos.at, target: { kind: "rider", id: d.phone }, ref: "" });
  }
  // Requests waiting for a second person (A1), and returns waiting for a decision, in this person's zones.
  const visibleIds = new Set(rows.map((r) => r.o.id));
  const pending = (await approvals(true)).filter((a) => visibleIds.has(a.orderId) || mineById(a.orderId));
  for (const a of pending) problems.push({ id: `${a.orderId}:0:approval:${a.key}`, orderId: a.orderId, rule: "approval", code: "A1", level: "amber", title: `Approval needed: ${KIND_TEXT[a.kind]}${a.amount ? ` ${"\u20b9"}${a.amount}` : ""}, asked by ${a.byName}`, since: a.at, ref: a.ref });
  const { openReturns } = await import("../fulfil");
  const returns = (await openReturns()).filter((r) => mine(r.order as unknown as Ord)).map((r) => ({
    ref: keyOfPhone(r.phone), orderId: r.order.id, phName: pharmacy(String(r.order.phId)).name, total: Number(r.order.total) || 0, pay: r.order.pay, ret: r.order.ret!,
    lines: ((r.order.lines ?? []) as { id: string; qty: number; price?: number }[]).map((l) => ({ id: l.id, name: product(l.id)?.name ?? l.id, qty: l.qty, price: l.price ?? product(l.id)?.price ?? 0 })),
  }));
  problems.sort(byUrgency);
  const { recordProblems } = await import("./reports");
  await recordProblems(problems, now);
  const [claims, closed, handovers] = await Promise.all([liveClaims(), closedToday(), recentHandovers(10)]);
  const { escalations } = await import("./escalation");
  const phOfOrder = new Map(rows.map((r) => [r.o.id, r.o.phId]));
  const esc = await escalations(problems, (id) => !!claims[id], settings, now, (p) => (p.target?.kind === "store" ? p.target.id : p.orderId ? phOfOrder.get(p.orderId) ?? null : null));
  const withEsc = problems.map((p) => ({ ...p, esc: esc[p.id] ?? null }));
  const live = orders.filter((o) => o.status !== "cancelled" && o.stage < 3);
  const delivered = orders.filter((o) => o.stage === 3 && o.status !== "cancelled");
  const onTime = delivered.filter((o) => o.deadline === null || (o.stageAt[3] ?? 0) <= o.deadline).length;
  const riders = new Set(live.flatMap((o) => [o.rider?.phone, ...o.parcels.map((p) => p.rider?.phone)]).filter(Boolean));
  return {
    now, me: { ...me, roleName: ROLE_NAME[me.role], creditLimit: me.role === "support" ? 0 : settings.creditLimit[me.role], canAct: can(me, "act"), canCancel: can(me, "cancel"), canLead: can(me, "handover") },
    orders: orders.sort((a, b) => a.at - b.at), problems: withEsc, claims, escalation: settings.escalation,
    closed,
    handovers,
    city: { id: vis.city.id, name: vis.city.name }, cities: vis.cities.map((c) => ({ id: c.id, name: c.name })),
    zones: vis.city.zones.map((z) => ({ id: z.id, name: z.name, pharmacies: z.pharmacies })),
    timers: settings.timers, riderCashLimit: settings.riderCashLimit, approvalRules: settings.approvals,
    pharmacies: PHARMACIES.filter((p) => vis.pharmacies.has(p.id)).map((p) => ({ id: p.id, name: p.name, area: p.area, open: p.open, hours: (p as { hours?: string }).hours ?? "", lat: p.lat, lng: p.lng, initials: p.initials })),
    riders: riderList, approvals: pending, returns, refundAbove: settings.approvals.refundAbove,
    chatsWaiting: (await dbGetMany<{ status: string }>("chats", await dbList("chats", "t:"))).filter((x) => x.value.status === "waiting").length,
    stats: {
      live: live.length, red: problems.filter((p) => p.level === "red").length, amber: problems.filter((p) => p.level === "amber").length,
      late: problems.filter((p) => p.rule === "late" && p.level === "red").length, ridersOut: riders.size,
      deliveredToday: delivered.length, onTimePct: delivered.length ? Math.round((onTime / delivered.length) * 100) : null,
      cancelledToday: orders.filter((o) => o.status === "cancelled").length,
      escalated: Object.values(esc).filter((e) => e.level > 0).length, toManager: Object.values(esc).filter((e) => e.level === 2).length,
      // Share of live orders with an open problem (pharmacy and rider problems have no order, so they are not counted).
      needsPerson: live.length ? Math.round((live.filter((o) => problems.some((p) => p.level !== "grey" && p.orderId === o.id)).length / live.length) * 100) : 0,
    },
  };
}

// ------------------------------------------------------------------ second-person approvals (spec item 12)
/**
 * Some actions need a second person (spec: refunds above the threshold, every hand-marked delivery, and a credit above
 * the asker's own limit). The first person's action becomes a request; a different shift lead or city manager
 * approves (the action then runs, in their name) or declines it with a note. One record per request, and the decision
 * is written with "create only if new", so two people deciding at once can't both win.
 */
export type ApprovalKind = "hand_delivered" | "credit" | "refund";
export type Approval = {
  key: string; at: number; by: string; byName: string; kind: ApprovalKind; ref: string; orderId: string; parcel?: number;
  amount?: number; reason: string; extra?: { decision?: string; pickup?: boolean; note?: string };
  status: "pending" | "approved" | "declined"; decidedBy?: string; decidedAt?: number; note?: string;
};
const KIND_TEXT: Record<ApprovalKind, string> = { hand_delivered: "Mark delivered by hand", credit: "Goodwill credit", refund: "Refund" };

async function requestApproval(s: Staff, a: Omit<Approval, "key" | "at" | "by" | "byName" | "status">) {
  const key = `approval:${stamp()}`;
  await dbAdd("tower", key, { ...a, at: Date.now(), by: s.id, byName: s.name, status: "pending" });
  await log(s, { action: "approval_asked", orderId: a.orderId, parcel: a.parcel, amount: a.amount, detail: `${KIND_TEXT[a.kind]}${a.amount ? ` ${"\u20b9"}${a.amount}` : ""} needs a second person: ${a.reason}` });
  return { pending: true, message: "Sent for approval. A shift lead or city manager will check it." };
}

/** Requests from the last 7 days with their decision, newest first. */
export async function approvals(onlyPending = false): Promise<Approval[]> {
  const since = (Date.now() - 7 * 864e5).toString(36).padStart(9, "0");
  const keys = (await dbList("tower", "approval:")).filter((k) => k.slice(9) >= since);
  const recs = await dbGetMany<Omit<Approval, "key">>("tower", keys);
  const done = new Map((await dbGetMany<{ status: "approved" | "declined"; by: string; at: number; note?: string }>("tower", keys.map((k) => `approvalx:${k}`))).map((x) => [x.key.slice(10), x.value]));
  const out = recs.map(({ key, value }) => { const d = done.get(key); return { ...value, key, ...(d ? { status: d.status, decidedBy: d.by, decidedAt: d.at, note: d.note } : {}) } as Approval; });
  return out.filter((a) => !onlyPending || a.status === "pending").sort((a, b) => b.at - a.at);
}

async function doHandDelivered(s: Staff, ref: string, orderId: string, parcel: number | undefined, proof: string) {
  const { u } = await orderOf(ref, orderId, s);
  await setOrderStage({ phone: u.phone, orderId, stage: 3, parcel });
  await log(s, { action: "advance", orderId, parcel, detail: `Marked delivered by hand: ${proof}` });
}
async function doCredit(s: Staff, ref: string, orderId: string, amount: number, reason: string) {
  const { u, o, orders } = await orderOf(ref, orderId, s);
  u.data.wallet = (typeof u.data.wallet === "number" ? u.data.wallet : 0) + amount;
  await saveOrder(u, orders, { ...o, mmMsg: msg("credit", creditText(reason, amount)) });
  await log(s, { action: "credit", orderId, amount, detail: `${"\u20b9"}${amount} MedMate Money: ${reason}` });
}
async function doReturn(s: Staff, ref: string, orderId: string, d: { decision: "approve" | "decline" | "replaced"; amount?: number; pickup?: boolean; note?: string }) {
  const { u } = await orderOf(ref, orderId, s);
  const { decideReturn } = await import("../fulfil");
  const o = await decideReturn({ phone: u.phone, orderId, ...d });
  const r = (o as { ret?: { amount?: number; status?: string } }).ret;
  await log(s, { action: "return_decision", orderId, amount: r?.amount, detail: d.decision === "decline" ? `Return declined: ${d.note}` : d.decision === "replaced" ? "Replacement handed over" : r?.status === "refunded" ? `Refunded ${"\u20b9"}${r.amount}${d.pickup ? " · rider pickup" : ""}` : `Replacement approved${d.pickup ? " · rider pickup" : ""}` });
}

/** A different lead or manager decides a request; approving runs the action in the approver's name. */
async function decideApproval(s: Staff, key: string, approve: boolean, note: string) {
  if (!can(s, "cancel")) throw new HttpError(403, "Only a shift lead or city manager approves");
  const a = (await approvals()).find((x) => x.key === key);
  if (!a) throw new HttpError(404, "Request not found");
  if (a.status !== "pending") throw new HttpError(409, `Already ${a.status} by ${a.decidedBy}`);
  if (a.by === s.id) throw new HttpError(403, "A second person must decide this, not the one who asked");
  if (!approve && !note) throw new HttpError(400, "Say why you're declining");
  if (approve && a.kind === "credit") {
    const limit = s.role === "support" ? 0 : (await getSettings()).creditLimit[s.role];
    if ((a.amount ?? 0) > limit) throw new HttpError(403, `This credit is above your limit too (${"\u20b9"}${limit}). A city manager must approve.`);
  }
  if (!(await dbAdd("tower", `approvalx:${key}`, { status: approve ? "approved" : "declined", by: s.name, at: Date.now(), note: note || undefined }))) throw new HttpError(409, "Someone else decided this a moment ago");
  if (approve) {
    if (a.kind === "hand_delivered") await doHandDelivered(s, a.ref, a.orderId, a.parcel, `${a.reason} (asked by ${a.byName})`);
    else if (a.kind === "credit") await doCredit(s, a.ref, a.orderId, a.amount ?? 0, a.reason);
    else await doReturn(s, a.ref, a.orderId, { decision: "approve", amount: a.amount, pickup: a.extra?.pickup, note: a.extra?.note });
  }
  await log(s, { action: approve ? "approval_given" : "approval_declined", orderId: a.orderId, amount: a.amount, detail: `${KIND_TEXT[a.kind]} asked by ${a.byName}${note ? `: ${note}` : ""}` });
}

// ------------------------------------------------------------------ actions
export type ActBody = Record<string, unknown>;

/** Can this person act on an order? Only if one of its pharmacies is in a city and zone they work. */
async function assertScope(s: Staff, o: Ord, settings?: Settings) {
  const st = settings ?? (await getSettings());
  const ids = [o.phId, ...(o.via ? o.via.split(",") : [])].filter(Boolean) as string[];
  const cities = st.scopes[s.id]?.city ? [st.scopes[s.id].city] : st.cities.map((c) => c.id);
  if (!cities.some((c) => ids.some((id) => visiblePharmacies(st, s, c).pharmacies.has(id)))) throw new HttpError(403, "This order is outside the zones you work");
}

async function orderOf(ref: string, orderId: string, s?: Staff) {
  const u = /^[0-9a-f]{32}$/.test(ref) ? await loadUserByKey(ref) : null;
  const orders = (Array.isArray(u?.data.orders) ? u!.data.orders : []) as Ord[];
  const o = orders.find((x) => x.id === orderId);
  if (!u || !o) throw new HttpError(404, "Order not found");
  if (s) await assertScope(s, o);
  return { u, o, orders };
}
async function saveOrder(u: UserDoc, orders: Ord[], next: Ord) {
  const prev = orders.find((x) => x.id === next.id);
  u.data.orders = orders.map((x) => (x.id === next.id ? next : x));
  u.rev += 1; u.updatedAt = Date.now();
  await saveUser(u);
  // A new message from MedMate on the order also goes to the customer's phone (notify.ts).
  if (next.mmMsg && next.mmMsg.at !== prev?.mmMsg?.at) { const { notify } = await import("../notify"); await notify(u.phone, `MedMate, order ${next.id}: ${next.mmMsg.text}`, "update", next.id); }
}
const riderOf = (v: unknown): Person | undefined => {
  const r = v as { name?: unknown; phone?: unknown } | undefined;
  const name = clip(r?.name, 60), phone = typeof r?.phone === "string" ? r.phone.replace(/\D/g, "").slice(-10) : "";
  if (!name && !phone) return undefined;
  if (!name || !/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, "Enter the rider's name and 10-digit mobile number");
  return { name, phone };
};
const needReason = (b: ActBody, what = "Choose a reason") => { const r = clip(b.reason, 200); if (!r) throw new HttpError(400, what); return r; };

/** Carries out one staff action. Returns anything the screen needs back (only `reveal` returns data). */
export async function act(s: Staff, b: ActBody): Promise<Record<string, unknown>> {
  const action = clip(b.action, 30);
  const ref = clip(b.ref, 32), orderId = clip(b.orderId, 24);
  const parcel = typeof b.parcel === "number" ? b.parcel : undefined;
  const actor = () => { if (!can(s, "act")) throw new HttpError(403, "Your role can view orders but not change them"); };

  switch (action) {
    case "claim":
    case "release": {
      actor();
      const id = clip(b.problemId, 80);
      if (!id) throw new HttpError(400, "problemId is required");
      const key = `claim:${id}`;
      const c = await dbGet<Claim>("tower", key);
      const fresh = c && Date.now() - c.at < CLAIM_MS;
      if (action === "claim") {
        if (fresh && c.by !== s.id) throw new HttpError(409, `${c.name} is already working on this`);
        const mine = { by: s.id, name: s.name, at: Date.now() };
        if (fresh || c) await dbSet("tower", key, mine); // renewing my own claim, or taking over an expired one
        else if (!(await dbAdd("tower", key, mine))) {
          // Someone claimed it between our read and our write.
          const other = await dbGet<Claim>("tower", key);
          if (other && other.by !== s.id) throw new HttpError(409, `${other.name} is already working on this`);
        }
      } else {
        if (fresh && c.by !== s.id && !can(s, "handover")) throw new HttpError(403, "Only the person who claimed it or a shift lead can release it");
        await dbDel("tower", key);
      }
      await log(s, { action, orderId: id.split(":")[0], detail: id.split(":")[2] });
      return {};
    }
    case "note": {
      actor();
      const text = clip(b.text, 500);
      if (!orderId || !text) throw new HttpError(400, "Write the note first");
      await orderOf(ref, orderId, s); // only on orders in the zones this person works
      await log(s, { action: "note", orderId, detail: text });
      return {};
    }
    case "reveal": {
      if (!can(s, "revealPhone")) throw new HttpError(403, "Not allowed");
      const { u } = await orderOf(ref, orderId, s);
      const why = needReason(b, "Say why you need the number");
      await log(s, { action: "reveal", orderId, detail: `Viewed customer number: ${why}` });
      return { phone: u.phone };
    }
    case "advance": {
      // Stands in for the pharmacy and rider apps until they are live, exactly as the review desk does today.
      actor();
      const stage = Number(b.stage);
      if (![1, 2, 3].includes(stage)) throw new HttpError(400, "stage must be 1, 2 or 3");
      if (stage === 3 && !can(s, "cancel")) throw new HttpError(403, "Only a shift lead marks an order delivered by hand (the rider app does it with the delivery code)");
      if (stage === 3) {
        const proof = needReason(b, "Say how you confirmed it was delivered (call with the customer, photo…)");
        await orderOf(ref, orderId, s);
        if ((await getSettings()).approvals.handDelivered) return requestApproval(s, { kind: "hand_delivered", ref, orderId, parcel, reason: proof });
        await doHandDelivered(s, ref, orderId, parcel, proof);
        return {};
      }
      const { u } = await orderOf(ref, orderId, s);
      const rider = riderOf(b.rider);
      await setOrderStage({ phone: u.phone, orderId, stage, parcel, rider });
      await log(s, { action: "advance", orderId, parcel, detail: ["", "Confirmed for the pharmacy, packing", "Picked up, out for delivery", "Marked delivered by hand"][stage] + (rider ? ` · rider ${rider.name}` : "") });
      return {};
    }
    case "flag": {
      actor();
      const flag = (["item", "pharmacy", "delay", "rider"] as const).find((f) => f === b.flag);
      if (!flag) throw new HttpError(400, "Unknown problem type");
      const { u, o } = await orderOf(ref, orderId, s);
      const rider = riderOf(b.rider);
      if (flag === "rider" && !rider) throw new HttpError(400, "Enter the new rider's name and number");
      const reason = flag === "delay" ? needReason(b, "Choose why it is late") : clip(b.reason, 200);
      await flagOrder({ phone: u.phone, orderId, flag, itemId: clip(b.itemId, 40) || undefined, parcel, rider });
      if (flag === "delay") { const x = await orderOf(ref, orderId, s); await saveOrder(x.u, x.orders, { ...x.o, mmMsg: msg("delay", delayText(reason)) }); }
      const what = { item: `Item short: ${product(clip(b.itemId, 40))?.name ?? b.itemId}`, pharmacy: `Asked customer to choose another pharmacy (${pharmacy(o.phId).name} not responding)`, delay: `Delay shown to customer: ${reason}`, rider: `Rider changed to ${rider?.name}` }[flag];
      await log(s, { action: "flag", orderId, parcel, detail: what });
      return {};
    }
    case "cancel_parcel": {
      if (!can(s, "cancel")) throw new HttpError(403, "Only a shift lead or city manager can cancel");
      const reason = needReason(b);
      const { u, o, orders } = await orderOf(ref, orderId, s);
      const p = o.parcels?.find((x) => x.n === parcel);
      if (!p || p.cancelled) throw new HttpError(404, "Parcel not found");
      if (p.stage >= 3) throw new HttpError(409, "That parcel is already delivered");
      if (o.parcels!.filter((x) => !x.cancelled).length < 2) throw new HttpError(409, "This is the last parcel: cancel the whole order instead");
      const patch = cancelParcelPatch(o, p.n);
      u.data.wallet = Math.max(0, (typeof u.data.wallet === "number" ? u.data.wallet : 0) + (o.walletUsed ?? 0) - (patch.walletUsed ?? 0));
      const shops = p.stops.map((id) => pharmacy(id).name).join(" + ");
      await saveOrder(u, orders, { ...o, ...patch, mmMsg: msg("parcel", parcelText(p.n, shops, true)) });
      await log(s, { action: "cancel_parcel", orderId, parcel, detail: reason });
      return {};
    }
    case "cancel_order": {
      if (!can(s, "cancel")) throw new HttpError(403, "Only a shift lead or city manager can cancel");
      const reason = needReason(b);
      const { u, o, orders } = await orderOf(ref, orderId, s);
      if (o.status === "cancelled") throw new HttpError(409, "Already cancelled");
      if (stageOf(o) >= 3 || o.parcels?.some((x) => !x.cancelled && x.stage >= 3)) throw new HttpError(409, "Part of this order is already delivered. Use a return instead.");
      // Same money rule as a customer cancel: MedMate Money used comes back, the order's reward is taken back.
      u.data.wallet = Math.max(0, (typeof u.data.wallet === "number" ? u.data.wallet : 0) + (o.walletUsed ?? 0) - ORDER_REWARD);
      const text = cancelText(reason, { total: o.total, walletBack: o.walletUsed ?? 0, prepaid: !!o.paid && !o.paid.sample });
      await saveOrder(u, orders, { ...o, status: "cancelled", cancelledAt: Date.now(), cancelledBy: "medmate", cancelReason: reason, rxPending: undefined, issue: undefined, mmMsg: msg("cancel", text) });
      await log(s, { action: "cancel_order", orderId, detail: reason });
      return {};
    }
    case "credit": {
      actor();
      const amount = Math.round(Number(b.amount));
      const limit = s.role === "support" ? 0 : (await getSettings()).creditLimit[s.role];
      if (!Number.isFinite(amount) || amount < 1) throw new HttpError(400, "Enter an amount in whole rupees");
      const reason = needReason(b);
      if (amount > 5000) throw new HttpError(400, "Credits above ₹5,000 go through Finance");
      await orderOf(ref, orderId, s);
      // Above your own limit, the credit becomes a request for a second person (spec: maker-checker).
      if (amount > limit) return requestApproval(s, { kind: "credit", ref, orderId, amount, reason });
      await doCredit(s, ref, orderId, amount, reason);
      return {};
    }
    case "return_decide": {
      actor();
      const decision = (["approve", "decline", "replaced"] as const).find((x) => x === b.decision);
      if (!decision) throw new HttpError(400, "Choose approve, decline or replaced");
      const note = clip(b.note, 300);
      const amount = typeof b.amount === "number" ? Math.round(b.amount) : undefined;
      const { o } = await orderOf(ref, orderId, s);
      const ret = (o as { ret?: { want?: string; status?: string; items?: { id: string; qty: number }[] } }).ret;
      if (!ret) throw new HttpError(404, "No return on this order");
      const due = (ret.items ?? []).reduce((t, it) => t + ((o.lines.find((l) => l.id === it.id)?.price ?? 0) * it.qty), 0);
      const refund = decision === "approve" && ret.want === "refund" ? Math.min(Number(o.total) || 0, amount ?? due) : 0;
      // A refund above the threshold needs a second person (spec item 12).
      if (refund > (await getSettings()).approvals.refundAbove) return requestApproval(s, { kind: "refund", ref, orderId, amount: refund, reason: note || "Return approved", extra: { pickup: b.pickup === true, note } });
      await doReturn(s, ref, orderId, { decision, amount: refund || amount, pickup: b.pickup === true, note: note || undefined });
      return {};
    }
    case "approve":
    case "decline_approval": {
      await decideApproval(s, clip(b.key, 40), action === "approve", clip(b.note, 300));
      return {};
    }
    case "call": {
      // A masked call through the cloud phone: MedMate's number rings this person, then connects them (spec item 8).
      if (!can(s, "revealPhone")) throw new HttpError(403, "Not allowed");
      const to = (["customer", "rider", "pharmacy"] as const).find((x) => x === b.to);
      if (!to) throw new HttpError(400, "Choose who to call");
      const { u, o } = await orderOf(ref, orderId, s);
      const g = parcel ? o.parcels?.find((x) => x.n === parcel) : undefined;
      const phId = g?.stops[0] ?? o.phId;
      const phones = (() => { try { return JSON.parse(process.env.PHARMACY_PHONES ?? "{}") as Record<string, string>; } catch { return {}; } })();
      const number = to === "customer" ? u.phone : to === "rider" ? (g?.rider ?? o.rider)?.phone ?? "" : phones[phId] ?? "";
      const { connectCall } = await import("../phone");
      const { staffPhone } = await import("./staff");
      const r = await connectCall(staffPhone(s.id), number, `${orderId}:${to}`);
      const who = to === "pharmacy" ? pharmacy(phId).name : to === "rider" ? (g?.rider ?? o.rider)?.name ?? "the rider" : "the customer";
      await log(s, { action: "call", orderId, parcel, detail: r.test ? `Test mode: would call ${who} (no phone provider set up)` : `Masked call to ${who}` });
      return { test: r.test };
    }
    case "printed": {
      // The fallback sheet carries customer names and areas on paper: record who printed it and when.
      await log(s, { action: "printed", detail: `Printed the fallback sheet (${clip(b.count, 6) || "?"} live orders)` });
      return {};
    }
    case "unlock_otp": {
      actor();
      const why = needReason(b, "Say how you checked who is at the door");
      const { u, o, orders } = await orderOf(ref, orderId, s);
      if (!o.otpLocked) throw new HttpError(409, "The delivery code isn't locked");
      await saveOrder(u, orders, { ...o, otpLocked: undefined, otpFails: 0 });
      await log(s, { action: "unlock_otp", orderId, detail: `Delivery code unlocked: ${why}` });
      return {};
    }
    case "cold_decision": {
      // After an out-of-range reading the rider holds the sealed parcel. The pharmacist decides; the tower records it.
      actor();
      const why = needReason(b, "Name the pharmacist you spoke to and what they said");
      const decision: "deliver" | "return" | null = b.decision === "deliver" ? "deliver" : b.decision === "return" ? "return" : null;
      if (!decision) throw new HttpError(400, "Choose deliver or take back");
      const { u, o, orders } = await orderOf(ref, orderId, s);
      const hot = coldBreaches(o as Parameters<typeof coldBreaches>[0]);
      if (!hot.length) throw new HttpError(409, "No cold-chain reading is waiting for a decision");
      const at = Date.now();
      const cleared = { at, by: s.name, why, decision };
      const next: Ord = decision === "return" && stageOf(o) === 2 && !o.returning
        ? { ...o, coldCleared: cleared, returning: { at, by: s.name, reason: "Cold-chain temperature out of range" }, mmMsg: msg("return", "Your medicine got too warm or too cold on the way, so we are not handing it over. It is going back to the pharmacy and you won't be charged. We'll call you to send a fresh one.") }
        : { ...o, coldCleared: cleared };
      await saveOrder(u, orders, next);
      await log(s, { action: "cold_decision", orderId, detail: `Cold-chain ${hot[hot.length - 1].temp}°C: ${decision === "deliver" ? "cleared to hand over" : "taking it back"} (${why})` });
      return {};
    }
    case "approve_return": {
      actor();
      const { u, o, orders } = await orderOf(ref, orderId, s);
      if (!o.unreachable || o.returning) throw new HttpError(409, "The rider hasn't reported the customer unreachable");
      const text = "We couldn't reach you, so your parcel is going back to the pharmacy. You won't be charged. Call us to rebook.";
      await saveOrder(u, orders, { ...o, returning: { at: Date.now(), by: s.name }, mmMsg: msg("return", text) });
      await log(s, { action: "approve_return", orderId, detail: "Approved taking the sealed parcel back to the pharmacy" });
      return {};
    }
    case "clear_sos": {
      actor();
      const why = needReason(b, "Say what happened (for example: spoke to the rider, safe)");
      let phone = clip(b.phone, 10);
      if (orderId) {
        const { u, o, orders } = await orderOf(ref, orderId, s);
        phone = phone || o.rider?.phone || "";
        if (o.sos) await saveOrder(u, orders, { ...o, sos: { ...o.sos, cleared: true } });
      }
      if (phone) {
        const d = await dbGet<RiderDoc>("riders", phone);
        if (d?.sos) await dbSet("riders", phone, { ...d, sos: { ...d.sos, cleared: true } });
        // The same SOS was put on every trip the rider was on: close it there too.
        for (const r of await orderRows({ live: true })) {
          const x = r.data as unknown as Ord;
          if (x.id === orderId || !x.sos || x.sos.cleared || x.rider?.phone !== phone) continue;
          await updateUser(r.user_key, (u) => { u.data.orders = ((u.data.orders ?? []) as Ord[]).map((y) => (y.id === x.id && y.sos ? { ...y, sos: { ...y.sos, cleared: true } } : y)); });
        }
      }
      await log(s, { action: "clear_sos", orderId: orderId || undefined, detail: `SOS closed: ${why}` });
      return {};
    }
    case "cash_deposit": {
      actor();
      const phone = clip(b.phone, 10);
      const amount = Math.round(Number(b.amount));
      const d = await dbGet<RiderDoc>("riders", phone);
      if (!d) throw new HttpError(404, "Rider not found");
      const { cashHeld } = await import("../fulfil");
      const held = await cashHeld(phone, d);
      if (!Number.isFinite(amount) || amount < 1 || amount > held) throw new HttpError(400, `Enter an amount from ${"\u20b9"}1 to ${"\u20b9"}${held}`);
      await dbSet("riders", phone, { ...d, deposits: [...(d.deposits ?? []), { at: Date.now(), amount, by: s.name }].slice(-200) });
      await log(s, { action: "cash_deposit", detail: `${d.name} handed in ${"\u20b9"}${amount} cash` });
      return {};
    }
    case "close_store": {
      if (!can(s, "closeStore")) throw new HttpError(403, "Only a shift lead or city manager can do this");
      const phId = clip(b.phId, 8);
      if (!PHARMACIES.some((p) => p.id === phId)) throw new HttpError(404, "Pharmacy not found");
      if (b.closed === true) await dbSet("tower", `closed:${phId}`, dayKey()); else await dbDel("tower", `closed:${phId}`);
      await log(s, { action: "close_store", detail: `${pharmacy(phId).name} ${b.closed === true ? "marked closed for today" : "reopened"}` });
      return {};
    }
    case "handover": {
      if (!can(s, "handover")) throw new HttpError(403, "Only a shift lead or city manager writes the handover");
      const text = clip(b.text, 2000);
      if (!text) throw new HttpError(400, "Write the handover first");
      const tags = Array.isArray(b.tags) ? [...new Set(b.tags.filter((t): t is string => typeof t === "string" && t in HANDOVER_TAGS))] : [];
      const st = (b.stats ?? {}) as Record<string, unknown>;
      const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
      const stats = { delivered: n(st.delivered), onTimePct: st.onTimePct === null || st.onTimePct === undefined ? null : Math.min(100, n(st.onTimePct)), cancelled: n(st.cancelled), live: n(st.live), needsPerson: Math.min(100, n(st.needsPerson)) };
      await dbAdd("tower", `handover:${stamp()}`, { at: Date.now(), by: s.id, name: s.name, text, open: n(b.open), tags, stats });
      await log(s, { action: "handover", detail: "Shift handover written" });
      return {};
    }
    case "handover_ack": {
      if (!can(s, "handover")) throw new HttpError(403, "Only a shift lead or city manager can acknowledge");
      const key = clip(b.key, 40);
      const h = key.startsWith("handover:") ? await dbGet<Omit<Handover, "key">>("tower", key) : null;
      if (!h) throw new HttpError(404, "Handover not found");
      if (h.by === s.id) throw new HttpError(409, "The incoming lead acknowledges, not the person who wrote it");
      // Created only once, so two leads acknowledging at the same moment can't both succeed.
      if (!(await dbAdd("tower", `handoverack:${key}`, { by: s.name, at: Date.now() }))) throw new HttpError(409, "Already acknowledged");
      await log(s, { action: "handover_ack", detail: `Acknowledged ${h.name}'s handover` });
      return {};
    }
    default:
      throw new HttpError(400, "Unknown action");
  }
}

/** For other tower modules (settings, approvals, reports) to write to the same activity log. */
export const logAction = log;
