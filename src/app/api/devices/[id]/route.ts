import { assistantGate, handle, HttpError, json, readJson, requirePhone } from "@/server/http";
import { revokeDevice, snapshot } from "@/server/assistant";
import { loadUser, saveUser } from "@/server/user";

/** Unpair: the device loses access at once. */
export const DELETE = handle(async (req) => {
  assistantGate();
  const phone = await requirePhone();
  await readJson(req).catch(() => null);
  const id = new URL(req.url).pathname.split("/").pop() ?? "";
  const doc = await loadUser(phone);
  if (!doc) throw new HttpError(401, "Account not found");
  const snap = snapshot(doc);
  if (!snap.assistant.devices.some((d) => d.id === id)) throw new HttpError(404, "Device not found");
  await revokeDevice(id);
  doc.data = { ...doc.data, assistant: { ...snap.assistant, devices: snap.assistant.devices.filter((d) => d.id !== id) } };
  doc.rev += 1;
  doc.updatedAt = Date.now();
  await saveUser(doc);
  return json({ ok: true });
});
