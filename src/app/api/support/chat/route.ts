import { handle, json, readJson, requirePhone } from "@/server/http";
import { customerSays, myThread } from "@/server/chat";
import { rateLimit } from "@/server/ratelimit";

/** The signed-in customer's support chat. */
export const GET = handle(async () => json(await myThread(await requirePhone())));

/** `{ text, orderId? }` sends a message to MedMate support. */
export const POST = handle(async (req) => {
  const phone = await requirePhone();
  await rateLimit("chat", phone, 60, 60 * 60_000, "Too many messages. Please wait a few minutes.");
  const b = (await readJson(req)) as { text?: unknown; orderId?: unknown };
  await customerSays(phone, b.text, b.orderId);
  return json({ ok: true });
});
