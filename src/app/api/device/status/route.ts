import { assistantGate, handle, HttpError, json, readJson } from "@/server/http";
import { deviceStatus } from "@/server/assistant";

/** The device asks whether the family has claimed it yet. When they have, it gets its token once. */
export const POST = handle(async (req) => {
  assistantGate();
  const b = (await readJson(req)) as { serial?: unknown; secret?: unknown };
  if (typeof b.serial !== "string" || typeof b.secret !== "string") throw new HttpError(400, "serial and secret are required");
  const r = await deviceStatus(b.serial, b.secret);
  if (!r) throw new HttpError(403, "Wrong secret");
  return json(r);
});
