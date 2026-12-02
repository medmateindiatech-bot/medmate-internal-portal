import { dbGet } from "@/server/db";
import { handle, HttpError, json, readJson } from "@/server/http";
import { PHARMACIES } from "@/lib/data";
import { syncStores } from "@/server/business";
import { logAction } from "@/server/tower/service";
import { DEFAULT_SETTINGS, getSettings, saveSettings, settingsHistory, settingsVersion } from "@/server/tower/settings";
import { listStaff, requireStaff, ROLE_NAME, touchStaffSession } from "@/server/tower/staff";

/** The control tower settings, the staff list and the pharmacies (for zones). Everyone can read; managers change. */
export const GET = handle(async (req) => {
  const me = await requireStaff();
  await syncStores(); // pharmacies that went live from the tower, so they can be placed and are not dropped on save
  const q = new URL(req.url).searchParams;
  // ?view=history&from=YYYY-MM-DD&to=YYYY-MM-DD: every saved change (India dates, to inclusive, up to a year).
  if (q.get("view") === "history") {
    const day = (s: string | null, end: boolean) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00+05:30`) + (end ? 864e5 : 0) : null);
    const to = day(q.get("to"), true) ?? Date.now() + 864e5;
    const from = day(q.get("from"), false) ?? to - 31 * 864e5;
    if (from >= to || to - from > 367 * 864e5) throw new HttpError(400, "Choose up to a year");
    return json({ items: await settingsHistory(from, to) });
  }
  // ?view=version&key=setver:…: one old version in full, to load back into the form (it is only saved if a manager saves it).
  if (q.get("view") === "version") {
    const v = await settingsVersion(q.get("key") ?? "");
    if (!v) throw new HttpError(404, "That version was not found");
    return json({ settings: v });
  }
  return json({
    defaults: DEFAULT_SETTINGS,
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
  await syncStores();
  const { changes, ...saved } = await saveSettings(me, await readJson(req));
  if (!changes.length) throw new HttpError(400, "Nothing has changed");
  const words = changes.map((c) => `${c.label}: ${c.from} → ${c.to}`).join("; ");
  await logAction(me, { action: "settings", detail: `Changed ${changes.length} setting${changes.length === 1 ? "" : "s"}: ${words.length > 600 ? `${words.slice(0, 600)}…` : words}` });
  return json({ ok: true, settings: saved, changes });
});
