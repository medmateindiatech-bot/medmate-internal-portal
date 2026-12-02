import { handle, HttpError, json, readJson } from "@/server/http";
import {
  allPrivacy, closePrivacy, coldLog, concerns, h1Csv, h1Register, inactiveAccounts, listBreaches, logBreach, PRIVACY_KINDS, CONCERN_KINDS,
  recallBatch, resolveConcern, updateBreach, welfareReport,
} from "@/server/compliance";
import { logAction } from "@/server/tower/service";
import { getSettings } from "@/server/tower/settings";
import { requireStaff, type Staff } from "@/server/tower/staff";

/**
 * Compliance screen of the control tower: the Schedule H1 register, batch recall, cold-chain log, customer privacy
 * requests, data breaches, rider concerns and the rider welfare-fee report. Leads, managers and support can look;
 * desk agents cannot (patient names and prescriptions). Managers handle privacy requests and breaches; leads and
 * managers answer rider concerns. Every download is in the activity log.
 */
const day = (s: string | null, end: boolean, fallback: number) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return fallback;
  return Date.parse(`${s}T00:00:00+05:30`) + (end ? 864e5 : 0);
};
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const csv = (body: string, name: string) => new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function mayView(me: Staff) {
  if (me.role === "agent") throw new HttpError(403, "Compliance records are for shift leads, city managers and support");
}

export const GET = handle(async (req) => {
  const me = await requireStaff();
  mayView(me);
  const q = new URL(req.url).searchParams;
  const view = q.get("view") ?? "summary";
  const to = day(q.get("to"), true, Date.now());
  const from = day(q.get("from"), false, to - 7 * 864e5);
  if (from >= to || to - from > 186 * 864e5) throw new HttpError(400, "Choose up to six months");
  const settings = await getSettings();

  if (view === "h1") {
    const rows = await h1Register(ymd(from), ymd(to - 1));
    if (q.get("format") === "csv") {
      await logAction(me, { action: "export", detail: `Downloaded the Schedule H1 register ${ymd(from)} to ${ymd(to - 1)} (${rows.length} entries)` });
      return csv(h1Csv(rows), `medmate-h1-register-${ymd(from)}-to-${ymd(to - 1)}.csv`);
    }
    return json({ rows: rows.map((r) => ({ ...r, phone: `••••••${r.phone.slice(-4)}`, address: r.address ? "On file" : "" })) });
  }
  if (view === "recall") {
    const batch = q.get("batch") ?? "";
    if (q.get("format") === "csv") {
      if (me.role !== "manager") throw new HttpError(403, "Only a city manager downloads recall lists with phone numbers");
      const hits = await recallBatch(batch, true);
      await logAction(me, { action: "export", detail: `Downloaded the recall list for batch ${batch.toUpperCase()} (${hits.length} orders, with phone numbers)` });
      const head = "Order,Placed,Pharmacy,Medicine,Quantity,Batch,Expiry,Customer,Phone,Delivered";
      return csv([head, ...hits.map((h) => [h.orderId, new Date(h.at).toISOString(), h.pharmacy, h.product, h.qty, h.batch, h.exp, h.customer, h.phone, h.delivered ? "yes" : "no"].map(cell).join(","))].join("\n") + "\n", `medmate-recall-${batch.toUpperCase()}.csv`);
    }
    return json({ hits: await recallBatch(batch) });
  }
  if (view === "cold") return json({ orders: await coldLog(from, to) });
  if (view === "privacy") return json({ items: await allPrivacy(), kinds: PRIVACY_KINDS, inactive: await inactiveAccounts(settings.compliance.inactiveYears), inactiveYears: settings.compliance.inactiveYears });
  if (view === "breaches") return json({ items: await listBreaches() });
  if (view === "concerns") return json({ items: (await concerns()).map((c) => ({ ...c, phone: `••••••${c.phone.slice(-4)}` })), kinds: CONCERN_KINDS });
  if (view === "welfare") {
    const r = await welfareReport(from, to, settings.riderPay.perTrip, settings.riderPay.welfareFeePct);
    if (q.get("format") === "csv") {
      await logAction(me, { action: "export", detail: `Downloaded the rider welfare-fee report ${ymd(from)} to ${ymd(to - 1)}` });
      const head = "Rider,Phone,Delivered trips,Payout (Rs),Welfare fee (Rs)";
      return csv([head, ...r.riders.map((x) => [x.name, x.phone, x.trips, x.payout, x.fee].map(cell).join(",")), ["Total", "", r.trips, r.payout, r.fee].map(cell).join(",")].join("\n") + "\n", `medmate-welfare-fee-${ymd(from)}-to-${ymd(to - 1)}.csv`);
    }
    return json({ ...r, riders: r.riders.map((x) => ({ ...x, phone: `••••••${x.phone.slice(-4)}` })) });
  }
  throw new HttpError(400, "Unknown view");
});

/** `{ action, ... }`: privacy_close, breach_log, breach_step, concern_resolve. */
export const POST = handle(async (req) => {
  const me = await requireStaff();
  mayView(me);
  const b = (await readJson(req)) as Record<string, unknown>;
  const s = (v: unknown, n = 60) => (typeof v === "string" ? v.slice(0, n) : "");
  switch (b.action) {
    case "privacy_close": {
      if (me.role !== "manager") throw new HttpError(403, "Privacy requests are answered by a city manager (the grievance officer's team)");
      const r = await closePrivacy(s(b.key, 40), s(b.id, 40), b.status, b.reply, me.name);
      await logAction(me, { action: "privacy_closed", detail: `Privacy request ${r.id} (${r.kind}) marked ${String(b.status)}` });
      return json({ ok: true });
    }
    case "breach_log": {
      if (me.role !== "manager") throw new HttpError(403, "Only a city manager logs a data breach");
      const r = await logBreach(me.name, b);
      await logAction(me, { action: "breach_logged", detail: `Data breach logged (${r.people} people): ${r.what.slice(0, 120)}` });
      return json({ ok: true, id: r.id });
    }
    case "breach_step": {
      if (me.role !== "manager") throw new HttpError(403, "Only a city manager updates a data breach");
      const r = await updateBreach(me.name, s(b.id, 40), b.step, b.note);
      await logAction(me, { action: "breach_updated", detail: `Data breach ${r.id}: ${String(b.step)}` });
      return json({ ok: true });
    }
    case "concern_resolve": {
      if (me.role === "support") throw new HttpError(403, "Support can view only");
      await resolveConcern(s(b.id, 40), b.reply, me.name);
      await logAction(me, { action: "concern_resolved", detail: `Rider concern ${s(b.id, 40)} answered` });
      return json({ ok: true });
    }
  }
  throw new HttpError(400, "Unknown action");
});
