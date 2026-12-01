import { handle, HttpError, json, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { googleOn, pinAllowed } from "@/server/tower/google";
import { checkPin, DEMO_STAFF, endStaffSession, requireStaff, ROLE_NAME, staffSetUp, staffState, startStaffSession, touchStaffSession } from "@/server/tower/staff";

const local = !(process.env.NETLIFY || process.env.NODE_ENV === "production");

/** Who is signed in to the control tower. Locally (without TOWER_STAFF) it also lists the demo accounts. */
export const GET = handle(async () => {
  const { staff: s, idle } = await staffState();
  return json({ staff: s ? { ...s, roleName: ROLE_NAME[s.role] } : null, idle, ready: staffSetUp(), google: googleOn(), pin: pinAllowed(), demo: local && !process.env.TOWER_STAFF ? DEMO_STAFF.map((d) => ({ id: d.id, name: d.name, role: ROLE_NAME[d.role], pin: d.pin })) : null });
});

/** `{ id, pin }` signs in. Ten wrong tries in 15 minutes from one address locks sign-in for a while. */
export const POST = handle(async (req) => {
  const b = (await readJson(req)) as { id?: unknown; pin?: unknown };
  const id = typeof b.id === "string" ? b.id.slice(0, 40) : "";
  const pin = typeof b.pin === "string" ? b.pin.slice(0, 20) : "";
  if (!staffSetUp()) throw new HttpError(503, "No staff accounts are set up (TOWER_STAFF)");
  if (!pinAllowed()) throw new HttpError(403, "Use Sign in with Google");
  await rateLimit("tower-login", clientIp(req), 10, 15 * 60_000, "Too many tries. Wait 15 minutes and try again.");
  const s = checkPin(id, pin);
  if (!s) throw new HttpError(401, "Staff ID or PIN is not right");
  await startStaffSession(s);
  return json({ staff: { ...s, roleName: ROLE_NAME[s.role] } });
});

/** Heartbeat from the screen while the person is clicking or typing. Keeps the session open; idle screens don't send it. */
export const PUT = handle(async (req) => {
  await readJson(req).catch(() => null);
  await requireStaff();
  await touchStaffSession();
  return json({ ok: true });
});

export const DELETE = handle(async () => {
  await endStaffSession();
  return json({ ok: true });
});
