import { dbAdd } from "@/server/db";
import { handle, HttpError, json } from "@/server/http";
import { seedTowerDemo } from "@/server/tower/demo";
import { logAction } from "@/server/tower/service";
import { requireStaff } from "@/server/tower/staff";

/**
 * Loads the control tower demo customer and orders.
 * Locally: anyone, any number of times (it resets the demo).
 * On a deployment: only when the site has MM_DEMO_DATA=1 (a test site), only a city manager, and only once.
 */
export const POST = handle(async () => {
  const deployed = !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
  if (!deployed) return json({ ok: true, ...(await seedTowerDemo()) });
  if (process.env.MM_DEMO_DATA !== "1") throw new HttpError(404, "Not found");
  const me = await requireStaff();
  if (me.role !== "manager") throw new HttpError(403, "Only a city manager loads demo data");
  if (!(await dbAdd("tower", "demo:loaded", { at: Date.now(), by: me.name }))) throw new HttpError(409, "Demo data was already loaded on this site");
  const r = await seedTowerDemo(true);
  await logAction(me, { action: "demo_data", detail: `Loaded ${r.orders} demo orders (test site)` });
  return json({ ok: true, ...r });
});
