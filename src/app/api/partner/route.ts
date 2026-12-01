import { randomBytes } from "crypto";
import { dbGet, dbSet } from "@/server/db";
import { handle, HttpError, json, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";

export type Lead = { id: string; shop: string; phone: string; area: string; at: number; ip: string };

/** A pharmacy asking to join. Saved for the team to call back; listed on the review page. */
export const POST = handle(async (req) => {
  await rateLimit("partner-ip", clientIp(req), 5, 60 * 60_000, "Too many requests. Please try again later.");
  const b = (await readJson(req)) as { shop?: unknown; phone?: unknown; area?: unknown };
  const shop = typeof b.shop === "string" ? b.shop.trim().slice(0, 120) : "";
  const phone = typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
  const area = typeof b.area === "string" ? b.area.trim().slice(0, 120) : "";
  if (shop.length < 3) throw new HttpError(400, "Enter the pharmacy name");
  if (!/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, "Enter a valid 10-digit mobile number");
  const all = (await dbGet<Lead[]>("leads", "all")) ?? [];
  if (all.some((l) => l.phone === phone && Date.now() - l.at < 7 * 864e5)) return json({ ok: true, again: true });
  all.unshift({ id: "L" + randomBytes(4).toString("hex"), shop, phone, area, at: Date.now(), ip: clientIp(req) });
  await dbSet("leads", "all", all.slice(0, 2000));
  return json({ ok: true });
});
