import { createHash } from "crypto";
import { dbGet, dbSet } from "./db";
import { HttpError } from "./http";

type Window = { hits: number[] };

/** The caller's address as the CDN reports it. Falls back to "local" when there is none (dev). */
export function clientIp(req: Request) {
  const h = req.headers;
  return h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "local";
}

/**
 * Sliding-window limit stored in the database, so it holds across serverless invocations.
 * Not atomic: two requests in the same millisecond can both pass, which is fine for abuse control.
 * Throws 429 once `max` hits land inside `windowMs`.
 */
export async function rateLimit(scope: string, who: string, max: number, windowMs: number, message = "Too many requests. Please try again in a little while.") {
  const key = `${scope}:${createHash("sha256").update(who).digest("hex").slice(0, 24)}`;
  const now = Date.now();
  const rec = (await dbGet<Window>("ratelimit", key)) ?? { hits: [] };
  const hits = rec.hits.filter((t) => now - t < windowMs);
  if (hits.length >= max) throw new HttpError(429, message);
  hits.push(now);
  await dbSet("ratelimit", key, { hits });
}
