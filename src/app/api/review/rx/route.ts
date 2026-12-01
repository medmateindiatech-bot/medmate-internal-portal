import { handle, HttpError, json } from "@/server/http";
import { retryOnConflict } from "@/server/user";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireReviewer } from "@/server/review";
import { decideRx, pendingRx } from "@/server/rx";

/** The queue of prescriptions waiting for a pharmacist or doctor. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 120, 10 * 60_000);
  requireReviewer(req);
  return json({ items: await pendingRx() });
});

/** A decision on one prescription: `{ phone, rxId, decision: "verified" | "rejected", by, reg?, note?, meds? }`. */
export const POST = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 120, 10 * 60_000);
  requireReviewer(req);
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  const phone = typeof b.phone === "string" ? b.phone : "";
  const rxId = typeof b.rxId === "string" ? b.rxId : "";
  const by = typeof b.by === "string" ? b.by.trim().slice(0, 80) : "";
  const decision = b.decision === "verified" || b.decision === "rejected" ? b.decision : null;
  if (!phone || !rxId || !decision) throw new HttpError(400, "phone, rxId and decision are required");
  if (!by) throw new HttpError(400, "Enter the reviewer's name");
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 300) : "";
  if (decision === "rejected" && !note) throw new HttpError(400, "Tell the customer why it was not accepted");
  const meds = Array.isArray(b.meds) ? b.meds.filter((x): x is string => typeof x === "string").slice(0, 40) : undefined;
  await retryOnConflict(() => decideRx({ phone, rxId, decision, by, reg: typeof b.reg === "string" ? b.reg.trim().slice(0, 40) : "", note, meds }));
  return json({ ok: true });
});
