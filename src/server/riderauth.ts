import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { HttpError } from "./http";

/**
 * Rider accounts. Each rider has their own ID and PIN, set up once MedMate has checked their identity, driving
 * licence and vehicle papers, so trips, cash and concerns are tied to a known person (and the Karnataka platform
 * gig workers law's registration and welfare-fee records have someone to point to).
 *
 * Accounts come from RIDER_STAFF, a JSON list:
 *   [{"id":"r-imran","name":"Imran Pasha","phone":"98xxxxxxxx","pinSha256":"<sha256 of PIN>","dl":"KA0120190001234","vehicle":"KA01AB1234"}]
 * Locally, without RIDER_STAFF, two demo riders work (shown on the sign-in screen).
 *
 * The old shared key (RIDER_SECRET plus a typed name and phone) still works locally, or on a deployment with
 * RIDER_ALLOW_KEY=1, until every rider has an account.
 */
export type RiderUser = { id: string; name: string; phone: string };
type Account = RiderUser & { pin?: string; pinSha256?: string };

const live = () => !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const DEMO_RIDERS: (RiderUser & { pin: string })[] = [
  { id: "rider-imran", name: "Imran Pasha (demo)", phone: "9845011122", pin: "9999" },
  { id: "rider-deepa", name: "Deepa N (demo)", phone: "9741033344", pin: "9999" },
];

function directory(): Account[] {
  const raw = process.env.RIDER_STAFF;
  if (!raw) return live() ? [] : DEMO_RIDERS;
  try {
    const list = JSON.parse(raw) as Partial<Account>[];
    if (!Array.isArray(list)) return [];
    return list.flatMap((a) => {
      const phone = typeof a.phone === "string" ? a.phone.replace(/\D/g, "").slice(-10) : "";
      if (typeof a.id !== "string" || typeof a.name !== "string" || phone.length !== 10) return [];
      if (live() && typeof a.pinSha256 !== "string") return [];
      return [{ id: a.id.trim().toLowerCase().slice(0, 40), name: a.name.slice(0, 60), phone, pinSha256: a.pinSha256, pin: live() ? undefined : a.pin }];
    });
  } catch { return []; }
}
export const ridersSetUp = () => directory().length > 0;
export const riderKeyAllowed = () => !live() || process.env.RIDER_ALLOW_KEY === "1";

export function checkRiderPin(id: string, pin: string): RiderUser | null {
  const a = directory().find((x) => x.id === id.trim().toLowerCase());
  if (!a) return null;
  const want = Buffer.from(a.pinSha256 ?? (a.pin ? sha(a.pin) : ""));
  const got = Buffer.from(sha(pin));
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { id: a.id, name: a.name, phone: a.phone };
}

const COOKIE = "mm_rider";
const HOURS = 16; // a long shift
function secret() {
  const s = process.env.TOWER_SECRET || process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (live()) throw new HttpError(503, "Sign-in is not set up on this deployment (SESSION_SECRET)");
  return "medmate-local-tower-secret-not-for-production";
}
const sign = (body: string) => createHmac("sha256", "rider:" + secret()).update(body).digest("base64url");

export async function startRiderSession(u: RiderUser) {
  const body = Buffer.from(JSON.stringify({ i: u.id, exp: Date.now() + HOURS * 3600e3 })).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: "strict", secure: live(), path: "/", maxAge: HOURS * 3600 });
}
export async function endRiderSession() { (await cookies()).delete(COOKIE); }

export async function currentRider(): Promise<RiderUser | null> {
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
    return a ? { id: a.id, name: a.name, phone: a.phone } : null;
  } catch { return null; }
}
