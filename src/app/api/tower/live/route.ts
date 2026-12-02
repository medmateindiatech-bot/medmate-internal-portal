import { handle, json } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { snapshot } from "@/server/tower/service";
import { sweep } from "@/server/store/service";
import { requireStaff, staffPresence } from "@/server/tower/staff";
import { notePresence } from "@/server/tower/escalation";
import { siteUrl } from "@/server/tower/google";

/** The live picture for the control tower screens. Polled every few seconds while a screen is open. */
export const GET = handle(async (req) => {
  await rateLimit("tower-ip", clientIp(req), 1200, 10 * 60_000);
  await sweep(); // pharmacy offer timers run whenever any staff screen looks
  const city = new URL(req.url).searchParams.get("city")?.slice(0, 24) || undefined;
  const me = await requireStaff();
  // Who has the tower open and when they last acted, and this site's address, for escalation texts.
  const p = await staffPresence();
  if (p) await notePresence(p, siteUrl(req));
  return json(await snapshot(me, city));
});
