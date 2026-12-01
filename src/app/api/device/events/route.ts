import { assistantGate, handle, HttpError, json, readJson, requireDevice } from "@/server/http";
import { addEvent, applyDoses, loadOps, saveOps, tick, snapshot, type OutboxItem } from "@/server/assistant";
import { loadUser } from "@/server/user";
import { memberName, prefsOf, speech } from "@/lib/assistant";
import { randomBytes } from "crypto";

/**
 * Things the device reports: it spoke a reminder, the elder pressed Taken or Later, nobody answered,
 * the Help button was pressed or cancelled, or a heartbeat. Every report also marks the device as seen
 * and lets the engine check for escalations.
 */
export const POST = handle(async (req) => {
  assistantGate();
  const { phone, deviceId } = await requireDevice(req);
  const b = (await readJson(req)) as { type?: unknown; key?: unknown; announcementId?: unknown; memberId?: unknown };
  const type = String(b.type ?? "");
  if (!["spoke", "taken", "later", "none", "sos", "sos_cancel", "ack", "heartbeat"].includes(type)) throw new HttpError(400, "Unknown event");
  const key = typeof b.key === "string" ? b.key.slice(0, 80) : "";
  const doc = await loadUser(phone);
  if (!doc) throw new HttpError(404, "Account not found");
  const snap = snapshot(doc);
  const ops = await loadOps(phone);
  ops.lastSeen[deviceId] = Date.now();
  const [mid, date, time] = key.split("|");
  const name = memberName(mid ?? "", snap.family, snap.selfName);
  const group = mid && date && time ? snap.meds.filter((m) => m.memberId === mid) : [];
  const meds = group.filter((m) => m.times.includes(time)).map((m) => m.name).join(", ");

  if (type === "spoke") await addEvent(phone, "reminder", `${name} was reminded: ${meds || "medicines"} (${time}).`, { memberId: mid });
  else if (type === "later") await addEvent(phone, "later", `${name} asked to be reminded later (${time}).`, { memberId: mid });
  else if (type === "none") await addEvent(phone, "no_answer", `${name} did not answer the ${time} reminder.`, { memberId: mid });
  else if (type === "taken") {
    const keys = group.filter((m) => m.times.includes(time)).map((m) => `${m.id}|${date}|${time}`);
    await saveOps(phone, { ...ops, esc: { ...ops.esc, [key]: 99 } });
    await applyDoses(phone, keys, "taken");
    await addEvent(phone, "taken", `${name} took ${meds || "their medicines"} (${time}).`, { memberId: mid });
    const o2 = await loadOps(phone); Object.assign(ops, o2);
  } else if (type === "ack" && typeof b.announcementId === "string") ops.announcements = ops.announcements.filter((a) => a.id !== b.announcementId);
  else if (type === "sos") {
    const mem = typeof b.memberId === "string" ? b.memberId : snap.assistant.devices.find((d) => d.id === deviceId)?.memberIds[0] ?? "self";
    const who = memberName(mem, snap.family, snap.selfName);
    const card = [snap.family.find((f) => f.id === mem)?.allergies, snap.family.find((f) => f.id === mem)?.conditions].filter(Boolean).join("; ");
    ops.sos = { id: "s" + randomBytes(4).toString("hex"), at: Date.now(), deviceId };
    const text = `MedMate SOS: ${who} pressed the Help button.${card ? ` Medical card: ${card}.` : ""} Please call now.`;
    const out: OutboxItem[] = [];
    snap.assistant.contacts.forEach((c, i) => {
      out.push({ id: "o" + randomBytes(4).toString("hex"), at: Date.now(), channel: "sms", to: c.phone, text });
      out.push({ id: "o" + randomBytes(4).toString("hex"), at: Date.now() + i, channel: "call", to: c.phone, text: `Call ${c.name} about ${who}'s SOS` });
    });
    ops.outbox = [...out.reverse(), ...ops.outbox].slice(0, 100);
    await addEvent(phone, "sos", `${who} pressed the Help button. ${snap.assistant.contacts.length ? `Alerts queued to ${snap.assistant.contacts.length} contact${snap.assistant.contacts.length === 1 ? "" : "s"}.` : "No emergency contacts are set."}`, { memberId: mem });
  } else if (type === "sos_cancel") await addEvent(phone, "sos_cancel", `The Help button was cancelled within the countdown. No alert was sent.`);
  await saveOps(phone, ops);
  const t = await tick(phone);
  return json({ ok: true, ...t });
});
