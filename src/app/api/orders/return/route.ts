import { handle, HttpError, json, requirePhone } from "@/server/http";
import { requestReturn } from "@/server/fulfil";

/** Customer reports a problem with a delivered order: `{ orderId, items: [{id, qty}], reason, want, note? }`. */
export const POST = handle(async (req) => {
  const phone = await requirePhone();
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  const items = Array.isArray(b?.items) ? (b.items as { id?: unknown; qty?: unknown }[]).filter((x) => typeof x?.id === "string").map((x) => ({ id: String(x.id).slice(0, 20), qty: Number(x.qty) || 1 })).slice(0, 30) : [];
  const order = await requestReturn(phone, { orderId: String(b?.orderId ?? "").slice(0, 24), items, reason: String(b?.reason ?? ""), want: String(b?.want ?? ""), note: typeof b?.note === "string" ? b.note : undefined });
  return json({ ok: true, ret: order.ret });
});
