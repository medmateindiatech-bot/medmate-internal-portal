import { handle, HttpError, json } from "@/server/http";
import { activity, activityRange, logAction, type LogLine } from "@/server/tower/service";
import { requireStaff } from "@/server/tower/staff";

const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const when = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 19).replace("T", " ");

/**
 * The activity log. `?from=YYYY-MM-DD&to=YYYY-MM-DD` (India dates, to inclusive, up to 92 days; default today and yesterday),
 * `?order=NM-…` for one order's whole history, `&format=csv` to download (the download itself is logged).
 */
export const GET = handle(async (req) => {
  const me = await requireStaff();
  const q = new URL(req.url).searchParams;
  const order = q.get("order")?.trim().toUpperCase().slice(0, 24) || undefined;
  if (order) return json({ items: await activity(order), more: 0 });
  const day = (s: string | null, end: boolean) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00+05:30`) + (end ? 864e5 : 0) : null);
  const to = Math.min(day(q.get("to"), true) ?? Date.now() + 864e5, Date.now() + 864e5);
  const from = day(q.get("from"), false) ?? to - 2 * 864e5;
  if (from >= to || to - from > 92 * 864e5) throw new HttpError(400, "Choose up to 92 days");
  const r = await activityRange(from, to);
  if (q.get("format") === "csv") {
    await logAction(me, { action: "export", detail: `Downloaded the activity log ${q.get("from")} to ${q.get("to")} (${r.items.length} lines)` });
    const head = ["Time (IST)", "Who", "Role", "Who id", "Action", "Order", "Parcel", "Amount", "Detail"];
    const rows = r.items.map((l: LogLine) => [when(l.at), l.name, l.role, l.by, l.action, l.orderId, l.parcel, l.amount, l.detail].map(cell).join(","));
    return new Response("﻿" + [head.join(","), ...rows].join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="medmate-activity-${q.get("from") ?? "from"}-to-${q.get("to") ?? "to"}.csv"`, "Cache-Control": "no-store" } });
  }
  return json(r);
});
