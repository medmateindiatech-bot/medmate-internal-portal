import { createHash, randomBytes } from "crypto";
import { dbDel, dbGet, dbKeys, dbSet } from "./db";
import { LIMITS } from "@/lib/data";
import { HttpError } from "./http";
import { loadUser, saveUser, usersWhere, type UserDoc } from "./user";

/** A prescription file as stored: who sent it, the bytes (base64) and their SHA-256 (to spot the same file reused). */
export type RxFile = { phone: string; mime: string; b64: string; at: number; sha?: string };

export const MAX_RX_BYTES = 8 * 1024 * 1024;
const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);

/** Checks the bytes really are an image or a PDF, whatever the browser called them. */
function sniff(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.subarray(4, 8).toString() === "ftyp") return "image/heic";
  if (buf.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return null;
}

/** Stores an uploaded prescription from a data URL. Returns the file id. */
export async function storeRxFile(phone: string, dataUrl: unknown): Promise<string> {
  if (typeof dataUrl !== "string") throw new HttpError(400, "No file was sent");
  const m = /^data:([a-z0-9.+/-]+)(?:;[a-z0-9=.+-]+)*;base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!m || !MIMES.has(m[1].toLowerCase())) throw new HttpError(400, "Send a photo (JPG, PNG, WEBP, HEIC) or a PDF");
  if (m[2].length > Math.ceil(MAX_RX_BYTES / 3) * 4) throw new HttpError(413, "That file is too large. Photos are resized in the app; keep a PDF under 4 MB.");
  const buf = Buffer.from(m[2], "base64");
  const mime = sniff(buf);
  if (!mime) throw new HttpError(400, "That file does not look like a photo or a PDF");
  const id = "f" + randomBytes(10).toString("hex");
  await dbSet("rx", id, { phone, mime, b64: m[2], at: Date.now(), sha: createHash("sha256").update(buf).digest("hex") } satisfies RxFile);
  return id;
}

export const loadRxFile = (id: string) => (/^f[0-9a-f]{20}$/.test(id) ? dbGet<RxFile>("rx", id) : Promise.resolve(null));

/** The SHA-256 of a stored file, worked out (and saved) once for files uploaded before it was recorded. */
async function fileSha(id: string): Promise<string | null> {
  const f = await loadRxFile(id);
  if (!f) return null;
  if (f.sha) return f.sha;
  const sha = createHash("sha256").update(Buffer.from(f.b64, "base64")).digest("hex");
  await dbSet("rx", id, { ...f, sha });
  return sha;
}

/** Where else this exact file was used: every approval is indexed by the file's hash ("compliance" / rxsha:<hash>). */
type RxUse = { phone: string; rxId: string; at: number; by: string };
const tail = (phone: string) => `+91 ••••••${phone.slice(-4)}`;
async function otherUses(sha: string | null, phone: string) {
  if (!sha) return [];
  const uses = (await dbGet<RxUse[]>("compliance", `rxsha:${sha}`)) ?? [];
  return uses.filter((x) => x.phone !== phone).map((x) => ({ phone: tail(x.phone), at: x.at, by: x.by }));
}

/** Every prescription waiting for a decision, oldest first, with any other account that used the same file. */
export async function pendingRx() {
  const out: { phone: string; rx: Record<string, unknown>; orderIds: string[]; reused: { phone: string; at: number; by: string }[] }[] = [];
  // Only accounts holding a prescription still to decide (the database does the filtering).
  for (const u of await usersWhere("jsonb_typeof(value->'data'->'rx') = 'object' and coalesce(value->'data'->'rx'->>'status', 'pending') = 'pending'")) {
    const rx = u?.data.rx as Record<string, unknown> | null | undefined;
    if (!u || !rx || typeof rx !== "object" || (rx.status ?? "pending") !== "pending") continue;
    const orders = Array.isArray(u.data.orders) ? (u.data.orders as { id: string; rxId?: string }[]) : [];
    const sha = typeof rx.fileId === "string" ? await fileSha(rx.fileId) : null;
    out.push({ phone: u.phone, rx, orderIds: orders.filter((o) => o.rxId === rx.id).map((o) => o.id), reused: await otherUses(sha, u.phone) });
  }
  return out.sort((a, b) => Number(a.rx.at ?? 0) - Number(b.rx.at ?? 0));
}

