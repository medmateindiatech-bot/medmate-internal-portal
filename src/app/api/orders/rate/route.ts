import { handle, HttpError, json, requirePhone } from "@/server/http";
import { rateOrder } from "@/server/fulfil";

/** `{ orderId, stars, tags }` — the customer's own rating, kept for MedMate and the pharmacy. */
export const POST = handle(async (req) => {
  const phone = await requirePhone();
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  const order = await rateOrder(phone, { orderId: String(b?.orderId ?? "").slice(0, 24), stars: Number(b?.stars), tags: Array.isArray(b?.tags) ? (b.tags as unknown[]).filter((t): t is string => typeof t === "string") : [] });
  return json({ ok: true, rating: order.rating });
});
