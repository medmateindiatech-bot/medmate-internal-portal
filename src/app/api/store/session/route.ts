import { handle, HttpError, json, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { checkStorePinNow, currentStoreUser, DEMO_STORE_STAFF, endStoreSession, STORE_ROLE_NAME, startStoreSession, storeStaffSetUp } from "@/server/store/auth";
import { pharmacy } from "@/lib/data";

const local = !(process.env.NETLIFY || process.env.NODE_ENV === "production");

/** Who is signed in to the pharmacy dashboard. Locally (without PHARMACY_STAFF) it also lists the demo accounts. */
export const GET = handle(async () => {
  const u = await currentStoreUser();
  return json({
    user: u ? { ...u, roleName: STORE_ROLE_NAME[u.role], store: pharmacy(u.ph).name } : null, ready: storeStaffSetUp(),
    demo: local && !process.env.PHARMACY_STAFF ? DEMO_STORE_STAFF.map((d) => ({ id: d.id, name: d.name, role: STORE_ROLE_NAME[d.role], store: pharmacy(d.ph).name, pin: d.pin })) : null,
  });
});

/** `{ id, pin }` signs in. Ten wrong tries in 15 minutes from one address locks sign-in for a while. */
export const POST = handle(async (req) => {
  const b = (await readJson(req)) as { id?: unknown; pin?: unknown };
  await currentStoreUser(); // loads pharmacy logins made in the tower
  if (!storeStaffSetUp()) throw new HttpError(503, "No pharmacy accounts are set up (PHARMACY_STAFF)");
  await rateLimit("store-login", clientIp(req), 10, 15 * 60_000, "Too many tries. Wait 15 minutes and try again.");
  const u = await checkStorePinNow(typeof b.id === "string" ? b.id.slice(0, 40) : "", typeof b.pin === "string" ? b.pin.slice(0, 20) : "");
  if (!u) throw new HttpError(401, "Staff ID or PIN is not right");
  await startStoreSession(u);
  return json({ user: { ...u, roleName: STORE_ROLE_NAME[u.role], store: pharmacy(u.ph).name } });
});

export const DELETE = handle(async () => { await endStoreSession(); return json({ ok: true }); });
