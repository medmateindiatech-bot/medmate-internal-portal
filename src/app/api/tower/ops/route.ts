import { handle, HttpError, json, readJson } from "@/server/http";
import { PHARMACIES, pharmacy, product } from "@/lib/data";
import { addNote, CASE_KINDS, CASE_SOURCES, listCases, listRefunds, markRefund, openCase, reconciliation, resolveCase, ruleCheck, type Case } from "@/server/cases";
import { dispatchBoard, openToAll } from "@/server/dispatch";
import { applyEta, appliedEta, learnedEta, PARTS } from "@/server/eta";
import { FLAG_NAMES, fraudFlags, reviewFlag } from "@/server/fraud";
import { channel, outbox, resend } from "@/server/notify";
import { earnings, markPayout, partner, partnerAlerts, pharmacyActivity, riderRecords, saveRider, savePartner, setRiderStatus } from "@/server/partners";
import { businessCards, promotedNow, subOf, syncStores } from "@/server/business";
import { importStock, setOut, stockOf } from "@/server/stock";
import { HANDOVER_TAGS, listHandovers, logAction } from "@/server/tower/service";
import { orderRows } from "@/server/user";
import { problemHistory } from "@/server/tower/reports";
import { getSettings, setRain, visiblePharmacies } from "@/server/tower/settings";
import { requireStaff, type Staff } from "@/server/tower/staff";

/**
 * Tier 2 screens of the control tower: Dispatch, Delivery times, Stock, Cases, Messages, Payments, Pharmacy partners,
 * Rider records and Fraud checks. Support can look at everything and change nothing; desk agents work dispatch, stock,
 * cases and messages but not money, partner records or fraud. Every change is in the activity log.
 */
