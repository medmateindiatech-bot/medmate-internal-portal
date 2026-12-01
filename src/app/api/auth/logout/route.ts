import { handle, json, readJson } from "@/server/http";
import { endSession, sessionPhone } from "@/server/session";
import { loadUser, saveUser } from "@/server/user";

/** Signs out this device. With `{ all: true }` it also invalidates every other signed-in device for the account. */
export const POST = handle(async (req) => {
  const body = ((await readJson(req).catch(() => null)) ?? {}) as { all?: unknown };
  if (body.all === true) {
    const phone = await sessionPhone();
    const u = phone ? await loadUser(phone) : null;
    if (u) { u.sessionEpoch = (u.sessionEpoch ?? 0) + 1; await saveUser(u); }
  }
  await endSession();
  return json({ ok: true });
});
