import { handle, HttpError, json } from "@/server/http";
import { retryOnConflict } from "@/server/user";
import { flagOrder, liveOrders, setOrderStage } from "@/server/orders";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireReviewer } from "@/server/review";

/** Orders waiting on the pharmacy or a rider. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  return json({ items: await liveOrders() });
});

/** `{ phone, orderId, stage, parcel?, rider? }` moves an order or parcel one stage on; `{ phone, orderId, flag, itemId?, parcel?, rider? }` reports a problem. */
export const POST = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  const phone = typeof b.phone === "string" ? b.phone : "";
  const orderId = typeof b.orderId === "string" ? b.orderId : "";
  const r0 = b.rider as { name?: unknown; phone?: unknown } | undefined;
  const parcel = typeof b.parcel === "number" ? b.parcel : undefined;
  if (b.flag === "item" || b.flag === "pharmacy" || b.flag === "delay" || b.flag === "rider") {
    if (!phone || !orderId) throw new HttpError(400, "phone and orderId are required");
    await retryOnConflict(() => flagOrder({ phone, orderId, flag: b.flag as "item" | "pharmacy" | "delay" | "rider", itemId: typeof b.itemId === "string" ? b.itemId : undefined, parcel, rider: r0 && typeof r0.name === "string" ? { name: r0.name.trim(), phone: typeof r0.phone === "string" ? r0.phone : "" } : undefined }));
    return json({ ok: true });
  }
  const stage = Number(b.stage);
  if (!phone || !orderId || ![1, 2, 3].includes(stage)) throw new HttpError(400, "phone, orderId and stage (1–3) are required");
  const r = b.rider as { name?: unknown; phone?: unknown } | undefined;
  const rider = r && typeof r.name === "string" ? { name: r.name.trim(), phone: typeof r.phone === "string" ? r.phone : "" } : undefined;
  await retryOnConflict(() => setOrderStage({ phone, orderId, stage, parcel, rider }));
  return json({ ok: true });
});