const day = (s: string | null, end: boolean, fallback: number) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00+05:30`) + (end ? 864e5 : 0) : fallback);
const mask = (p: string) => "••••••" + p.slice(-4);
const money = (me: Staff) => { if (me.role === "agent") throw new HttpError(403, "Payments, partner records and fraud checks are for shift leads, city managers and support"); };
const acts = (me: Staff) => { if (me.role === "support") throw new HttpError(403, "Support is view only"); };
const caseView = (c: Case) => ({ ...c, phone: mask(c.phone), ref: c.ref, kindName: CASE_KINDS[c.kind], sourceName: CASE_SOURCES[c.source] });

export const GET = handle(async (req) => {
  const me = await requireStaff();
  await syncStores(); // pharmacies made live in the tower join the built-in list (stock, delivery times, partners)
  const q = new URL(req.url).searchParams;
  const view = q.get("view");
  const to = day(q.get("to"), true, Date.now());
  const from = day(q.get("from"), false, to - 7 * 864e5);
  const s = await getSettings();

  if (view === "dispatch") return json({ ...(await dispatchBoard()), ops: s.ops });
  if (view === "eta") {
    const applied = await appliedEta();
    return json({ stats: await learnedEta(), parts: PARTS.map(([k, label]) => ({ k, label })), applied, base: PHARMACIES.map((p) => ({ id: p.id, name: p.name, eta: p.eta })), rain: s.ops.rain, rainExtraMin: s.ops.rainExtraMin });
  }
  if (view === "stock") {
    const ph = q.get("ph") ?? "";
    const all = [];
    for (const p of PHARMACIES) all.push({ id: p.id, name: p.name, out: Object.keys((await stockOf(p.id)).out).length, onDashboard: s.dashboardStores.includes(p.id) });
    const one = PHARMACIES.some((p) => p.id === ph) ? await stockOf(ph) : null;
    const find = (q.get("q") ?? "").trim().toLowerCase();
    return json({
      pharmacies: all,
      out: one ? Object.entries(one.out).map(([id, e]) => ({ id, name: product(id)?.name ?? id, ...e })).sort((a, b) => b.at - a.at) : [],
      importedAt: one?.importedAt ?? null,
      found: one && find.length >= 2 ? (await import("@/lib/data")).PRODUCTS.filter((p) => p.name.toLowerCase().includes(find) || p.comp.toLowerCase().includes(find)).slice(0, 12).map((p) => ({ id: p.id, name: p.name, out: !!one.out[p.id] })) : [],
    });
  }
  if (view === "cases") {
    // Every case opened in the period plus every case still open, with the order's pharmacy, rider and customer and the refund's payment state.
    const since = q.get("from") ? from : Date.now() - 60 * 864e5;
    const items = (await listCases({ status: q.get("status") ?? undefined })).filter((c) => c.status === "open" || (c.at >= since && c.at < to));
    const ids = new Set(items.map((c) => c.orderId).filter(Boolean));
    const oldest = Math.min(Date.now(), ...items.map((c) => c.at)) - 30 * 864e5;
    const orders = new Map((await orderRows({ placedSince: oldest })).filter((r) => ids.has(r.id)).map((r) => [r.id, r]));
    const refunds = new Map((await listRefunds({})).map((r) => [r.id, r]));
    return json({
      items: items.map((c) => {
        const o = c.orderId ? orders.get(c.orderId) : undefined, od = (o?.data ?? {}) as { total?: number; rider?: { name?: string }; pay?: string };
        const rf = c.resolution?.refundId ? refunds.get(c.resolution.refundId) : undefined;
        return {
          ...caseView(c), last4: c.phone.slice(-4), customer: o?.cust_name ?? null, pharmacy: o?.ph_id ? pharmacy(o.ph_id).name : null, rider: od.rider?.name ?? null,
          orderTotal: typeof od.total === "number" ? od.total : null, orderPay: od.pay ?? null, refundStatus: rf?.status ?? null, refundUtr: rf?.utr ? "yes" : null,
          lastNoteAt: c.notes.length ? c.notes[c.notes.length - 1].at : null,
        };
      }),
      kinds: CASE_KINDS, sources: CASE_SOURCES, caseHours: s.ops.caseHours, autoRefundUpTo: s.ops.autoRefundUpTo,
    });
  }
  if (view === "returns") {
    // Every return reported in the period, plus any still waiting, with the order, pharmacy, riders and outcome.
    type Ret = { id: string; at: number; items: { id: string; qty: number }[]; reason: string; note?: string; want: string; status: string; amount?: number; refundTo?: string; pickup?: boolean; pickedAt?: number; pickedBy?: { name?: string }; decidedAt?: number; decision?: string };
    type O = { id: string; at: number; phId?: string; total?: number; pay?: string; stageAt?: number[]; rider?: { name?: string }; lines?: { id: string; qty: number; price?: number }[]; ret?: Ret };
    const rows = (await orderRows({ placedSince: from - 7 * 864e5, live: true })).filter((r) => (r.data as O).ret);
    const items = rows.map((r) => ({ r, o: r.data as O })).filter(({ o }) => (o.ret!.at >= from && o.ret!.at < to) || o.ret!.status === "reported" || o.ret!.status === "replacing").map(({ r, o }) => {
      const t = o.ret!;
      const price = (id: string) => o.lines?.find((l) => l.id === id)?.price ?? product(id)?.price ?? 0;
      const delivered = o.stageAt?.[3] ?? null;
      return {
        id: t.id, orderId: o.id, at: t.at, reason: t.reason, want: t.want, status: t.status, note: t.note ?? "", decision: t.decision ?? "",
        items: t.items.map((it) => `${it.qty} × ${product(it.id)?.name ?? it.id}`), qty: t.items.reduce((n, it) => n + it.qty, 0), value: t.items.reduce((n, it) => n + price(it.id) * it.qty, 0),
        amount: t.amount ?? null, refundTo: t.refundTo ?? null, pickup: !!t.pickup, pickedAt: t.pickedAt ?? null, pickedBy: t.pickedBy?.name ?? null, decidedAt: t.decidedAt ?? null,
        pharmacy: o.phId ? pharmacy(o.phId).name : "", rider: o.rider?.name ?? null, customer: r.cust_name ?? "", phone: mask(r.phone), last4: r.phone.slice(-4),
        pay: o.pay ?? "", orderTotal: Number(o.total) || 0, deliveredAt: delivered, afterHours: delivered ? Math.round(((t.at - delivered) / 3600e3) * 10) / 10 : null,
      };
    }).sort((x, y) => y.at - x.at);
    return json({ items, from, to });
  }
  if (view === "problems") {
    if (to - from > 92 * 864e5) throw new HttpError(400, "Choose up to 92 days");
    // Only problems in the pharmacies this person works (desk agents and support see their zones).
    const vis = visiblePharmacies(s, me, q.get("city") ?? undefined).pharmacies;
    const phOf = new Map((await orderRows({ placedSince: from - 3 * 864e5 })).map((r) => [r.id, String((r.data as { phId?: string }).phId ?? r.ph_id ?? "")]));
    const items = (await problemHistory(from, to)).filter((p) => (p.orderId ? vis.has(phOf.get(p.orderId) ?? "") : p.id.startsWith("store:") ? vis.has(p.id.split(":")[1]) : true))
      .map((p) => ({ ...p, phId: p.orderId ? phOf.get(p.orderId) ?? null : p.id.startsWith("store:") ? p.id.split(":")[1] : null }));
    return json({ items, pharmacies: PHARMACIES.filter((x) => vis.has(x.id)).map((x) => ({ id: x.id, name: x.name })) });
  }
  if (view === "handovers") return json({ items: await listHandovers(from, to), tags: HANDOVER_TAGS });
  if (view === "case_rule") {
    const c = (await listCases({})).find((x) => x.id === q.get("id"));
    if (!c) throw new HttpError(404, "Case not found");
    return json(await ruleCheck(c, Math.round(Number(q.get("amount")))));
  }
  if (view === "outbox") return json({ items: (await outbox({ since: from, status: q.get("status") ?? undefined, limit: 2000 })).filter((m) => m.at < to).map((m) => ({ ...m, phone: mask(m.phone) })), channel: channel() });
  if (view === "payments") { money(me); return json({ refunds: (await listRefunds({ since: from })).map((r) => ({ ...r, phone: mask(r.phone) })).filter((r) => r.at < to), money: await reconciliation(from, to) }); }
  if (view === "pharmacy_board") {
    // The Pharmacies tab: activity in the chosen period plus stock, papers, plan, promotion, dashboard and contact.
    const act = new Map((await pharmacyActivity(from, to)).map((x) => [x.id, x]));
    const { closedStores } = await import("@/server/store/service");
    const paused = new Map((await closedStores()).map((c) => [c.id, c.paused?.reason ?? "Closed today"]));
    const promoted = await promotedNow();
    const out = [];
    for (const p of PHARMACIES) {
      const d = await partner(p.id), sub = await subOf(p.id), alerts = partnerAlerts(d);
      out.push({
        ...act.get(p.id), id: p.id, name: p.name, area: p.area, hours: (p as { hours?: string }).hours ?? "", appRating: p.rating,
        pharmacist: d.pharmacist, licenceNo: d.licenceNo, contactName: d.contactName ?? "", contactPhone: d.contactPhone ?? "",
        outOfStock: Object.keys((await stockOf(p.id)).out).length, papers: alerts.length, papersRed: alerts.filter((a) => a.level === "red").length, papersText: alerts.map((a) => a.text),
        plan: sub.plan, planStatus: sub.status, promoted: promoted.includes(p.id), onDashboard: s.dashboardStores.includes(p.id), pausedReason: paused.get(p.id) ?? null,
      });
    }
    return json({ from, to, items: out });
  }
  if (view === "partners") {
    money(me);
    const month = q.get("month") ?? new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);
    const docs: Record<string, unknown> = {};
    for (const p of PHARMACIES) docs[p.id] = await partner(p.id);
    return json({ month, cards: await businessCards(month), docs, defaultPct: s.ops.commissionPct });
  }
  if (view === "riders") {
    money(me);
    const recs = await riderRecords();
    return json({ riders: recs.map(({ phone, ...r }) => ({ ...r, key: phone.slice(-4), phoneFull: me.role === "manager" || me.role === "lead" ? phone : undefined })), earnings: await earnings(from, to, s.riderPay.perTrip, s.riderPay.welfareFeePct), perTrip: s.riderPay.perTrip });
  }
  if (view === "fraud") { money(me); return json({ flags: await fraudFlags(s), names: FLAG_NAMES }); }
  throw new HttpError(400, "Unknown view");
});

export const POST = handle(async (req) => {
  const me = await requireStaff();
  await syncStores(); // pharmacies made live in the tower join the built-in list (stock, delivery times, partners)
  acts(me);
  const b = (await readJson(req)) as Record<string, unknown>;
  const str = (k: string, n = 60) => (typeof b[k] === "string" ? (b[k] as string).trim().slice(0, n) : "");
  const log = (action: string, detail: string, orderId?: string, amount?: number) => logAction(me, { action, detail, orderId, amount });
  switch (b.action) {
    case "open_all": {
      await openToAll(str("ref", 32), str("orderId", 24), me.name);
      await log("dispatch_open", "Opened to every rider on duty", str("orderId", 24));
      return json({ ok: true });
    }
    case "eta_apply": {
      if (me.role !== "manager") throw new HttpError(403, "Only a city manager changes promised delivery times");
      const d = await applyEta(b.times, me.name);
      await log("eta_apply", `Promised times: ${Object.entries(d.times).map(([k, v]) => `${pharmacy(k).name} ${v} min`).join(", ") || "back to catalogue times"}`);
      return json({ ok: true });
    }
    case "rain": {
      await setRain(me, b.on === true);
      await log("rain_mode", b.on === true ? "Rain mode on: extra minutes added to every promise" : "Rain mode off");
      return json({ ok: true });
    }
    case "stock_mark": {
      const ph = str("ph", 8);
      if (!PHARMACIES.some((p) => p.id === ph)) throw new HttpError(404, "Unknown pharmacy");
      await setOut(ph, str("id", 40), b.out === true, `${me.name} (MedMate)`);
      await log("stock", `${pharmacy(ph).name}: ${product(str("id", 40))?.name} ${b.out === true ? "out of stock" : "back in stock"}`);
      return json({ ok: true });
    }
    case "stock_file": {
      const ph = str("ph", 8);
      if (!PHARMACIES.some((p) => p.id === ph)) throw new HttpError(404, "Unknown pharmacy");
      const r = await importStock(ph, typeof b.text === "string" ? b.text.slice(0, 400_000) : "", `${me.name} (MedMate)`);
      await log("stock", `${pharmacy(ph).name} stock file: ${r.out} out, ${r.back} back in, ${r.unknownCount} not recognised`);
      return json({ ok: true, ...r });
    }
    case "case_open": {
      const c = await openCase(me.name, b);
      await log("case_open", `Case: ${CASE_KINDS[c.kind]} (${CASE_SOURCES[c.source]})`, c.orderId);
      return json({ ok: true, id: c.id });
    }
    case "case_note": { await addNote(str("id", 40), me.name, b.text); return json({ ok: true }); }
    case "case_resolve": {
      const c = await resolveCase(me, str("id", 40), b);
      const r = c.resolution!;
      await log("case_resolve", `${CASE_KINDS[c.kind]}: ${r.kind}${r.amount ? ` ₹${r.amount}${r.rule ? " (by rule)" : ""}` : ""}`, c.orderId, r.amount);
      return json({ ok: true });
    }
    case "resend": {
      if (me.role !== "manager" && me.role !== "lead") throw new HttpError(403, "A shift lead or city manager resends messages");
      // Demo messages are samples to look at; resending one would send it for real if the site has a sender.
      if (str("id", 40).includes("DEMO")) throw new HttpError(400, "This is a demo message, so it is never sent");
      const m = await resend(str("id", 40), me.name);
      if (!m) throw new HttpError(404, "Message not found");
      return json({ ok: true, status: m.status });
    }
    case "refund_mark": {
      const r = await markRefund(me, str("id", 40), b);
      await log("refund_paid", `Refund ₹${r.amount} ${r.status}${r.utr ? ` · UTR ${r.utr}` : ""}`, r.orderId, r.amount);
      return json({ ok: true });
    }
    case "partner_save": {
      const ph = str("ph", 8);
      await savePartner(me, ph, (b.doc ?? {}) as Record<string, unknown>);
      await log("partner_record", `${pharmacy(ph).name}: partner record updated`);
      return json({ ok: true });
    }
    case "payout_mark": {
      await markPayout(me, str("month", 7), str("ph", 8), b);
      await log("pharmacy_payout", `${pharmacy(str("ph", 8)).name} ${str("month", 7)} paid · UTR ${str("ref", 30).toUpperCase()}`, undefined, Math.round(Number(b.amount)));
      return json({ ok: true });
    }
    case "rider_save": {
      const r = await saveRider(me, (b.doc ?? {}) as Record<string, unknown>);
      await log("rider_record", `Rider record: ${r.name}`);
      return json({ ok: true });
    }
    case "rider_status": {
      const phone = str("phone", 10);
      await setRiderStatus(me, phone, b.suspend === true, b.reason);
      await log("rider_status", `${b.suspend === true ? "Suspended" : "Reinstated"} rider ••••${phone.slice(-4)}: ${str("reason", 300)}`);
      return json({ ok: true });
    }
    case "fraud_review": {
      await reviewFlag(me, str("id", 16), b.outcome);
      await log("fraud_review", `Fraud flag reviewed: ${str("outcome", 200)}`);
      return json({ ok: true });
    }
  }
  throw new HttpError(400, "Unknown action");
});
