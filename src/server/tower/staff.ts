import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { HttpError } from "../http";

/**
 * Staff sign-in for the Order Control Tower. Each person has their own account and PIN, so every action carries a
 * real name (the review desk shares one key and asks people to type their name).
 *
 * Accounts come from TOWER_STAFF, a JSON list:
 *   [{"id":"asha","name":"Asha R","role":"agent","pinSha256":"<sha256 hex of the PIN>"}]
 * Removing someone from the list signs them out on their next request. Locally, without TOWER_STAFF, four demo
 * accounts work so the tower can be tried with no setup. A deployment without TOWER_STAFF refuses every sign-in.
 */

export type Role = "agent" | "lead" | "manager" | "support";
export type Staff = { id: string; name: string; role: Role };
type Account = Staff & { pinSha256?: string; pin?: string; phone?: string; email?: string };

export const ROLE_NAME: Record<Role, string> = { agent: "Desk agent", lead: "Shift lead", manager: "City manager", support: "Support (view only)" };

/** What each role may do. Checked on the server for every action; the screens only hide what is not allowed. */
export const CAN = {
  act: ["agent", "lead", "manager"],
  cancel: ["lead", "manager"],
  closeStore: ["lead", "manager"],
  handover: ["lead", "manager"],
  revealPhone: ["agent", "lead", "manager", "support"],
} as const satisfies Record<string, readonly Role[]>;
export const can = (s: Staff, what: keyof typeof CAN) => (CAN[what] as readonly Role[]).includes(s.role);

/** Goodwill MedMate Money each role may give per action, in rupees. Above this a higher role must do it. */
export const CREDIT_LIMIT: Record<Role, number> = { support: 0, agent: 50, lead: 200, manager: 500 };

const live = () => !!(process.env.NETLIFY || process.env.NODE_ENV === "production");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Demo accounts for local work only. PINs are shown on the local sign-in screen. */
export const DEMO_STAFF: (Staff & { pin: string; phone: string; email: string })[] = [
  { id: "asha", name: "Asha R", role: "agent", pin: "1111", phone: "9000011111", email: "asha@example.com" },
  { id: "vikram", name: "Vikram S", role: "lead", pin: "2222", phone: "9000022222", email: "vikram@example.com" },
  { id: "meera", name: "Meera K", role: "manager", pin: "3333", phone: "9000033333", email: "meera@example.com" },
  { id: "sana", name: "Sana P", role: "support", pin: "4444", phone: "9000044444", email: "sana@example.com" },
];

function directory(): Account[] {
  const raw = process.env.TOWER_STAFF;
  if (!raw) return live() ? [] : DEMO_STAFF;
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.flatMap((x) => {
      const a = x as Partial<Account>;
      const role = (["agent", "lead", "manager", "support"] as const).find((r) => r === a.role);
      if (typeof a.id !== "string" || typeof a.name !== "string" || !role) return [];
      // Plain PINs are allowed only for local work; a deployment must store the hash.
      if (live() && typeof a.pinSha256 !== "string") return [];
      return [{ id: a.id.slice(0, 40), name: a.name.slice(0, 60), role, pinSha256: a.pinSha256, pin: live() ? undefined : a.pin,
        phone: typeof a.phone === "string" ? a.phone.replace(/\D/g, "").slice(-10) : undefined, email: typeof a.email === "string" ? a.email.trim().toLowerCase() : undefined }];
    });
  } catch { return []; }
}

export const staffSetUp = () => directory().length > 0;

/** The account if the PIN matches, else null. Compares hashes in constant time. */
export function checkPin(id: string, pin: string): Staff | null {
  const a = directory().find((x) => x.id === id.trim().toLowerCase());
  if (!a) return null;
  const want = Buffer.from(a.pinSha256 ?? (a.pin ? sha(a.pin) : ""), "utf8");
  const got = Buffer.from(sha(pin), "utf8");
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { id: a.id, name: a.name, role: a.role };
}

const COOKIE = "mm_staff";
const HOURS = 12;
/** Signed out after this long with no clicks or typing. Screens refreshing on their own do not count as activity. */
export const IDLE_MS = 30 * 60_000;
function secret() {
  const s = process.env.TOWER_SECRET || process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (live()) throw new HttpError(503, "The control tower is not set up on this deployment (SESSION_SECRET)");
  return "medmate-local-tower-secret-not-for-production";
}
const sign = (body: string) => createHmac("sha256", "tower:" + secret()).update(body).digest("base64url");
type Payload = { i: string; exp: number; seen: number };

async function write(p: Payload) {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: "strict", secure: live(), path: "/", maxAge: Math.max(1, Math.round((p.exp - Date.now()) / 1000)) });
}
export async function startStaffSession(s: Staff) { await write({ i: s.id, exp: Date.now() + HOURS * 3600e3, seen: Date.now() }); }
export async function endStaffSession() { (await cookies()).delete(COOKIE); }

async function readCookie(): Promise<Payload | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Partial<Payload>;
    if (typeof p.i !== "string" || typeof p.exp !== "number" || typeof p.seen !== "number") return null;
    return p as Payload;
  } catch { return null; }
}

/**
 * The signed-in staff member, or why there is none. Looks the person up again each time, so removed accounts stop
 * working at once. A session ends 12 hours after sign-in, or after 30 minutes without activity.
 */
export async function staffState(): Promise<{ staff: Staff | null; idle: boolean }> {
  const p = await readCookie();
  if (!p || p.exp <= Date.now()) return { staff: null, idle: false };
  if (Date.now() - p.seen > IDLE_MS) return { staff: null, idle: true };
  const a = directory().find((x) => x.id === p.i);
  return { staff: a ? { id: a.id, name: a.name, role: a.role } : null, idle: false };
}
export const currentStaff = async () => (await staffState()).staff;

/** Records activity (a click, typing, an action), which keeps the session open for another 30 minutes. */
export async function touchStaffSession() {
  const p = await readCookie();
  if (p && p.exp > Date.now() && Date.now() - p.seen <= IDLE_MS) await write({ ...p, seen: Date.now() });
}

export async function requireStaff(): Promise<Staff> {
  const { staff, idle } = await staffState();
  if (!staff) throw new HttpError(401, idle ? "Signed out after 30 minutes without activity. Sign in again." : "Sign in to the control tower");
  return staff;
}

/** For escalation texts: who is signed in (session not yet expired) and when they last clicked or typed. */
export async function staffPresence(): Promise<{ id: string; activeAt: number; sessionEnds: number } | null> {
  const p = await readCookie();
  return p && p.exp > Date.now() ? { id: p.i, activeAt: p.seen, sessionEnds: p.exp } : null;
}

/** The staff member's own phone (the cloud phone rings it first), or "". */
export const staffPhone = (id: string) => directory().find((a) => a.id === id)?.phone ?? "";
/** The account for a Google sign-in email, if one is set up. */
export function staffByEmail(email: string): Staff | null {
  const a = directory().find((x) => x.email && x.email === email.trim().toLowerCase());
  return a ? { id: a.id, name: a.name, role: a.role } : null;
}

/** Everyone who can sign in (no PINs), for the Settings screen. */
export const listStaff = (): Staff[] => directory().map((a) => ({ id: a.id, name: a.name, role: a.role }));
