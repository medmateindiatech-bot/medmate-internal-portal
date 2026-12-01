import { handle, HttpError, json, readJson } from "@/server/http";
import { retryOnConflict } from "@/server/user";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { act } from "@/server/tower/service";
import { requireStaff, touchStaffSession } from "@/server/tower/staff";

/** One staff action: `{ action, ref?, orderId?, parcel?, ... }`. Every action is role-checked and logged. */
export const POST = handle(async (req) => {
  await rateLimit("tower-act", clientIp(req), 300, 10 * 60_000);
  const s = await requireStaff();
  await touchStaffSession();
  const b = await readJson(req);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "Body must be an object");
  return json({ ok: true, ...(await retryOnConflict(() => act(s, b as Record<string, unknown>))) });
});
