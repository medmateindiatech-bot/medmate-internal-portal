import { assistantGate, handle, HttpError, json, readJson } from "@/server/http";
import { sessionPhone } from "@/server/session";
import { tick, tickAll } from "@/server/assistant";

/**
 * Runs the reminder and escalation engine. A scheduled job calls it every 5 minutes with the TICK_SECRET header;
 * a signed-in family can also run it for their own account.
 */
export const POST = handle(async (req) => {
  assistantGate();
  await readJson(req).catch(() => null);
  const secret = process.env.TICK_SECRET;
  if (secret && req.headers.get("x-tick-secret") === secret) return json({ ok: true, ...(await tickAll()) });
  const phone = await sessionPhone();
  if (!phone) throw new HttpError(401, "Not allowed");
  return json({ ok: true, ...(await tick(phone)) });
});
