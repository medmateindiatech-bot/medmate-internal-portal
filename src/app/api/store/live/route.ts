import { handle, json } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireStoreUser } from "@/server/store/auth";
import { storeView } from "@/server/store/service";

/** This pharmacy's orders: new offers, packing, ready for pickup, handed over today. Polled every few seconds. */
export const GET = handle(async (req) => {
  await rateLimit("store-ip", clientIp(req), 1200, 10 * 60_000);
  return json(await storeView(await requireStoreUser()));
});
