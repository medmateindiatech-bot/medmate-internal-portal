import { assistantGate, handle, HttpError, json, requireDevice } from "@/server/http";
import { buildSync, loadOps, saveOps } from "@/server/assistant";

/** The next 7 days of reminders, the words to say, announcements and emergency settings. */
export const GET = handle(async (req) => {
  assistantGate();
  const { phone, deviceId } = await requireDevice(req);
  const data = await buildSync(phone, deviceId);
  if (!data) throw new HttpError(404, "This device was removed");
  const ops = await loadOps(phone);
  ops.lastSeen[deviceId] = Date.now();
  await saveOps(phone, ops);
  return json(data);
});
