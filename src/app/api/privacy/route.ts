import { handle, json, readJson, requirePhone } from "@/server/http";
import { myPrivacy, PRIVACY_KINDS, raisePrivacy } from "@/server/compliance";
import { rateLimit } from "@/server/ratelimit";
import { getSettings } from "@/server/tower/settings";

/** The signed-in customer's privacy requests and complaints, newest first, with MedMate's replies. */
export const GET = handle(async () => {
  const phone = await requirePhone();
  return json({ items: await myPrivacy(phone), kinds: PRIVACY_KINDS, days: (await getSettings()).compliance.grievanceDays });
});

/** `{ kind, text }` raises a request (see my data, correct, erase, withdraw consent, nominate) or a complaint. */
export const POST = handle(async (req) => {
  const phone = await requirePhone();
  await rateLimit("privacy", phone, 10, 24 * 3600e3, "Too many requests today. Please call support.");
  const b = (await readJson(req)) as { kind?: unknown; text?: unknown };
  const r = await raisePrivacy(phone, b.kind, b.text, (await getSettings()).compliance.grievanceDays);
  return json({ ok: true, id: r.id, dueAt: r.dueAt });
});
