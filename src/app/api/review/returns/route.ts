import { handle, HttpError, json } from "@/server/http";
import { retryOnConflict } from "@/server/user";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireReviewer } from "@/server/review";
import { decideReturn, openReturns } from "@/server/fulfil";

/** Problems customers reported after delivery, waiting for a decision. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  return json({ items: await openReturns() });
});

/** `{ phone, orderId, decision: approve | decline | replaced, amount?, pickup?, note? }` */
export const POST = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  const decision = (["approve", "decline", "replaced"] as const).find((x) => x === b?.decision);
  const phone = typeof b?.phone === "string" ? b.phone.slice(0, 15) : "", orderId = typeof b?.orderId === "string" ? b.orderId.slice(0, 24) : "";
  if (!phone || !orderId || !decision) throw new HttpError(400, "phone, orderId and decision are required");
  await retryOnConflict(() => decideReturn({ phone, orderId, decision, amount: typeof b.amount === "number" ? b.amount : undefined, pickup: b.pickup === true, note: typeof b.note === "string" ? b.note : undefined }));
  return json({ ok: true });
});
