import { dbGet, dbSet } from "@/server/db";
import { handle, HttpError, json } from "@/server/http";
import { demoSite, seedDemo } from "@/server/tower/demo";
import { logAction } from "@/server/tower/service";
import { requireStaff } from "@/server/tower/staff";

/**
 * Loads (or reloads) the tower demo data: every tab filled with sample customers, orders, riders, cases, chats,
 * business and compliance records, with times moved to now. Reloading resets the demo items and never touches
 * anything else. Locally: anyone (the seed script calls it). On a deployment: only a test site (MM_DEMO_DATA=1) and
 * only a city manager; never on the live site.
 */
export const POST = handle(async () => {
  if (!demoSite()) throw new HttpError(404, "Not found");
  const deployed = !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
  const me = deployed ? await requireStaff() : await requireStaff().catch(() => null);
  if (deployed && me?.role !== "manager") throw new HttpError(403, "Only a city manager loads demo data");
  const last = await dbGet<{ at: number }>("tower", "demo:loaded");
  if (last && Date.now() - last.at < 30_000) throw new HttpError(409, "Demo data was loaded a moment ago");
  await dbSet("tower", "demo:loaded", { at: Date.now(), by: me?.name ?? "Seed script" });
  const r = await seedDemo();
  if (me) await logAction(me, { action: "demo_data", detail: `Loaded demo data: ${r.summary}` });
  return json({ ok: true, ...r });
});
