import { handle, json } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { snapshot } from "@/server/tower/service";
import { sweep } from "@/server/store/service";
import { requireStaff } from "@/server/tower/staff";

/** The live picture for the control tower screens. Polled every few seconds while a screen is open. */
export const GET = handle(async (req) => {
  await rateLimit("tower-ip", clientIp(req), 1200, 10 * 60_000);
  await sweep(); // pharmacy offer timers run whenever any staff screen looks
  const city = new URL(req.url).searchParams.get("city")?.slice(0, 24) || undefined;
  return json(await snapshot(await requireStaff(), city));
});
