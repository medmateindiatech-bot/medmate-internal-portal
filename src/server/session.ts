import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

const NAME = "mm_session";
const DAYS = 30;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  // Never fall back to a known key on a real deployment.
  if (process.env.NETLIFY || process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return "medmate-local-dev-secret-not-for-production";
}
const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

/**
 * The cookie carries the phone, an expiry and the account's session epoch. Bumping the epoch on the account
 * ("sign out everywhere", account deletion) makes every cookie issued before it invalid.
 */
export async function startSession(phone: string, epoch: number) {
  const body = Buffer.from(JSON.stringify({ p: phone, e: epoch, exp: Date.now() + DAYS * 864e5 })).toString("base64url");
  (await cookies()).set(NAME, `${body}.${sign(body)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86400,
  });
}

export async function endSession() {
  (await cookies()).delete(NAME);
}

export type Session = { phone: string; epoch: number };

/** The signed session, or null when the cookie is missing, tampered with or expired. The epoch is checked by the caller. */
export async function readSession(): Promise<Session | null> {
  const raw = (await cookies()).get(NAME)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof p.p !== "string" || typeof p.exp !== "number" || p.exp <= Date.now()) return null;
    return { phone: p.p, epoch: typeof p.e === "number" ? p.e : 0 };
  } catch { return null; }
}

/** The signed-in phone number, or null. Checks the account's session epoch so revoked sessions are refused. */
export async function sessionPhone(): Promise<string | null> {
  const s = await readSession();
  if (!s) return null;
  const { loadUser } = await import("./user");
  const u = await loadUser(s.phone);
  if (!u || (u.sessionEpoch ?? 0) !== s.epoch) return null;
  return s.phone;
}

/** Blocks cross-site form posts: a state-changing request must come from this same site. */
export function sameOrigin(req: Request) {
  const o = req.headers.get("origin");
  if (!o) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try { return new URL(o).host === host; } catch { return false; }
}
