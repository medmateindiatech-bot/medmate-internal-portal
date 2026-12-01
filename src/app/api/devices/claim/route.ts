import { assistantGate, handle, HttpError, json, readJson, requirePhone } from "@/server/http";
import { claimDevice } from "@/server/assistant";

/** The family types the code shown on the device. */
export const POST = handle(async (req) => {
  assistantGate();
  const phone = await requirePhone();
  const b = (await readJson(req)) as { code?: unknown; name?: unknown; room?: unknown; memberIds?: unknown };
  if (typeof b.code !== "string" || !/^\d{6}$/.test(b.code)) throw new HttpError(400, "Enter the 6-digit code on the device");
  const ids = Array.isArray(b.memberIds) ? b.memberIds.filter((x): x is string => typeof x === "string") : [];
  if (ids.length === 0) throw new HttpError(400, "Choose at least one person");
  const device = await claimDevice(phone, b.code, { name: typeof b.name === "string" ? b.name : "", room: typeof b.room === "string" ? b.room : "", memberIds: ids });
  if (!device) throw new HttpError(404, "That code is not right or has expired. Ask the device for a new one.");
  return json({ ok: true, device });
});
