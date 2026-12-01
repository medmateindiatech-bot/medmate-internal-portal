import { randomBytes } from "crypto";
import { dbDel, dbGet, dbKeys, dbSet } from "./db";
import { HttpError } from "./http";
import { loadUser, saveUser, usersWhere, type UserDoc } from "./user";

/** A prescription file as stored: who sent it and the bytes, base64. */
export type RxFile = { phone: string; mime: string; b64: string; at: number };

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
  await dbSet("rx", id, { phone, mime, b64: m[2], at: Date.now() } satisfies RxFile);
  return id;
}

export const loadRxFile = (id: string) => (/^f[0-9a-f]{20}$/.test(id) ? dbGet<RxFile>("rx", id) : Promise.resolve(null));

/** Every prescription waiting for a decision, oldest first. Scans all accounts, which is fine at the current scale. */
export async function pendingRx() {
  const out: { phone: string; rx: Record<string, unknown>; orderIds: string[] }[] = [];
  // Only accounts holding a prescription still to decide (the database does the filtering).
  for (const u of await usersWhere("jsonb_typeof(value->'data'->'rx') = 'object' and coalesce(value->'data'->'rx'->>'status', 'pending') = 'pending'")) {
    const rx = u?.data.rx as Record<string, unknown> | null | undefined;
    if (!u || !rx || typeof rx !== "object" || (rx.status ?? "pending") !== "pending") continue;
    const orders = Array.isArray(u.data.orders) ? (u.data.orders as { id: string; rxId?: string }[]) : [];
    out.push({ phone: u.phone, rx, orderIds: orders.filter((o) => o.rxId === rx.id).map((o) => o.id) });
  }
  return out.sort((a, b) => Number(a.rx.at ?? 0) - Number(b.rx.at ?? 0));
}

export type Decision = { phone: string; rxId: string; decision: "verified" | "rejected"; by: string; reg?: string; note?: string; meds?: string[] };

/**
 * Records the reviewer's decision on the account. On "verified", orders waiting for this prescription start moving;
 * on "rejected", they keep waiting and the customer sees the note.
 */
export async function decideRx(d: Decision) {
  const u = await loadUser(d.phone);
  const rx = u?.data.rx as Record<string, unknown> | null | undefined;
  if (!u || !rx || rx.id !== d.rxId) throw new HttpError(404, "That prescription is no longer on the account");
  if ((rx.status ?? "pending") !== "pending") throw new HttpError(409, `Already ${rx.status}`);
  const now = Date.now();
  const next: Record<string, unknown> = { ...rx, status: d.decision, verifiedAt: now, doctor: { name: d.by, reg: d.reg ?? "" }, note: d.note ?? "", by: d.by };
  if (d.meds && d.meds.length) next.meds = d.meds;
  const orders = Array.isArray(u.data.orders) ? (u.data.orders as Record<string, unknown>[]) : [];
  u.data.orders = orders.map((o) => (o.rxId === d.rxId && d.decision === "verified" ? { ...o, rxPending: false, at: now } : o));
  u.data.rx = next;
  u.rev += 1;
  u.updatedAt = now;
  await saveUser(u);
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
