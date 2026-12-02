import { dbAdd, dbGet, dbGetMany, dbSet } from "@/server/db";
import { notify } from "@/server/notify";
import { dur, type Problem } from "./rules";
import { placeOf, type Settings } from "./settings";
import { writeLog } from "./service";
import { listStaff, staffPhone } from "./staff";
import { chooseRecipients, ROLE_WORD, smsText } from "./escalation-pick";

/**
 * Escalation: an urgent problem that nobody is working on goes up a level, the way an on-call tool re-pages when an
 * alert isn't acknowledged. The clock starts when the problem is first seen urgent (kept, so a restart doesn't reset
 * it). A fresh claim pauses it; claims lapse after 5 minutes unless renewed, so a problem someone took and left goes
 * up too. "Soon" and "watching" problems never escalate. Each step is written to the activity log once.
 *
 * Texts (Settings → Escalation): each step also sends an SMS to the people at that step: shift leads at step 1, city
 * managers at step 2, in the city the problem is in. Only people signed in to the tower in their current shift (a
 * session that has not yet expired, 12 hours from sign-in) are texted, unless nobody in that role is, or "text
 * everyone in the role" is on. Someone who clicked or typed in the tower in the last 2 minutes is at the desk and has
 * seen the banner, so is not texted. Problems escalating together go in one text, each person gets at most
 * `smsPerHour` texts an hour, and every text is kept in Operations → Messages (SMS through Twilio; without Twilio it
 * runs in test mode and nothing leaves the server). Texts carry order numbers and problem names, never customer details.
 */
/** level 0: not escalated yet (next = when it will be, null while someone is on it); 1: shift lead; 2: city manager. */
export type Esc = { level: 0 | 1 | 2; redAt: number; next: number | null };

const MIN = 60_000;
const redSeen = new Map<string, number>();
const SYSTEM = { id: "system", name: "MedMate", role: "Automatic" };

// ------------------------------------------------------------------ presence (who is on shift, who is at the desk)
type Presence = { activeAt: number; sessionEnds: number; screenAt: number };
const noted = new Map<string, number>();
let origin = "";
/** Called by the live screen refresh (at most every 30 s per person is written). */
export async function notePresence(p: { id: string; activeAt: number; sessionEnds: number }, site: string) {
  if (site) origin = site;
  const now = Date.now();
  if (now - (noted.get(p.id) ?? 0) < 30_000) return;
  noted.set(p.id, now);
  await dbSet("tower", `presence:${p.id}`, { activeAt: p.activeAt, sessionEnds: p.sessionEnds, screenAt: now } satisfies Presence);
}

async function firstRed(id: string, now: number) {
  const hit = redSeen.get(id);
  if (hit !== undefined) return hit;
  if (redSeen.size > 5000) redSeen.clear();
  const at = (await dbAdd("tower", `esc:${id}`, { redAt: now })) ? now : (await dbGet<{ redAt: number }>("tower", `esc:${id}`))?.redAt ?? now;
  redSeen.set(id, at);
  return at;
}

type Step = { p: Problem; level: 1 | 2; redAt: number; phId: string | null };

export async function escalations(problems: Problem[], claimed: (id: string) => boolean, settings: Settings, now = Date.now(), phOf: (p: Problem) => string | null = () => null): Promise<Record<string, Esc>> {
  const cfg = settings.escalation;
  const out: Record<string, Esc> = {};
  if (!cfg.on) return out;
  const steps: Step[] = [];
  for (const p of problems) {
    if (p.level !== "red") continue;
    const redAt = await firstRed(p.id, now);
    const leadAt = cfg.sosAtOnce && p.rule === "sos" ? redAt : redAt + cfg.leadMin * MIN;
    const mgrAt = Math.max(leadAt, redAt + cfg.managerMin * MIN);
    if (claimed(p.id)) { out[p.id] = { level: 0, redAt, next: null }; continue; }
    const level: 0 | 1 | 2 = now >= mgrAt ? 2 : now >= leadAt ? 1 : 0;
    out[p.id] = { level, redAt, next: level === 2 ? null : level === 1 ? mgrAt : leadAt };
    for (const l of level === 2 ? [1, 2] as const : level === 1 ? [1] as const : []) {
      if (!(await dbAdd("tower", `escl:${p.id}:${l}`, { at: now }))) continue;
      await writeLog(SYSTEM, { action: "escalated", orderId: p.orderId || undefined, detail: `To the ${ROLE_WORD[l]}: ${p.title}${p.orderId ? ` (#${p.orderId})` : ""}. Urgent for ${dur(now - redAt)} and nobody is working on it` });
      // A problem that jumps straight to the manager (first seen long ago) texts only the manager.
      if (l === level) steps.push({ p, level: l, redAt, phId: phOf(p) });
    }
  }
  // Texts go out after the screen has its answer, so a slow SMS provider never holds up the live picture.
  if (steps.length && cfg.sms) void textSteps(steps, settings, now).catch(() => {});
  return out;
}

const inCity = (settings: Settings) => (s: { id: string }, phId: string | null) => {
  const sc = settings.scopes[s.id];
  if (!sc?.city || !phId) return true;
  const c = placeOf(settings, phId)?.city.id;
  return !c || c === sc.city;
};

/** Who gets a text for each step, grouped so each person gets one text for everything escalating to them now. */
async function recipients(steps: Step[], settings: Settings, now = Date.now()) {
  const staff = listStaff();
  const pres = new Map((await dbGetMany<Presence>("tower", staff.map((s) => `presence:${s.id}`))).map((x) => [x.key.slice(9), x.value]));
  return chooseRecipients(steps, staff, pres, inCity(settings), settings.escalation.smsAll, now);
}

async function textSteps(steps: Step[], settings: Settings, now: number) {
  const { list, atDesk } = await recipients(steps, settings, now);
  if (atDesk.length) await writeLog(SYSTEM, { action: "escalation_sms", detail: `Did not text ${atDesk.join(", ")}: at the tower in the last 2 minutes, so the alert on screen reached them` });
  const hour = new Date(now).toISOString().slice(0, 13);
  for (const { s, steps: mine } of list) {
    const level = Math.max(...mine.map((x) => x.level)) as 1 | 2;
    const phone = staffPhone(s.id);
    if (!phone) { await writeLog(SYSTEM, { action: "escalation_sms", detail: `Could not text ${s.name} (${ROLE_WORD[level]}): no phone number on their tower account` }); continue; }
    const capKey = `smsn:${s.id}:${hour}`;
    const sent = (await dbGet<number>("tower", capKey)) ?? 0;
    if (sent >= settings.escalation.smsPerHour) { await writeLog(SYSTEM, { action: "escalation_sms", detail: `Did not text ${s.name}: ${settings.escalation.smsPerHour} escalation texts already this hour` }); continue; }
    await dbSet("tower", capKey, sent + 1);
    const m = await notify(phone, smsText(mine, level, origin), "escalation", mine.find((x) => x.p.orderId)?.p.orderId, "system", true);
    await writeLog(SYSTEM, { action: "escalation_sms", detail: `Texted ${s.name} (${ROLE_WORD[level]}) about ${mine.length} escalated problem${mine.length === 1 ? "" : "s"}${m.status === "test" ? " (test mode: kept in Messages, not sent)" : m.status === "failed" ? `, but it failed: ${m.error ?? "unknown reason"}` : ""}` });
  }
}
