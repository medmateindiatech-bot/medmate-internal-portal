import { handle, json, readJson, requirePhone } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { storeRxFile } from "@/server/rx";

/** Stores a prescription photo or PDF for the signed-in customer. The app then attaches the returned file id to its prescription. */
export const POST = handle(async (req) => {
  const phone = await requirePhone();
  await rateLimit("rx-upload", phone, 20, 60 * 60_000, "Too many uploads. Please try again in an hour.");
  await rateLimit("rx-upload-ip", clientIp(req), 60, 60 * 60_000);
  const b = (await readJson(req)) as { dataUrl?: unknown };
  const fileId = await storeRxFile(phone, b.dataUrl);
  return json({ ok: true, fileId });
});
