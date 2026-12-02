import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { HttpError } from "../http";
import { PHARMACIES } from "@/lib/data";

/**
 * Sign-in for the pharmacy dashboard (/store). Each account belongs to one pharmacy and has a role:
 *   owner       everything, including opening and closing the store
 *   pharmacist  everything an owner can do on orders, and the only role that signs off prescription items
 *   counter     accepts, packs and hands over; cannot sign off prescription items
 * Accounts come from PHARMACY_STAFF, a JSON list:
 *   [{"id":"hf-meena","name":"Meena Rao","role":"pharmacist","ph":"hf","pinSha256":"<sha256 of PIN>"}]
 * Locally, without PHARMACY_STAFF, each pharmacy has two demo accounts (shown on the sign-in screen).
 */
export type StoreRole = "owner" | "pharmacist" | "counter";
export type StoreUser = { id: string; name: string; role: StoreRole; ph: string };
type Account = StoreUser & { pin?: string; pinSha256?: string };

export const STORE_ROLE_NAME: Record<StoreRole, string> = { owner: "Owner", pharmacist: "Registered pharmacist", counter: "Counter staff" };

const live = () => !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const DEMO_STORE_STAFF: (StoreUser & { pin: string })[] = PHARMACIES.flatMap((p) => {
  const ph = p as typeof p & { pharmacist?: { name: string } };
  return [
    { id: `${p.id}-pharmacist`, name: ph.pharmacist?.name ?? `${p.name} pharmacist`, role: "pharmacist" as const, ph: p.id, pin: "5555" },
    { id: `${p.id}-counter`, name: `${p.name.split(" ")[0]} counter`, role: "counter" as const, ph: p.id, pin: "6666" },
  ];
});

/** Owner logins made in the tower when a pharmacy goes live (business.ts keeps this list current). */
let EXTRA: Account[] = [];
export function setExtraStoreAccounts(list: { id: string; name: string; role: StoreRole; ph: string; pinSha256: string }[]) { EXTRA = list.map((a) => ({ ...a })); }

function directory(): Account[] { return [...baseDirectory(), ...EXTRA.filter((a) => PHARMACIES.some((p) => p.id === a.ph))]; }
function baseDirectory(): Account[] {
  const raw = process.env.PHARMACY_STAFF;
  if (!raw) return live() ? [] : DEMO_STORE_STAFF;
  try {
    const list = JSON.parse(raw) as Partial<Account>[];
    if (!Array.isArray(list)) return [];
    return list.flatMap((a) => {
      const role = (["owner", "pharmacist", "counter"] as const).find((r) => r === a.role);
      if (typeof a.id !== "string" || typeof a.name !== "string" || !role || !PHARMACIES.some((p) => p.id === a.ph)) return [];
      if (live() && typeof a.pinSha256 !== "string") return [];
      return [{ id: a.id.slice(0, 40), name: a.name.slice(0, 60), role, ph: a.ph!, pinSha256: a.pinSha256, pin: live() ? undefined : a.pin }];
    });
  } catch { return []; }
}
export const storeStaffSetUp = () => directory().length > 0;

/** Signs in with a PIN; loads logins made in the tower first. */
export async function checkStorePinNow(id: string, pin: string) { await (await import("../business")).syncStores().catch(() => {}); return checkStorePin(id, pin); }
export function checkStorePin(id: string, pin: string): StoreUser | null {
  const a = directory().find((x) => x.id === id.trim().toLowerCase());
  if (!a) return null;
  const want = Buffer.from(a.pinSha256 ?? (a.pin ? sha(a.pin) : ""));
  const got = Buffer.from(sha(pin));
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { id: a.id, name: a.name, role: a.role, ph: a.ph };
}

const COOKIE = "mm_store";
const HOURS = 14; // a full shift at the counter
function secret() {
  const s = process.env.TOWER_SECRET || process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (live()) throw new HttpError(503, "Sign-in is not set up on this deployment (SESSION_SECRET)");
  return "medmate-local-tower-secret-not-for-production";
}
const sign = (body: string) => createHmac("sha256", "store:" + secret()).update(body).digest("base64url");

export async function startStoreSession(u: StoreUser) {
  const body = Buffer.from(JSON.stringify({ i: u.id, exp: Date.now() + HOURS * 3600e3 })).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: "strict", secure: live(), path: "/", maxAge: HOURS * 3600 });
}
export async function endStoreSession() { (await cookies()).delete(COOKIE); }

export async function currentStoreUser(): Promise<StoreUser | null> {
  await (await import("../business")).syncStores().catch(() => {});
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
    return a ? { id: a.id, name: a.name, role: a.role, ph: a.ph } : null;
  } catch { return null; }
}
export async function requireStoreUser(): Promise<StoreUser> {
  const u = await currentStoreUser();
  if (!u) throw new HttpError(401, "Sign in to the pharmacy dashboard");
  return u;
}
