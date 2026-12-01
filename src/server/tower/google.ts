import { randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { HttpError } from "../http";

/**
 * "Sign in with Google" for control tower staff (spec item 11). Staff use their company Google account; two-step
 * login is enforced by the Google Workspace policy (Admin console → Security → 2-Step Verification → Enforce).
 * The account must be listed in TOWER_STAFF with its "email". Settings:
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   an OAuth "Web application" client (Google Cloud console)
 *   GOOGLE_HD                                 your Workspace domain, e.g. medmate.in (only accounts on it may sign in)
 *   TOWER_ALLOW_PIN=1                         keep PIN sign-in working too (otherwise Google only, once configured)
 * Authorised redirect URI to add on the client: <site>/api/tower/google/callback
 */
export const googleOn = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const pinAllowed = () => !googleOn() || process.env.TOWER_ALLOW_PIN === "1";

const STATE = "mm_gstate";
const live = () => !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
export function siteUrl(req: Request) {
  if (process.env.URL) return process.env.URL.replace(/\/$/, "");
  const h = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  return `${req.headers.get("x-forwarded-proto") ?? (h.startsWith("localhost") ? "http" : "https")}://${h}`;
}

export async function googleStartUrl(req: Request) {
  if (!googleOn()) throw new HttpError(404, "Google sign-in is not set up");
  const state = randomBytes(16).toString("base64url");
  (await cookies()).set(STATE, state, { httpOnly: true, sameSite: "lax", secure: live(), path: "/api/tower/google", maxAge: 600 });
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: `${siteUrl(req)}/api/tower/google/callback`, response_type: "code",
    scope: "openid email profile", state, prompt: "select_account", ...(process.env.GOOGLE_HD ? { hd: process.env.GOOGLE_HD } : {}),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Checks the state, swaps the code for Google's ID token, and returns the verified email. */
export async function googleFinish(req: Request): Promise<string> {
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const want = jar.get(STATE)?.value ?? "";
  jar.delete(STATE);
  const got = q.get("state") ?? "";
  if (!want || want.length !== got.length || !timingSafeEqual(Buffer.from(want), Buffer.from(got))) throw new HttpError(400, "Sign-in expired. Try again.");
  const code = q.get("code");
  if (!code) throw new HttpError(400, q.get("error") === "access_denied" ? "Google sign-in was cancelled" : "Google didn't send a sign-in code");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${siteUrl(req)}/api/tower/google/callback`, grant_type: "authorization_code" }),
  }).catch(() => null);
  const d = (await r?.json().catch(() => null)) as { id_token?: string } | null;
  if (!r?.ok || !d?.id_token) throw new HttpError(502, "Google sign-in failed. Try again.");
  // The token came straight from Google's token endpoint over TLS, so its contents can be trusted (OpenID Connect 3.1.3.7).
  const claims = JSON.parse(Buffer.from(d.id_token.split(".")[1] ?? "", "base64url").toString()) as { iss?: string; aud?: string; exp?: number; email?: string; email_verified?: boolean; hd?: string };
  if (!["https://accounts.google.com", "accounts.google.com"].includes(claims.iss ?? "") || claims.aud !== process.env.GOOGLE_CLIENT_ID || (claims.exp ?? 0) * 1000 < Date.now()) throw new HttpError(401, "Google sign-in could not be verified");
  if (!claims.email || !claims.email_verified) throw new HttpError(401, "Your Google email isn't verified");
  if (process.env.GOOGLE_HD && claims.hd !== process.env.GOOGLE_HD) throw new HttpError(403, `Use your ${process.env.GOOGLE_HD} account`);
  return claims.email;
}
