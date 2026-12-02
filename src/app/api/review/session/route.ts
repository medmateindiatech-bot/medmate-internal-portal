import { handle, HttpError, json, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { checkReviewPin, currentReviewer, DEMO_REVIEWERS, endReviewSession, keyAllowed, REVIEW_ROLE_NAME, reviewStaffSetUp, startReviewSession } from "@/server/review";

const local = !(process.env.NETLIFY || process.env.NODE_ENV === "production");

/** Who is signed in to the Rx desk. Locally (without REVIEW_STAFF) it also lists the demo accounts. */
export const GET = handle(async () => {
  const u = await currentReviewer();
  return json({
    user: u ? { ...u, roleName: REVIEW_ROLE_NAME[u.role] } : null, ready: reviewStaffSetUp(), key: keyAllowed(),
    demo: local && !process.env.REVIEW_STAFF ? DEMO_REVIEWERS.map((d) => ({ id: d.id, name: d.name, role: REVIEW_ROLE_NAME[d.role], pin: d.pin })) : null,
  });
});

/** `{ id, pin }` signs in. Ten wrong tries in 15 minutes from one address locks sign-in for a while. */
export const POST = handle(async (req) => {
  const b = (await readJson(req)) as { id?: unknown; pin?: unknown };
  if (!reviewStaffSetUp()) throw new HttpError(503, "No Rx desk accounts are set up (REVIEW_STAFF)");
  await rateLimit("review-login", clientIp(req), 10, 15 * 60_000, "Too many tries. Wait 15 minutes and try again.");
  const u = checkReviewPin(typeof b.id === "string" ? b.id.slice(0, 40) : "", typeof b.pin === "string" ? b.pin.slice(0, 20) : "");
  if (!u) throw new HttpError(401, "Staff ID or PIN is not right");
  await startReviewSession(u);
  return json({ user: { ...u, roleName: REVIEW_ROLE_NAME[u.role] } });
});

export const DELETE = handle(async () => { await endReviewSession(); return json({ ok: true }); });
