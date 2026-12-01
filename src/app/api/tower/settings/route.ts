import { dbGet } from "@/server/db";
import { handle, json, readJson } from "@/server/http";
import { PHARMACIES } from "@/lib/data";
import { logAction } from "@/server/tower/service";
import { getSettings, saveSettings } from "@/server/tower/settings";
import { listStaff, requireStaff, ROLE_NAME, touchStaffSession } from "@/server/tower/staff";

/** The control tower settings, the staff list and the pharmacies (for zones). Everyone can read; managers change. */
export const GET = handle(async () => {
  const me = await requireStaff();
  return json({
    settings: await getSettings(), canEdit: me.role === "manager",
    // A test site (MM_DEMO_DATA=1) offers its manager a one-time "Load demo orders"; locally the seed script does this.
    demoAvailable: me.role === "manager" && process.env.MM_DEMO_DATA === "1" && !(await dbGet("tower", "demo:loaded")),
    staff: listStaff().map((s) => ({ ...s, roleName: ROLE_NAME[s.role] })),
    pharmacies: PHARMACIES.map((p) => ({ id: p.id, name: p.name, area: p.area })),
  });
});

/** Saves a new version (city managers only). Every change is written to the activity log. */
export const PUT = handle(async (req) => {
  const me = await requireStaff();
  await touchStaffSession();
  const saved = await saveSettings(me, await readJson(req));
  await logAction(me, { action: "settings", detail: "Changed control tower settings" });
  return json({ ok: true, settings: saved });
});
