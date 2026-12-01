import { handle, HttpError, json, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireStoreUser } from "@/server/store/auth";
import { storeAct } from "@/server/store/service";

/** One pharmacy action: accept, decline, short, packed, open, close, rx. Logged in MedMate's activity log. */
export const POST = handle(async (req) => {
  await rateLimit("store-act", clientIp(req), 400, 10 * 60_000);
  const me = await requireStoreUser();
  const b = await readJson(req);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "Body must be an object");
  return json({ ok: true, ...(await storeAct(me, b as Record<string, unknown>)) });
});
