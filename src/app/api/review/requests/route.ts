import { handle, HttpError, json } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { answerRequest, openRequests, type RequestAction } from "@/server/requests";
import { requireReviewer } from "@/server/review";

/** "Request a medicine" asks waiting on the team or the customer. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  return json({ items: await openRequests() });
});

const ACTIONS: RequestAction[] = ["checking", "available", "unavailable", "delivered"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** `{ phone, id, action, price?, deliverBy?, pharmacy?, note?, reason? }` answers one request. */
export const POST = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "Body must be an object");
  const phone = str(b.phone, 15);
  const id = str(b.id, 20);
  const action = ACTIONS.find((a) => a === b.action);
  if (!phone || !id || !action) throw new HttpError(400, "phone, id and action (checking, available, unavailable or delivered) are required");
  if (action === "available") {
    const price = Number(b.price);
    const deliverBy = str(b.deliverBy, 60);
    if (!Number.isInteger(price) || price <= 0 || price > 100000) throw new HttpError(400, "Price must be a whole number of rupees between 1 and 100000");
    if (!deliverBy) throw new HttpError(400, "Enter when it can be delivered");
    return json({ ok: true, request: await answerRequest({ phone, id, action, price, deliverBy, pharmacy: str(b.pharmacy, 80), note: str(b.note, 300) }) });
  }
  if (action === "unavailable") {
    const reason = str(b.reason, 300);
    if (!reason) throw new HttpError(400, "Tell the customer why it could not be arranged");
    return json({ ok: true, request: await answerRequest({ phone, id, action, reason }) });
  }
  return json({ ok: true, request: await answerRequest({ phone, id, action }) });
});
