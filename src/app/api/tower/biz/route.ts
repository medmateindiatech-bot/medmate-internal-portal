import { handle, HttpError, json, readJson } from "@/server/http";
import { PHARMACIES, pharmacy, PRODUCTS } from "@/lib/data";
import { addLead, billingSweep, businessCards, cancelSub, docProblems, endOffer, goLive, listBills, listLeads, listOffers, listPromos, markBill, promoSpend, promotedNow, saveOffer, savePromo, salesSummary, setPlan, setPromoStatus, STAGES, subOf, syncStores, updateLead } from "@/server/business";
import { orderRows } from "@/server/user";
import { listPlaces, mapPartners, savePlace, setPlaceStatus } from "@/server/places";
import { logAction } from "@/server/tower/service";
import { getSettings } from "@/server/tower/settings";
import { requireStaff } from "@/server/tower/staff";

/**
 * Pharmacy business screens of the tower: offers, promotions, plans and bills, and the sales and onboarding pipeline.
 * Desk agents work leads and offers; promotions need a shift lead or city manager; plans, bills, payouts and going
 * live need a city manager. Support sees everything and changes nothing. Every change is in the activity log.
 */
const mask = (p: string) => "••••••" + p.slice(-4);
const month = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);

export const GET = handle(async (req) => {
  const me = await requireStaff();
  await syncStores();
  const q = new URL(req.url).searchParams;
  const view = q.get("view");
  const s = await getSettings();
  const phs = PHARMACIES.map((p) => ({ id: p.id, name: p.name, area: p.area }));
  if (view === "overview") {
    await billingSweep();
    const m = q.get("month") ?? month();
    const areaOf = (id: string) => pharmacy(id).area;
    const cards = (await businessCards(m)).map((c) => ({ ...c, area: areaOf(c.id) }));
    // The month before, to compare each pharmacy with.
    const [y, mo] = m.split("-").map(Number);
    const pm = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
    const prev = q.get("compare") === "1" ? Object.fromEntries((await businessCards(pm)).map((c) => [c.id, { value: c.value, delivered: c.delivered, offers: c.offers, acceptedPct: c.acceptedPct, payable: c.payable, commission: c.commission }])) : null;
    return json({ month: m, prevMonth: pm, cards, prev, plans: s.business.plans, promoted: await promotedNow() });
  }
  if (view === "offers") {
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const find = (q.get("q") ?? "").trim().toLowerCase();
    return json({
      pharmacies: phs, today,
      items: (await listOffers()).map((o) => ({ ...o, pharmacy: pharmacy(o.ph).name, product: o.productId ? PRODUCTS.find((p) => p.id === o.productId)?.name : undefined, live: !o.ended && o.from <= today && o.to >= today })),
      found: find.length >= 2 ? PRODUCTS.filter((p) => !p.rx && (p.name.toLowerCase().includes(find))).slice(0, 10).map((p) => ({ id: p.id, name: p.name, price: p.price })) : [],
    });
  }
  if (view === "promos") {
    const rows = (await orderRows({ placedSince: Date.now() - 120 * 864e5 })).map((r) => r.data as never);
    const live = await promotedNow();
    return json({ pharmacies: phs, minCpo: s.business.promoMinCpo, maxBoost: s.business.promoMaxBoost, items: (await listPromos()).map((p) => ({ ...p, pharmacy: pharmacy(p.ph).name, showing: live.includes(p.ph) && p.status === "active", ...promoSpend(p, rows) })) });
  }
  if (view === "plans") {
    await billingSweep();
    const subs = [];
    for (const p of PHARMACIES) subs.push({ ...(await subOf(p.id)), name: p.name, area: p.area });
    return json({ plans: s.business.plans, trialDays: s.business.trialDays, subs, bills: (await listBills()).map((b) => ({ ...b, pharmacy: pharmacy(b.ph).name })), month: month() });
  }
  if (view === "leads") {
    const leads = await listLeads();
    return json({ stages: STAGES.map(([k, name]) => ({ k, name })), summary: salesSummary(leads), plans: s.business.plans, items: leads.map((l) => ({ ...l, phone: undefined, phoneMasked: mask(l.phone), phoneFull: me.role === "support" ? undefined : l.phone, missing: docProblems(l.docs) })) });
  }
  if (view === "map") {
    return json({ partners: await mapPartners(), places: await listPlaces(), canEdit: me.role === "lead" || me.role === "manager", isManager: me.role === "manager" });
  }
  throw new HttpError(400, "Unknown view");
});

