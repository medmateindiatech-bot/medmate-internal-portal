import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { HttpError } from "./http";

/**
 * Sign-in for the Rx desk (/review). Every person has their own account, so each prescription decision carries the
 * name and registration number of the pharmacist who made it (Drugs Rules: prescription medicines are dispensed by
 * or under a registered pharmacist).
 *
 *   pharmacist  registered pharmacist: decides prescriptions, and everything a desk member does
 *   doctor      registered medical practitioner: decides prescriptions (e-prescriptions after a call)
 *   desk        MedMate desk staff: live orders, requests, returns; cannot decide prescriptions
 *
 * Accounts come from REVIEW_STAFF, a JSON list:
 *   [{"id":"rx-anita","name":"Anita Rao","role":"pharmacist","reg":"KAPC/12345","pinSha256":"<sha256 of PIN>"}]
 * Pharmacists and doctors without a registration number are refused. Locally, without REVIEW_STAFF, two demo
 * accounts work (shown on the sign-in screen).
 *
 * The old shared key (REVIEW_SECRET in the `x-review-secret` header) still opens the desk locally, or on a deployment
 * with REVIEW_ALLOW_KEY=1, but only as "desk": it can never approve a prescription.
 */
export type ReviewRole = "pharmacist" | "doctor" | "desk";
export type Reviewer = { id: string; name: string; role: ReviewRole; reg: string };
type Account = Reviewer & { pin?: string; pinSha256?: string };

export const REVIEW_ROLE_NAME: Record<ReviewRole, string> = { pharmacist: "Registered pharmacist", doctor: "Doctor", desk: "Desk staff" };

const live = () => !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const DEMO_REVIEWERS: (Reviewer & { pin: string })[] = [
  { id: "rx-pharmacist", name: "Anita Rao (demo)", role: "pharmacist", reg: "KSPC-DEMO-0001", pin: "7777" },
  { id: "rx-desk", name: "Ravi K (demo)", role: "desk", reg: "", pin: "8888" },
];

function directory(): Account[] {
  const raw = process.env.REVIEW_STAFF;
  if (!raw) return live() ? [] : DEMO_REVIEWERS;
  try {
    const list = JSON.parse(raw) as Partial<Account>[];
    if (!Array.isArray(list)) return [];
    return list.flatMap((a) => {
      const role = (["pharmacist", "doctor", "desk"] as const).find((r) => r === a.role);
      if (typeof a.id !== "string" || typeof a.name !== "string" || !role) return [];
      const reg = typeof a.reg === "string" ? a.reg.trim().slice(0, 40) : "";
      if (role !== "desk" && !reg) return [];
      if (live() && typeof a.pinSha256 !== "string") return [];
      return [{ id: a.id.trim().toLowerCase().slice(0, 40), name: a.name.slice(0, 60), role, reg, pinSha256: a.pinSha256, pin: live() ? undefined : a.pin }];
    });
  } catch { return []; }
}
export const reviewStaffSetUp = () => directory().length > 0;
export const keyAllowed = () => !live() || process.env.REVIEW_ALLOW_KEY === "1";

export function checkReviewPin(id: string, pin: string): Reviewer | null {
  const a = directory().find((x) => x.id === id.trim().toLowerCase());
  if (!a) return null;
  const want = Buffer.from(a.pinSha256 ?? (a.pin ? sha(a.pin) : ""));
  const got = Buffer.from(sha(pin));
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { id: a.id, name: a.name, role: a.role, reg: a.reg };
}

const COOKIE = "mm_review";
const HOURS = 12;
function secret() {
  const s = process.env.TOWER_SECRET || process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (live()) throw new HttpError(503, "Sign-in is not set up on this deployment (SESSION_SECRET)");
  return "medmate-local-tower-secret-not-for-production";
}
const sign = (body: string) => createHmac("sha256", "review:" + secret()).update(body).digest("base64url");

export async function startReviewSession(u: Reviewer) {
  const body = Buffer.from(JSON.stringify({ i: u.id, exp: Date.now() + HOURS * 3600e3 })).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: "strict", secure: live(), path: "/", maxAge: HOURS * 3600 });
}
export async function endReviewSession() { (await cookies()).delete(COOKIE); }

export async function currentReviewer(): Promise<Reviewer | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { i?: unknown; exp?: unknown };
    if (typeof p.i !== "string" || typeof p.exp !== "number" || p.exp <= Date.now()) return null;
    const a = directory().find((x) => x.id === p.i);
    return a ? { id: a.id, name: a.name, role: a.role, reg: a.reg } : null;
  } catch { return null; }
}

/** The old shared key, if this deployment still allows it. Opens the desk as "desk" only. */
function byKey(req: Request): Reviewer | null {
  const got = req.headers.get("x-review-secret");
  if (!got || !keyAllowed()) return null;
  const want = process.env.REVIEW_SECRET || (live() ? "" : "medmate-review-dev");
  if (!want || want.length < 8) return null;
  const a = Buffer.from(want), b = Buffer.from(got);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "Wrong review key");
  return { id: "review-key", name: "Review key", role: "desk", reg: "" };
}

/**
 * The signed-in Rx desk member. `need: "rx"` also requires a pharmacist or doctor with a registration number, for
 * anything that decides a prescription.
 */
export async function requireReviewer(req: Request, need?: "rx"): Promise<Reviewer> {
  const me = (await currentReviewer()) ?? byKey(req);
  if (!me) throw new HttpError(401, "Sign in to the Rx desk");
  if (need === "rx" && (me.role === "desk" || !me.reg)) throw new HttpError(403, "Only a registered pharmacist or doctor can decide a prescription");
  return me;
}
