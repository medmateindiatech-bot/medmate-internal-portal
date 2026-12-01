import { dbDel, dbGet, dbSet, keyOf } from "@/server/db";
import { handle, HttpError, json, readJson } from "@/server/http";
import { startSession } from "@/server/session";
import { createUser, loadUser } from "@/server/user";
import { CODE_LENGTH, hashCode, MAX_TRIES, validPhone, type Otp } from "@/server/otp";
import { clientIp, rateLimit } from "@/server/ratelimit";

const codeRe = new RegExp(`^\\d{${CODE_LENGTH}}$`);

export const POST = handle(async (req) => {
  const body = (await readJson(req)) as { phone?: unknown; code?: unknown };
  if (!validPhone(body.phone) || typeof body.code !== "string" || !codeRe.test(body.code)) throw new HttpError(400, `Enter the ${CODE_LENGTH}-digit code`);
  await rateLimit("verify-ip", clientIp(req), 60, 60 * 60_000, "Too many attempts from this connection. Please try again later.");
  const key = keyOf(body.phone);
  const rec = await dbGet<Otp>("otp", key);
  if (!rec || rec.exp < Date.now()) throw new HttpError(400, "That code has expired. Ask for a new one.");
  if (rec.tries >= MAX_TRIES) throw new HttpError(429, "Too many wrong tries. Ask for a new code.");
  // Count the try before comparing, so parallel guesses cannot share one "free" attempt.
  await dbSet("otp", key, { ...rec, tries: rec.tries + 1 });
  if (rec.hash !== hashCode(rec.salt, body.phone, body.code)) throw new HttpError(400, "That code is not right");
  await dbDel("otp", key);
  let user = await loadUser(body.phone);
  const isNew = !user;
  if (!user) user = await createUser(body.phone);
  await startSession(user.phone, user.sessionEpoch ?? 0);
  return json({ ok: true, isNew, rev: user.rev, data: user.data });
});
