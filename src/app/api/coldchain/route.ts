import { timingSafeEqual } from "crypto";
import { handle, HttpError, json, readJson } from "@/server/http";
import { deviceReading } from "@/server/compliance";

/**
 * Readings from cold-box data loggers: `POST { box, temp }` with header `x-device-key: <COLDCHAIN_KEY>`. The reading
 * lands on every live order packed in that box; outside 2–8 °C shows on the control tower at once (E17).
 * Off unless COLDCHAIN_KEY (16+ characters) is set.
 */
export const POST = handle(async (req) => {
  const want = process.env.COLDCHAIN_KEY ?? "";
  if (want.length < 16) throw new HttpError(404, "Not found");
  const a = Buffer.from(want), b = Buffer.from(req.headers.get("x-device-key") ?? "");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "Wrong device key");
  const body = (await readJson(req)) as { box?: unknown; temp?: unknown };
  const n = await deviceReading(typeof body.box === "string" ? body.box : "", Number(body.temp));
  return json({ ok: true, orders: n });
});
