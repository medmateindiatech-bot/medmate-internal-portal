import { handle, HttpError, json, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { checkRiderPin, currentRider, DEMO_RIDERS, endRiderSession, riderKeyAllowed, ridersSetUp, startRiderSession } from "@/server/riderauth";

const local = !(process.env.NETLIFY || process.env.NODE_ENV === "production");

/** Who is signed in to the rider app. Locally (without RIDER_STAFF) it also lists the demo riders. */
export const GET = handle(async () => {
  const u = await currentRider();
  return json({ user: u, ready: ridersSetUp(), key: riderKeyAllowed(), demo: local && !process.env.RIDER_STAFF ? DEMO_RIDERS.map((d) => ({ id: d.id, name: d.name, pin: d.pin })) : null });
});

/** `{ id, pin }` signs in. Ten wrong tries in 15 minutes from one address locks sign-in for a while. */
export const POST = handle(async (req) => {
  const b = (await readJson(req)) as { id?: unknown; pin?: unknown };
  if (!ridersSetUp()) throw new HttpError(503, "No rider accounts are set up (RIDER_STAFF)");
  await rateLimit("rider-login", clientIp(req), 10, 15 * 60_000, "Too many tries. Wait 15 minutes and try again.");
  const u = checkRiderPin(typeof b.id === "string" ? b.id.slice(0, 40) : "", typeof b.pin === "string" ? b.pin.slice(0, 20) : "");
  if (!u) throw new HttpError(401, "Rider ID or PIN is not right");
  await startRiderSession(u);
  return json({ user: u });
});

export const DELETE = handle(async () => { await endRiderSession(); return json({ ok: true }); });
