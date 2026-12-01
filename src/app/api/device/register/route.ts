import { assistantGate, handle, HttpError, json, readJson } from "@/server/http";
import { registerDevice } from "@/server/assistant";

/** A device that has never been paired asks for a code to show on its screen. */
export const POST = handle(async (req) => {
  assistantGate();
  const b = (await readJson(req)) as { serial?: unknown; model?: unknown };
  if (typeof b.serial !== "string" || !/^[A-Za-z0-9_-]{6,40}$/.test(b.serial)) throw new HttpError(400, "A serial number is required");
  const r = await registerDevice(b.serial, typeof b.model === "string" ? b.model.slice(0, 40) : "MedMate Assistant One");
  return json(r);
});
