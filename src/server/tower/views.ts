import { randomBytes } from "node:crypto";
import { dbDel, dbGet, dbGetMany, dbList, dbSet } from "@/server/db";
import { HttpError } from "@/server/http";
import { TOWER_TABS, type TowerTab } from "@/lib/tower-tabs";
import { logAction } from "./service";
import type { Staff } from "./staff";

/**
 * Saved views: a name for one section with its filters (the part of the address after ?tab=…). Each person keeps their
 * own; a view shared with the team shows for everyone. Each person can pick one view per section to open with.
 * Team views can be changed or removed by whoever made them, or by a shift lead or city manager; those changes are in
 * the activity log. Views hold filters only, never customer data.
 */
export type SavedView = { id: string; tab: TowerTab; name: string; params: string; by: string; byName: string; shared: boolean; at: number; updatedAt: number };

const MAX_MINE = 60, MAX_SHARED = 80;
const lead = (s: Staff) => s.role === "lead" || s.role === "manager";

/** Keeps only filter values: no section or order, short plain names, short values. */
export function cleanParams(raw: unknown): string {
  const p = new URLSearchParams(typeof raw === "string" ? raw.replace(/^\?/, "").slice(0, 4000) : "");
  const out = new URLSearchParams();
  let n = 0;
  for (const [k, v] of p) {
    if (k === "tab" || k === "order" || !/^[a-zA-Z_]{1,24}$/.test(k) || v.length > 300 || ++n > 40) continue;
    out.set(k, v);
  }
  const s = out.toString();
  if (s.length > 2500) throw new HttpError(400, "Too many filters to save");
  return s;
}
const cleanName = (v: unknown) => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  if (s.length < 2) throw new HttpError(400, "Give the view a name (2 to 40 letters)");
  return s;
};

async function all(): Promise<SavedView[]> {
  return (await dbGetMany<SavedView>("tower", await dbList("tower", "view:"))).map((x) => x.value);
}
/** The views this person can see: their own and every team view. */
export async function listViews(me: Staff) {
  const items = (await all()).filter((v) => v.shared || v.by === me.id).sort((a, b) => a.tab.localeCompare(b.tab) || Number(b.shared) - Number(a.shared) || a.name.localeCompare(b.name));
  const defaults = (await dbGet<Record<string, string>>("tower", `viewdef:${me.id}`)) ?? {};
  // A start view that was removed (or made private by someone else) no longer applies.
  for (const [t, id] of Object.entries(defaults)) if (!items.some((v) => v.id === id)) delete defaults[t];
  return { items: items.map((v) => ({ ...v, mine: v.by === me.id, canEdit: v.by === me.id || (v.shared && lead(me)) })), defaults, canShare: me.role !== "support" };
}

export async function viewAction(me: Staff, b: Record<string, unknown>) {
  const now = Date.now();
  const get = async () => {
    const id = typeof b.id === "string" ? b.id.slice(0, 20) : "";
    const v = id ? await dbGet<SavedView>("tower", `view:${id}`) : null;
    if (!v || (!v.shared && v.by !== me.id)) throw new HttpError(404, "That view was not found");
    return v;
  };
  const mayEdit = (v: SavedView) => { if (v.by !== me.id && !(v.shared && lead(me))) throw new HttpError(403, "Only the person who made it, a shift lead or a city manager can change a team view"); };
  const shareOk = (shared: boolean) => { if (shared && me.role === "support") throw new HttpError(403, "Support can save views for themselves only"); };
  switch (b.action) {
    case "save": {
      const tab = String(b.tab) as TowerTab;
      if (!TOWER_TABS.includes(tab)) throw new HttpError(400, "Unknown section");
      const shared = b.shared === true; shareOk(shared);
      const list = await all();
      if (!shared && list.filter((v) => v.by === me.id && !v.shared).length >= MAX_MINE) throw new HttpError(400, `You have ${MAX_MINE} views; remove one first`);
      if (shared && list.filter((v) => v.shared).length >= MAX_SHARED) throw new HttpError(400, `The team has ${MAX_SHARED} views; remove one first`);
      const name = cleanName(b.name);
      if (list.some((v) => v.tab === tab && v.name.toLowerCase() === name.toLowerCase() && (v.shared ? shared : v.by === me.id && !shared))) throw new HttpError(409, `There is already a view called "${name}" here`);
      const v: SavedView = { id: randomBytes(6).toString("hex"), tab, name, params: cleanParams(b.params), by: me.id, byName: me.name, shared, at: now, updatedAt: now };
      await dbSet("tower", `view:${v.id}`, v);
      if (shared) await logAction(me, { action: "view", detail: `Shared a team view "${v.name}" (${tab})` });
      return v;
    }
    case "update": {
      const v = await get(); mayEdit(v);
      const next = { ...v, updatedAt: now };
      if (b.name !== undefined) next.name = cleanName(b.name);
      if (b.params !== undefined) next.params = cleanParams(b.params);
      if (typeof b.shared === "boolean" && b.shared !== v.shared) {
        if (v.by !== me.id) throw new HttpError(403, "Only the person who made it can share it or make it private");
        shareOk(b.shared); next.shared = b.shared;
      }
      await dbSet("tower", `view:${v.id}`, next);
      if (v.shared || next.shared) await logAction(me, { action: "view", detail: `${!v.shared ? "Shared" : !next.shared ? "Made private" : "Changed"} the team view "${next.name}" (${v.tab})` });
      return next;
    }
    case "delete": {
      const v = await get(); mayEdit(v);
      await dbDel("tower", `view:${v.id}`);
      if (v.shared) await logAction(me, { action: "view", detail: `Removed the team view "${v.name}" (${v.tab}), made by ${v.byName}` });
      return { ok: true };
    }
    case "default": {
      const tab = String(b.tab) as TowerTab;
      if (!TOWER_TABS.includes(tab)) throw new HttpError(400, "Unknown section");
      const d = (await dbGet<Record<string, string>>("tower", `viewdef:${me.id}`)) ?? {};
      if (b.id === null) delete d[tab]; else { const v = await get(); if (v.tab !== tab) throw new HttpError(400, "That view is for another section"); d[tab] = v.id; }
      await dbSet("tower", `viewdef:${me.id}`, d);
      return { ok: true };
    }
  }
  throw new HttpError(400, "Unknown action");
}
