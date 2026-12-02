import { dbGet } from "@/server/db";
import { handle, json } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireReviewer } from "@/server/review";
import type { Lead } from "@/app/api/partner/route";

/** Pharmacies that asked to join, newest first. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 120, 10 * 60_000);
  await requireReviewer(req);
  const all = (await dbGet<Lead[]>("leads", "all")) ?? [];
  return json({ items: all.map(({ id, shop, phone, area, at }) => ({ id, shop, phone, area, at })) });
});
