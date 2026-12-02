import { handle, json, readJson } from "@/server/http";
import { CONCERN_KINDS, concerns, raiseConcern } from "@/server/compliance";
import { requireRider } from "@/server/fulfil";
import { rateLimit } from "@/server/ratelimit";
import { getSettings } from "@/server/tower/settings";
import { writeLog } from "@/server/tower/service";

/** The signed-in rider's own concerns and MedMate's answers. */
export const GET = handle(async (req) => {
  const r = await requireRider(req);
  return json({ items: (await concerns(r.phone)).map(({ phone: _p, closedBy: _c, ...c }) => c), kinds: CONCERN_KINDS, days: (await getSettings()).compliance.concernDays });
});

/** `{ kind, text, orderId? }`: pay, blocking, safety, harassment, app problems. Goes to the tower's Compliance tab. */
export const POST = handle(async (req) => {
  const r = await requireRider(req);
  await rateLimit("rider-concern", r.phone, 10, 24 * 3600e3, "Too many today. Call MedMate ops.");
  const b = (await readJson(req)) as { kind?: unknown; text?: unknown; orderId?: unknown };
  const c = await raiseConcern(r, b.kind, b.text, b.orderId, (await getSettings()).compliance.concernDays);
  await writeLog({ id: `rider:${r.phone}`, name: r.name, role: "Rider" }, { action: "rider_concern", detail: `Raised a concern: ${CONCERN_KINDS[c.kind]}` });
  return json({ ok: true, id: c.id });
});
