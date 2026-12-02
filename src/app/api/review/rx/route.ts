import { handle, HttpError, json } from "@/server/http";
import { retryOnConflict } from "@/server/user";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { requireReviewer } from "@/server/review";
import { decideRx, pendingRx } from "@/server/rx";
import { writeLog } from "@/server/tower/service";
import { LIMITS } from "@/lib/data";

/** The queue of prescriptions waiting for a pharmacist or doctor. */
export const GET = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 120, 10 * 60_000);
  const me = await requireReviewer(req);
  return json({ items: await pendingRx(), me: { name: me.name, role: me.role, reg: me.reg, canDecide: me.role !== "desk" && !!me.reg }, rxValidDays: LIMITS.rxValidDays });
});

const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/**
 * A decision on one prescription: `{ phone, rxId, decision: "verified" | "rejected", note?, meds?, prescriber?: { name,
 * reg }, rxDate?: "YYYY-MM-DD", reuseNote? }`. Who decided comes from the sign-in, never from the request.
 */
export const POST = handle(async (req) => {
  await rateLimit("review-ip", clientIp(req), 120, 10 * 60_000);
  const me = await requireReviewer(req, "rx");
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { throw new HttpError(400, "Invalid JSON"); }
  const phone = str(b.phone, 15);
  const rxId = str(b.rxId, 40);
  const decision = b.decision === "verified" || b.decision === "rejected" ? b.decision : null;
  if (!phone || !rxId || !decision) throw new HttpError(400, "phone, rxId and decision are required");
  const note = str(b.note, 300);
  if (decision === "rejected" && !note) throw new HttpError(400, "Tell the customer why it was not accepted");
  const meds = Array.isArray(b.meds) ? b.meds.filter((x): x is string => typeof x === "string").slice(0, 40) : undefined;
  const p = (b.prescriber ?? {}) as Record<string, unknown>;
  await retryOnConflict(() => decideRx({
    phone, rxId, decision, note, meds,
    reviewer: { id: me.id, name: me.name, reg: me.reg, role: me.role },
    prescriber: { name: str(p.name, 80), reg: str(p.reg, 40) }, rxDate: str(b.rxDate, 10), reuseNote: str(b.reuseNote, 200),
  }));
  await writeLog({ id: `review:${me.id}`, name: me.name, role: me.role === "doctor" ? "Doctor" : "Registered pharmacist" }, {
    action: decision === "verified" ? "rx_verified" : "rx_rejected", detail: `Prescription ${rxId} ${decision}${b.reuseNote ? " (file used on another account: " + str(b.reuseNote, 120) + ")" : ""}`,
  });
  return json({ ok: true });
});
