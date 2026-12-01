import { assistantGate, handle, HttpError, json, readJson, requirePhone } from "@/server/http";
import { addEvent, loadOps, saveOps, snapshot } from "@/server/assistant";
import { loadUser } from "@/server/user";
import { memberName, prefsOf, speech } from "@/lib/assistant";
import { randomBytes } from "crypto";

/** Make the device say a test reminder to one person. */
export const POST = handle(async (req) => {
  assistantGate();
  const phone = await requirePhone();
  const b = (await readJson(req)) as { memberId?: unknown };
  if (typeof b.memberId !== "string") throw new HttpError(400, "memberId is required");
  const doc = await loadUser(phone);
  if (!doc) throw new HttpError(401, "Account not found");
  const snap = snapshot(doc);
  if (!snap.assistant.devices.some((d) => d.memberIds.includes(b.memberId as string))) throw new HttpError(400, "No device is set up for this person");
  const p = prefsOf(snap.assistant, b.memberId);
  const ops = await loadOps(phone);
  ops.announcements.push({ id: "a" + randomBytes(4).toString("hex"), kind: "test", memberId: b.memberId, lang: p.lang, at: Date.now(), text: speech("test", p.lang, { name: memberName(b.memberId, snap.family, snap.selfName) }) });
  await saveOps(phone, ops);
  await addEvent(phone, "test", `A test reminder was sent to the device for ${memberName(b.memberId, snap.family, snap.selfName)}.`, { memberId: b.memberId });
  return json({ ok: true });
});
