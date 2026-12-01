import { timingSafeEqual } from "crypto";
import { HttpError } from "./http";

/**
 * Reviewers (the pharmacist or doctor who checks prescriptions) sign in with REVIEW_SECRET, sent as `x-review-secret`.
 * Locally a fixed value works so the queue can be tried without setup; a deployment must set its own.
 */
export function requireReviewer(req: Request) {
  const want = process.env.REVIEW_SECRET || (process.env.NETLIFY || process.env.NODE_ENV === "production" ? "" : "medmate-review-dev");
  const got = req.headers.get("x-review-secret") ?? "";
  if (!want || want.length < 8) throw new HttpError(503, "Review is not set up on this deployment (REVIEW_SECRET)");
  const a = Buffer.from(want);
  const b = Buffer.from(got);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "Wrong review key");
}
