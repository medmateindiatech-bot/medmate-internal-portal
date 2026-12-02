import { handle, json } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireReviewer } from "@/server/review";
import { recentDelivered } from "@/server/fulfil";

/** Orders delivered in the last 14 days with ratings, returns and cash collected. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 240, 10 * 60_000);
  await requireReviewer(req);
  return json({ items: await recentDelivered() });
});