export const POST = handle(async (req) => {
  const me = await requireStaff();
  if (me.role === "support") throw new HttpError(403, "Support is view only");
  await syncStores();
  const b = (await readJson(req)) as Record<string, unknown>;
  const s = await getSettings();
  const str = (k: string, n = 60) => (typeof b[k] === "string" ? (b[k] as string).trim().slice(0, n) : "");
  const log = (action: string, detail: string, amount?: number) => logAction(me, { action, detail, amount });
  switch (b.action) {
    case "offer_save": { const o = await saveOffer(me, b); await log("offer", `${pharmacy(o.ph).name}: ${o.kind === "pct" ? `${o.pct}% off health products` : `₹${o.off} off ${PRODUCTS.find((p) => p.id === o.productId)?.name}`} until ${o.to}`); return json({ ok: true }); }
    case "offer_end": { await endOffer(me, str("key", 80)); await log("offer", "Ended an offer"); return json({ ok: true }); }
    case "promo_save": { const p = await savePromo(me, b, s); await log("promotion", `${pharmacy(p.ph).name}: promotion ₹${p.cpo}/order, ₹${p.dailyBudget}/day, ${p.from} to ${p.to}`); return json({ ok: true }); }
    case "promo_status": { const p = await setPromoStatus(me, str("id", 20), b.status); await log("promotion", `${pharmacy(p.ph).name}: promotion ${String(b.status)}`); return json({ ok: true }); }
    case "plan_set": { const ph = str("ph", 12); const x = await setPlan(me, ph, b.plan, s, b.trial === true); await log("plan", `${pharmacy(ph).name}: plan ${x.plan}${x.status === "trial" ? " (trial)" : ""}`); return json({ ok: true }); }
    case "plan_cancel": { const ph = str("ph", 12); await cancelSub(me, ph); await log("plan", `${pharmacy(ph).name}: plan cancelled`); return json({ ok: true }); }
    case "bill_mark": { await markBill(me, str("key", 60), b); await log("plan_bill", `Plan bill ${str("key", 60).slice(5)}: ${String(b.status)}`); return json({ ok: true }); }
    case "lead_add": { const l = await addLead(me, b); await log("lead", `New lead: ${l.shop}`); return json({ ok: true, id: l.id }); }
    case "lead_update": { const l = await updateLead(me, str("id", 30), b, s); if (typeof b.stage === "string") await log("lead", `${l.shop}: ${STAGES.find(([k]) => k === l.stage)?.[1]}`); return json({ ok: true }); }
    case "place_save": { const p = await savePlace(me, b); await log("place", `${({ hospital: "Hospital", nursing_home: "Nursing home", clinic: "Doctor clinic" })[p.kind]} ${p.name} (${p.area}, ${({ crm: "Pharmacy CRM", erx: "e-prescription", both: "Pharmacy CRM and e-prescription", none: "no MedMate software yet" })[p.software]}) ${str("id", 30) ? "changed" : "onboarded"}`); return json({ ok: true, id: p.id }); }
    case "place_status": { const p = await setPlaceStatus(me, str("id", 30), b.status); await log("place", `${p.name}: ${String(b.status) === "remove" ? "removed" : String(b.status)}`); return json({ ok: true }); }
    case "go_live": { const r = await goLive(me, str("id", 30)); await log("go_live", `${pharmacy(r.phId).name} is live (${r.phId})`); return json({ ok: true, ...r }); }
  }
  throw new HttpError(400, "Unknown action");
});
