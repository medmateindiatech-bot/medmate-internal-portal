import { logConsent } from "@/server/compliance";
import { dbDel, keyOf } from "@/server/db";
import { handle, HttpError, json, readJson, requirePhone } from "@/server/http";
import { sanitize } from "@/server/schema";
import { endSession } from "@/server/session";
import { ConflictError, loadUser, saveUser } from "@/server/user";
import { purgeAssistant } from "@/server/assistant";
import { purgeRxFiles } from "@/server/rx";
import { clientIp, rateLimit } from "@/server/ratelimit";

/** The signed-in customer's saved data. */
export const GET = handle(async () => {
  const phone = await requirePhone();
  const u = await loadUser(phone);
  if (!u) throw new HttpError(401, "Account not found");
  return json({ phone: u.phone, rev: u.rev, data: u.data });
});

/** Saves changes. `baseRev` is the revision the app last saw; if another device saved since, the newer data is returned instead. */
export const PUT = handle(async (req) => {
  const phone = await requirePhone();
  await rateLimit("me-put", phone, 240, 60 * 60_000);
  const body = (await readJson(req)) as { baseRev?: unknown; data?: unknown };
  const u = await loadUser(phone);
  if (!u) throw new HttpError(401, "Account not found");
  if (typeof body.baseRev !== "number") throw new HttpError(400, "baseRev is required");
  if (body.baseRev !== u.rev) return json({ conflict: true, rev: u.rev, data: u.data }, 409);
  const s = sanitize(body.data);
  if (!s.ok) throw new HttpError(400, s.error);
  const consentBefore = u.data.consent;
  u.data = { ...u.data, ...s.data };
  u.rev += 1;
  u.updatedAt = Date.now();
  try { await saveUser(u); }
  catch (e) {
    // Someone (staff, a rider, another device) saved between our read and our write: hand the app the newer data.
    if (!(e instanceof ConflictError)) throw e;
    const now = await loadUser(phone);
    return json({ conflict: true, rev: now?.rev ?? 0, data: now?.data ?? {} }, 409);
  }
  // Proof of consent (DPDP Act): every change to the customer's choices is kept with its time and notice version.
  if ("consent" in s.data) await logConsent(phone, consentBefore, u.data.consent).catch((e) => console.error("consent log:", e));
  return json({ ok: true, rev: u.rev });
});

/** Deletes the account and everything stored for it, then signs out. */
export const DELETE = handle(async (req) => {
  const phone = await requirePhone();
  await readJson(req).catch(() => null);
  const doc = await loadUser(phone);
  await purgeAssistant(phone, doc);
  await purgeRxFiles(phone);
  await dbDel("users", keyOf(phone));
  await dbDel("otp", keyOf(phone));
  await rateLimit("me-delete", clientIp(req), 10, 60 * 60_000);
  await endSession();
  return json({ ok: true });
});
