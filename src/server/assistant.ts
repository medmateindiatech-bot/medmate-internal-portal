import { createHash, randomBytes, randomInt } from "crypto";
import { dbDel, dbGet, dbKeys, dbSet, keyOf } from "./db";
import { loadUser, saveUser, usersWhere, type UserDoc } from "./user";
import { EMPTY_ASSISTANT, groupKey, groupsOn, memberName, prefsOf, speech, ttsTag, type Announcement, type Assistant, type AssistantEvent, type Contact, type EventType, type Refill, type DeviceInfo } from "@/lib/assistant";
import { daysLeft, type DoseStatus, type Med, type Member } from "@/lib/family";

/* ---- time: reminders are for people in India, so everything is worked out in IST ---- */
const IST = 5.5 * 3600e3;
const pad = (n: number) => String(n).padStart(2, "0");
export function istParts(ms: number) {
  const d = new Date(ms + IST);
  return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, hm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}
export const istMs = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`);
const addDays = (date: string, n: number) => istParts(istMs(date, "12:00") + n * 864e5).date;

/* ---- server-only state for an account ---- */
export type OutboxItem = { id: string; at: number; channel: "sms" | "whatsapp" | "call" | "app"; to: string; text: string };
export type Ops = {
  /** Highest escalation step already done for each reminder: 1 app, 2 text, 3 call */
  esc: Record<string, number>;
  announcements: Announcement[];
  refills: Refill[];
  /** medId → when its refill was last announced */
  notified: Record<string, number>;
  lastSeen: Record<string, number>;
  offlineSent: Record<string, number>;
  sos: { id: string; at: number; deviceId?: string } | null;
  outbox: OutboxItem[];
};
const EMPTY_OPS: Ops = { esc: {}, announcements: [], refills: [], notified: {}, lastSeen: {}, offlineSent: {}, sos: null, outbox: [] };
export const loadOps = async (phone: string): Promise<Ops> => ({ ...EMPTY_OPS, ...((await dbGet<Ops>("ops", keyOf(phone))) ?? {}) });
export const saveOps = (phone: string, o: Ops) => dbSet("ops", keyOf(phone), o);

const id = (p: string) => p + randomBytes(5).toString("hex");

/* ---- event log ---- */
export async function addEvent(phone: string, type: EventType, text: string, extra: { memberId?: string; channel?: string } = {}) {
  const k = keyOf(phone);
  const cur = (await dbGet<{ list: AssistantEvent[] }>("events", k)) ?? { list: [] };
  cur.list.unshift({ id: id("e"), at: Date.now(), type, text, ...extra });
  cur.list = cur.list.slice(0, 300);
  await dbSet("events", k, cur);
}
export async function listEvents(phone: string, n = 40) {
  return ((await dbGet<{ list: AssistantEvent[] }>("events", keyOf(phone))) ?? { list: [] }).list.slice(0, n);
}

/* ---- reading what the app saved ---- */
export type Snapshot = { assistant: Assistant; meds: Med[]; family: Member[]; medLog: Record<string, DoseStatus>; selfName: string };
export function snapshot(doc: UserDoc): Snapshot {
  const d = doc.data as Record<string, unknown>;
  const profile = (d.profile ?? {}) as { name?: string };
  return {
    assistant: { ...EMPTY_ASSISTANT, ...((d.assistant as Assistant) ?? {}) },
    meds: Array.isArray(d.meds) ? (d.meds as Med[]) : [],
    family: Array.isArray(d.family) ? (d.family as Member[]) : [],
    medLog: (d.medLog as Record<string, DoseStatus>) ?? {},
    selfName: profile.name?.trim().split(/\s+/)[0] ?? "",
  };
}

/** Mark doses taken or skipped on the account, the same way the app does (stock goes down one dose when taken). */
export async function applyDoses(phone: string, keys: string[], status: DoseStatus | null) {
  const doc = await loadUser(phone);
  if (!doc) return;
  const d = doc.data as { meds?: Med[]; medLog?: Record<string, DoseStatus> };
  const meds = Array.isArray(d.meds) ? [...d.meds] : [];
  const log = { ...(d.medLog ?? {}) };
  for (const key of keys) {
    const before = log[key];
    if (before === status || (before === undefined && status === null)) continue;
    if (status) log[key] = status; else delete log[key];
    const used = (status === "taken" ? 1 : 0) - (before === "taken" ? 1 : 0);
    const medId = key.split("|")[0];
    const i = meds.findIndex((m) => m.id === medId);
    if (used && i >= 0) meds[i] = { ...meds[i], left: Math.max(0, meds[i].left - used * meds[i].perDose) };
  }
  doc.data = { ...doc.data, meds, medLog: log };
  doc.rev += 1;
  doc.updatedAt = Date.now();
  await saveUser(doc);
}

/* ---- pairing and device tokens ---- */
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export type Pairing = { serial: string; secretHash: string; exp: number; model: string; claim?: { phone: string; deviceId: string; token: string } };

export async function registerDevice(serial: string, model: string) {
  const old = await dbGet<{ code: string }>("pairing", `serial:${serial}`);
  if (old) await dbDel("pairing", old.code);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code = String(randomInt(100000, 1000000));
    if (!(await dbGet("pairing", code))) break;
  }
  const secret = randomBytes(16).toString("hex");
  await dbSet("pairing", code, { serial, secretHash: sha(secret), exp: Date.now() + 15 * 60e3, model } satisfies Pairing);
  await dbSet("pairing", `serial:${serial}`, { code });
  return { code, secret, expiresInSec: 900 };
}

export async function deviceStatus(serial: string, secret: string) {
  const ref = await dbGet<{ code: string }>("pairing", `serial:${serial}`);
  if (!ref) return { paired: false, expired: true as const };
  const p = await dbGet<Pairing>("pairing", ref.code);
  if (!p || p.secretHash !== sha(secret)) return null;
  if (p.claim) {
    await dbDel("pairing", ref.code);
    await dbDel("pairing", `serial:${serial}`);
    return { paired: true as const, token: p.claim.token };
  }
  if (p.exp < Date.now()) return { paired: false, expired: true as const };
  return { paired: false, expired: false as const, expiresInSec: Math.round((p.exp - Date.now()) / 1000) };
}

/** The signed-in family claims a device by the code on its screen. */
export async function claimDevice(phone: string, code: string, info: { name: string; room: string; memberIds: string[] }): Promise<DeviceInfo | null> {
  const p = await dbGet<Pairing>("pairing", code);
  if (!p || p.exp < Date.now() || p.claim) return null;
  const doc = await loadUser(phone);
  if (!doc) return null;
  const snap = snapshot(doc);
  if (snap.assistant.devices.length >= 5) return null;
  const deviceId = id("d");
  const token = randomBytes(24).toString("hex");
  const device: DeviceInfo = { id: deviceId, name: info.name.slice(0, 40) || "MedMate Assistant", room: info.room.slice(0, 30), memberIds: info.memberIds.slice(0, 10), pairedAt: Date.now(), model: p.model };
  await dbSet("devices", `tok:${sha(token)}`, { phone, deviceId });
  await dbSet("devices", `dev:${deviceId}`, { tokHash: sha(token) });
  await dbSet("pairing", code, { ...p, claim: { phone, deviceId, token } });
  doc.data = { ...doc.data, assistant: { ...snap.assistant, devices: [...snap.assistant.devices, device] } };
  doc.rev += 1;
  doc.updatedAt = Date.now();
  await saveUser(doc);
  await addEvent(phone, "device_paired", `${device.name} was connected${device.room ? ` in ${device.room}` : ""}.`);
  return device;
}

export async function deviceFromToken(token: string): Promise<{ phone: string; deviceId: string } | null> {
  if (!token || token.length < 20) return null;
  return dbGet("devices", `tok:${sha(token)}`);
}
export async function revokeDevice(deviceId: string) {
  const ref = await dbGet<{ tokHash: string }>("devices", `dev:${deviceId}`);
  if (ref) await dbDel("devices", `tok:${ref.tokHash}`);
  await dbDel("devices", `dev:${deviceId}`);
}

/* ---- what a device downloads: the next 7 days, spoken in each person’s language ---- */
export async function buildSync(phone: string, deviceId: string) {
  const doc = await loadUser(phone);
  if (!doc) return null;
  const snap = snapshot(doc);
  const device = snap.assistant.devices.find((d) => d.id === deviceId);
  if (!device) return null;
  const ops = await loadOps(phone);
  const now = Date.now();
  const today = istParts(now).date;
  const people = device.memberIds.map((mid) => {
    const p = prefsOf(snap.assistant, mid);
    return { memberId: mid, name: memberName(mid, snap.family, snap.selfName), lang: p.lang, tts: ttsTag(p.lang), voice: p.voice, clipId: p.voice === "family" ? p.clipId ?? null : null };
  });
  const reminders = [];
  for (let n = 0; n < 7; n++) {
    const date = addDays(today, n);
    for (const person of people) {
      for (const g of groupsOn(snap.meds, person.memberId, date)) {
        const names = g.meds.map((m) => m.name);
        const [h, m] = g.time.split(":").map(Number);
        const time = `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`;
        reminders.push({
          key: g.key, memberId: person.memberId, name: person.name, date, time: g.time, at: istMs(date, g.time), meds: names,
          done: g.doseKeys.every((k) => snap.medLog[k]),
          say: speech("remind", person.lang as never, { name: person.name, time, meds: names }),
          again: speech("again", person.lang as never, { name: person.name, meds: names }),
          thanks: speech("thanks", person.lang as never, { name: person.name }),
          later: speech("later", person.lang as never, { name: person.name }),
        });
      }
    }
  }
  const contacts = snap.assistant.contacts.map((c) => ({ name: c.name, relation: c.relation }));
  return {
    serverTime: now, device: { id: device.id, name: device.name }, rev: doc.rev, people, reminders,
    announcements: ops.announcements.filter((a) => !a.memberId || device.memberIds.includes(a.memberId)),
    emergency: { countdown: snap.assistant.countdown, contacts, say: Object.fromEntries(people.map((p) => [p.memberId, { sos: speech("sos", p.lang as never), cancelled: speech("cancelled", p.lang as never), tts: p.tts }])) },
    sos: ops.sos,
  };
}

/* ---- the reminder and escalation engine ---- */
const minutesOf = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
const inQuiet = (hm: string, from: string, to: string) => { const x = minutesOf(hm), a = minutesOf(from), b = minutesOf(to); return a <= b ? x >= a && x < b : x >= a || x < b; };

function notify(ops: Ops, channel: OutboxItem["channel"], to: string, text: string) {
  // Messages and calls are only queued here. Real sending needs a WhatsApp, SMS and telephony provider account.
  ops.outbox.unshift({ id: id("o"), at: Date.now(), channel, to, text });
  ops.outbox = ops.outbox.slice(0, 100);
}

export async function tick(phone: string, nowMs = Date.now()) {
  const doc = await loadUser(phone);
  if (!doc) return { escalations: 0 };
  const snap = snapshot(doc);
  if (snap.assistant.devices.length === 0) return { escalations: 0 };
  const ops = await loadOps(phone);
  const { date: today, hm: nowHm } = istParts(nowMs);
  const contacts: Contact[] = snap.assistant.contacts;
  let count = 0;
  const handled = new Set<string>();
  const assignedMembers = new Set(snap.assistant.devices.flatMap((d) => d.memberIds));

  for (const mid of assignedMembers) {
    const prefs = prefsOf(snap.assistant, mid);
    const name = memberName(mid, snap.family, snap.selfName);
    for (const date of [addDays(today, -1), today]) {
      for (const g of groupsOn(snap.meds, mid, date)) {
        const elapsed = (nowMs - istMs(date, g.time)) / 60e3;
        if (elapsed < prefs.appAfter || elapsed > 240) continue;
        if (g.doseKeys.every((k) => snap.medLog[k])) { ops.esc[g.key] = 99; continue; }
        handled.add(g.key);
        // A dose that was marked taken and then un-marked starts its alert ladder again.
        if (ops.esc[g.key] === 99) ops.esc[g.key] = 0;
        const done = ops.esc[g.key] ?? 0;
        const medNames = g.meds.map((m) => m.name).join(", ");
        const when = `${g.time}`;
        if (done < 1 && elapsed >= prefs.appAfter) {
          ops.esc[g.key] = 1; count++;
          notify(ops, "app", "family", `${name} has not taken ${medNames} (due ${when}).`);
          await addEvent(phone, "escalation", `${name} has not marked ${medNames} (due ${when}). App alert sent.`, { memberId: mid, channel: "app" });
        }
        if ((ops.esc[g.key] ?? 0) < 2 && elapsed >= prefs.textAfter) {
          ops.esc[g.key] = 2; count++;
          for (const c of contacts) notify(ops, "whatsapp", c.phone, `MedMate: ${name} has not taken ${medNames} (due ${when}). Please check on them.`);
          await addEvent(phone, "escalation", `Message queued to ${contacts.length || "no"} contact${contacts.length === 1 ? "" : "s"} about ${name}.`, { memberId: mid, channel: "whatsapp" });
        }
        if ((ops.esc[g.key] ?? 0) < 3 && elapsed >= prefs.callAfter) {
          if (inQuiet(nowHm, prefs.quietFrom, prefs.quietTo)) continue;
          ops.esc[g.key] = 3; count++;
          const first = contacts[0];
          if (first) notify(ops, "call", first.phone, `Call ${first.name}: ${name} has not taken ${medNames}.`);
          await addEvent(phone, "escalation", first ? `Call queued to ${first.name} about ${name}.` : `${name} still has not taken ${medNames}. No emergency contact is set for a call.`, { memberId: mid, channel: "call" });
        }
      }
    }
  }

  // Refill reminders: tell the elder and ask the family, once a day per medicine.
  const lead = snap.assistant.refillLead;
  for (const m of snap.meds) {
    if (!assignedMembers.has(m.memberId)) continue;
    const d = daysLeft(m);
    if (d === null || d > lead) continue;
    if (ops.refills.some((r) => r.medId === m.id && r.status === "pending")) continue;
    if (nowMs - (ops.notified[m.id] ?? 0) < 20 * 3600e3) continue;
    ops.notified[m.id] = nowMs; count++;
    const p = prefsOf(snap.assistant, m.memberId);
    const nm = memberName(m.memberId, snap.family, snap.selfName);
    ops.refills.unshift({ id: id("r"), medId: m.id, medName: m.name, productId: m.productId, memberId: m.memberId, daysLeft: d, at: nowMs, status: "pending" });
    ops.announcements.push({ id: id("a"), kind: "refill", memberId: m.memberId, lang: p.lang, at: nowMs, text: speech("refill", p.lang, { name: nm, med: m.name, days: d }) });
    await addEvent(phone, "refill_due", `${m.name} for ${nm} will last about ${d} more day${d === 1 ? "" : "s"}. Refill drafted for your approval.`, { memberId: m.memberId });
  }

  // Device offline while a dose is due.
  for (const dev of snap.assistant.devices) {
    const seen = ops.lastSeen[dev.id];
    if (!seen || nowMs - seen < 30 * 60e3) continue;
    const due = dev.memberIds.some((mid) => groupsOn(snap.meds, mid, today).some((g) => g.time <= nowHm));
    if (due && nowMs - (ops.offlineSent[dev.id] ?? 0) > 6 * 3600e3) {
      ops.offlineSent[dev.id] = nowMs; count++;
      await addEvent(phone, "device_offline", `${dev.name} has not been online for 30 minutes. Reminders still play from its saved copy.`);
    }
  }

  ops.refills = ops.refills.slice(0, 40);
  ops.announcements = ops.announcements.filter((a) => nowMs - a.at < 24 * 3600e3);
  for (const k of Object.keys(ops.esc)) if (!handled.has(k) && ops.esc[k] === 99 && Math.random() < 0.01) delete ops.esc[k];
  await saveOps(phone, ops);
  return { escalations: count };
}

export async function tickAll() {
  let users = 0, esc = 0;
  for (const doc of await usersWhere("jsonb_typeof(value->'data'->'assistant'->'devices') = 'array' and jsonb_array_length(value->'data'->'assistant'->'devices') > 0")) {
    const a = (doc?.data as { assistant?: Assistant } | undefined)?.assistant;
    if (!doc || !a || a.devices.length === 0) continue;
    users++;
    esc += (await tick(doc.phone)).escalations;
  }
  return { users, escalations: esc };
}

/** Remove everything stored about an account’s devices, voice clips and events. */
export async function purgeAssistant(phone: string, doc: UserDoc | null) {
  const a = (doc?.data as { assistant?: Assistant } | undefined)?.assistant;
  for (const d of a?.devices ?? []) await revokeDevice(d.id);
  for (const p of Object.values(a?.prefs ?? {})) if (p.clipId) await dbDel("clips", p.clipId);
  await dbDel("ops", keyOf(phone));
  await dbDel("events", keyOf(phone));
}
export { groupKey };
