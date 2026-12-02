import { handle, HttpError, json } from "@/server/http";
import { retryOnConflict } from "@/server/user";
import { sweep } from "@/server/store/service";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireRider, riderAct, riderTrips, type RiderAction } from "@/server/fulfil";

const body = async (req: Request) => {
  let b: unknown;
  try { b = await req.json(); } catch { throw new HttpError(400, "Invalid JSON"); }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "Body must be an object");
  return b as Record<string, unknown>;
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ACTIONS: RiderAction[] = ["accept", "pickup", "deliver", "fail", "return", "loc", "duty", "sos", "unreachable", "returned"];

/** Trips for the signed-in rider: offers, their own pickups and deliveries, and return pickups. */
export const GET = handle(async (req) => {
  await rateLimit("rider-ip", clientIp(req), 600, 10 * 60_000);
  const r = await requireRider(req);
  await sweep();
  const { trips, summary } = await riderTrips(r);
  return json({ items: trips, summary });
});

/** `{ ref, orderId, action, code?, lat?, lng?, reason?, cash? }` (ref comes from the trip list); `{ action: "duty", on }` and `{ action: "sos", lat?, lng? }` need no order. */
export const POST = handle(async (req) => {
  await rateLimit("rider-ip", clientIp(req), 600, 10 * 60_000);
  const r = await requireRider(req);
  const b = await body(req);
  const action = ACTIONS.find((a) => a === b.action);
  const ref = str(b.ref, 32), orderId = str(b.orderId, 24);
  if (!action) throw new HttpError(400, "action is required");
  // Going on or off duty and SOS are about the rider, not one order.
  if (action !== "duty" && action !== "sos" && (!ref || !orderId)) throw new HttpError(400, "ref, orderId and action are required");
  await retryOnConflict(() => riderAct(r, { ref, orderId, action, code: str(b.code, 8), lat: typeof b.lat === "number" ? b.lat : undefined, lng: typeof b.lng === "number" ? b.lng : undefined, reason: str(b.reason, 120), cash: b.cash === true, on: b.on === true, temp: typeof b.temp === "number" ? b.temp : typeof b.temp === "string" && b.temp.trim() !== "" ? Number(b.temp) : undefined }));
  return json({ ok: true });
});
