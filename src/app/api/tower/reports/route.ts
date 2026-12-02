import { handle, HttpError, json } from "@/server/http";
import { buildReport, toCsv } from "@/server/tower/reports";
import { logAction } from "@/server/tower/service";
import { requireStaff } from "@/server/tower/staff";

/** Reports for a date range: `?from=YYYY-MM-DD&to=YYYY-MM-DD&city=…` (India dates, to inclusive), `&format=csv` for the order rows. */
export const GET = handle(async (req) => {
  const me = await requireStaff();
  const q = new URL(req.url).searchParams;
  const day = (s: string | null, end: boolean) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    return Date.parse(`${s}T00:00:00+05:30`) + (end ? 864e5 : 0);
  };
  const to = day(q.get("to"), true) ?? Date.now();
  const from = day(q.get("from"), false) ?? to - 864e5;
  if (from >= to || to - from > 92 * 864e5) throw new HttpError(400, "Choose up to 92 days");
  const r = await buildReport(me, { from, to, city: q.get("city") ?? undefined });
  if (q.get("format") === "csv") {
    await logAction(me, { action: "export", detail: `Downloaded orders CSV ${q.get("from")} to ${q.get("to")} (${r.perOrder.length} orders)` });
    return new Response(toCsv(r.perOrder), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="medmate-orders-${q.get("from") ?? "from"}-to-${q.get("to") ?? "to"}.csv"`, "Cache-Control": "no-store" } });
  }
  const { perOrder, ...rest } = r;
  // The period just before, of the same length, to compare with.
  const prev = q.get("compare") === "1" ? (await buildReport(me, { from: from - (to - from), to: from, city: q.get("city") ?? undefined })) : null;
  return json({ ...rest, orders: perOrder.length, prev: prev ? { from: prev.from, to: prev.to, totals: prev.totals } : null });
});