export type Decision = {
  phone: string; rxId: string; decision: "verified" | "rejected"; note?: string; meds?: string[];
  /** The signed-in pharmacist or doctor (from the Rx desk session, never typed). */
  reviewer: { id: string; name: string; reg: string; role: string };
  /** Who wrote the prescription and the date on it (uploads). E-prescriptions: the reviewing doctor, today. */
  prescriber?: { name: string; reg: string };
  rxDate?: string;
  /** Approving a file another account already used needs a reason. */
  reuseNote?: string;
};

const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);

/**
 * Records the decision on the account. On "verified", orders waiting for this prescription start moving; on
 * "rejected", they keep waiting and the customer sees the note. An approval needs the prescriber's name and
 * registration number and the date on the prescription, which must be within the validity period (compliance.json
 * "limits.rxValidDays"); approving a file already used on another account needs a written reason.
 */
export async function decideRx(d: Decision) {
  const u = await loadUser(d.phone);
  const rx = u?.data.rx as Record<string, unknown> | null | undefined;
  if (!u || !rx || rx.id !== d.rxId) throw new HttpError(404, "That prescription is no longer on the account");
  if ((rx.status ?? "pending") !== "pending") throw new HttpError(409, `Already ${rx.status}`);
  const now = Date.now();
  const next: Record<string, unknown> = {
    ...rx, status: d.decision, verifiedAt: now, note: d.note ?? "", by: d.reviewer.name,
    doctor: { name: d.reviewer.name, reg: d.reviewer.reg }, reviewer: { id: d.reviewer.id, role: d.reviewer.role },
  };
  let sha: string | null = null;
  if (d.decision === "verified") {
    const e = rx.kind === "e";
    const prescriber = e ? { name: d.reviewer.name, reg: d.reviewer.reg } : d.prescriber;
    const rxDate = e ? ymd(now) : d.rxDate ?? "";
    if (!prescriber?.name || !prescriber.reg) throw new HttpError(400, "Enter the prescribing doctor's name and registration number from the prescription");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rxDate)) throw new HttpError(400, "Enter the date written on the prescription");
    const written = Date.parse(`${rxDate}T00:00:00+05:30`);
    if (written > now + 864e5) throw new HttpError(400, "The prescription date is in the future");
    const validUntil = written + LIMITS.rxValidDays * 864e5;
    if (validUntil < now) throw new HttpError(400, `This prescription is older than ${LIMITS.rxValidDays} days. Ask the customer for a current one.`);
    sha = typeof rx.fileId === "string" ? await fileSha(rx.fileId) : null;
    if ((await otherUses(sha, d.phone)).length && !d.reuseNote) throw new HttpError(409, "This same file was already used on another account. Write why it is right to approve it again, or reject it.");
    Object.assign(next, { prescriber, rxDate, validUntil, ...(d.reuseNote ? { reuseNote: d.reuseNote } : {}) });
  }
  if (d.meds && d.meds.length) next.meds = d.meds;
  const orders = Array.isArray(u.data.orders) ? (u.data.orders as Record<string, unknown>[]) : [];
  u.data.orders = orders.map((o) => (o.rxId === d.rxId && d.decision === "verified" ? { ...o, rxPending: false, at: now } : o));
  u.data.rx = next;
  u.rev += 1;
  u.updatedAt = now;
  await saveUser(u);
  if (sha) {
    const key = `rxsha:${sha}`;
    const uses = (await dbGet<RxUse[]>("compliance", key)) ?? [];
    await dbSet("compliance", key, [...uses, { phone: d.phone, rxId: d.rxId, at: now, by: d.reviewer.name }].slice(-50));
  }
}

/**
 * Removes every file this customer uploaded when they delete the account, including ones no longer listed on it
 * (removed from their list, or uploaded and never attached). Scans the bucket, which is fine at the current scale.
 * A failure is not swallowed: the account stays, so the customer is not told it is gone while files remain.
 */
export async function purgeRxFiles(phone: string) {
  for (const id of await dbKeys("rx")) {
    const f = await dbGet<RxFile>("rx", id);
    if (f?.phone === phone) await dbDel("rx", id);
  }
}
