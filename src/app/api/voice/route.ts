import { randomBytes } from "crypto";
import { dbDel, dbSet } from "@/server/db";
import { assistantGate, handle, HttpError, json, readJson, requirePhone } from "@/server/http";
import { snapshot } from "@/server/assistant";
import { loadUser } from "@/server/user";

/** Save a short voice message recorded by a family member. Stored as a clip the device can play. */
export const POST = handle(async (req) => {
  assistantGate();
  const phone = await requirePhone();
  const b = (await readJson(req)) as { memberId?: unknown; dataUrl?: unknown; seconds?: unknown; replace?: unknown };
  if (typeof b.memberId !== "string" || typeof b.dataUrl !== "string") throw new HttpError(400, "memberId and dataUrl are required");
  const m = /^data:(audio\/[a-z0-9.+-]+)(?:;[a-z0-9=.+-]+)*;base64,([A-Za-z0-9+/=]+)$/i.exec(b.dataUrl);
  if (!m) throw new HttpError(400, "That is not an audio recording");
  if (m[2].length > 600_000) throw new HttpError(413, "That recording is too long. Keep it under 30 seconds.");
  const doc = await loadUser(phone);
  if (!doc) throw new HttpError(401, "Account not found");
  snapshot(doc);
  const clipId = "c" + randomBytes(8).toString("hex");
  await dbSet("clips", clipId, { phone, memberId: b.memberId, mime: m[1], b64: m[2], seconds: Math.min(60, Number(b.seconds) || 0), at: Date.now() });
  if (typeof b.replace === "string" && b.replace) await dbDel("clips", b.replace);
  return json({ ok: true, clipId });
});
