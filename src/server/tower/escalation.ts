import { dbAdd, dbGet } from "@/server/db";
import { dur, type Problem } from "./rules";
import type { Settings } from "./settings";
import { writeLog } from "./service";

/**
 * Escalation: an urgent problem that nobody is working on goes up a level, the way an on-call tool re-pages when an
 * alert isn't acknowledged. The clock starts when the problem is first seen urgent (kept, so a restart doesn't reset
 * it). A fresh claim pauses it; claims lapse after 5 minutes unless renewed, so a problem someone took and left goes
 * up too. "Soon" and "watching" problems never escalate. Each step is written to the activity log once.
 */
/** level 0: not escalated yet (next = when it will be, null while someone is on it); 1: shift lead; 2: city manager. */
export type Esc = { level: 0 | 1 | 2; redAt: number; next: number | null };

const MIN = 60_000;
const redSeen = new Map<string, number>();
const SYSTEM = { id: "system", name: "MedMate", role: "Automatic" };

async function firstRed(id: string, now: number) {
  const hit = redSeen.get(id);
  if (hit !== undefined) return hit;
  if (redSeen.size > 5000) redSeen.clear();
  const at = (await dbAdd("tower", `esc:${id}`, { redAt: now })) ? now : (await dbGet<{ redAt: number }>("tower", `esc:${id}`))?.redAt ?? now;
  redSeen.set(id, at);
  return at;
}

export async function escalations(problems: Problem[], claimed: (id: string) => boolean, cfg: Settings["escalation"], now = Date.now()): Promise<Record<string, Esc>> {
  const out: Record<string, Esc> = {};
  if (!cfg.on) return out;
  for (const p of problems) {
    if (p.level !== "red") continue;
    const redAt = await firstRed(p.id, now);
    const leadAt = cfg.sosAtOnce && p.rule === "sos" ? redAt : redAt + cfg.leadMin * MIN;
    const mgrAt = Math.max(leadAt, redAt + cfg.managerMin * MIN);
    if (claimed(p.id)) { out[p.id] = { level: 0, redAt, next: null }; continue; }
    const level: 0 | 1 | 2 = now >= mgrAt ? 2 : now >= leadAt ? 1 : 0;
    out[p.id] = { level, redAt, next: level === 2 ? null : level === 1 ? mgrAt : leadAt };
    for (const l of level === 2 ? [1, 2] : level === 1 ? [1] : []) {
      if (!(await dbAdd("tower", `escl:${p.id}:${l}`, { at: now }))) continue;
      await writeLog(SYSTEM, { action: "escalated", orderId: p.orderId || undefined, detail: `To the ${l === 2 ? "city manager" : "shift lead"}: ${p.title}${p.orderId ? ` (#${p.orderId})` : ""}. Urgent for ${dur(now - redAt)} and nobody is working on it` });
    }
  }
  return out;
}
