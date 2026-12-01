import type { MedRequest, RequestStatus } from "@/lib/requests";
import { dbGet, dbKeys } from "./db";
import { HttpError } from "./http";
import { loadUser, saveUser, usersWhere, type UserDoc } from "./user";

const OPEN: RequestStatus[] = ["submitted", "checking", "available", "confirmed"];

type StoredRx = { id?: string; status?: string; fileId?: string; history?: StoredRx[] };

/** Finds a prescription by id in the account's stored rx: the top one or its `history` (see encodeRx in store.tsx). */
function findRx(raw: unknown, id: string | null | undefined): StoredRx | null {
  if (!id || !raw || typeof raw !== "object") return null;
  const top = raw as StoredRx;
  if (top.id === id) return top;
  return Array.isArray(top.history) ? top.history.find((r) => r && r.id === id) ?? null : null;
}

/** "Request a medicine" asks still needing the team or the customer, oldest first, across all accounts. */
export async function openRequests() {
  const out: { phone: string; request: MedRequest; address: Record<string, unknown> | null; rxStatus: string | null; rxFileId: string | null }[] = [];
  for (const u of await usersWhere("jsonb_typeof(value->'data'->'requests') = 'array' and jsonb_array_length(value->'data'->'requests') > 0")) {
    const requests = Array.isArray(u.data.requests) ? (u.data.requests as MedRequest[]) : [];
    const addresses = Array.isArray(u.data.addresses) ? (u.data.addresses as Record<string, unknown>[]) : [];
    for (const r of requests) {
      if (!r || typeof r.id !== "string" || !OPEN.includes(r.status)) continue;
      const rx = findRx(u.data.rx, r.rxId);
      out.push({
        phone: u.phone, request: r, address: addresses.find((a) => a.id === r.addressId) ?? null,
        rxStatus: rx ? (rx.status ?? "pending") : null, rxFileId: rx?.fileId ?? null,
      });
    }
  }
  return out.sort((a, b) => (a.request.at ?? 0) - (b.request.at ?? 0));
}

export type RequestAction = "checking" | "available" | "unavailable" | "delivered";
const FROM: Record<RequestAction, RequestStatus[]> = {
  checking: ["submitted"],
  available: ["submitted", "checking"],
  unavailable: ["submitted", "checking", "available"],
  delivered: ["confirmed"],
};

/** The team's answer on one request. Wrong transitions (the customer cancelled, someone else answered) are refused with 409. */
export async function answerRequest(d: { phone: string; id: string; action: RequestAction; price?: number; deliverBy?: string; pharmacy?: string; note?: string; reason?: string }) {
  const u = await loadUser(d.phone);
  const requests = Array.isArray(u?.data.requests) ? (u!.data.requests as MedRequest[]) : [];
  const r = requests.find((x) => x && x.id === d.id);
  if (!u || !r) throw new HttpError(404, "Request not found");
  if (!FROM[d.action].includes(r.status)) {
    throw new HttpError(409, r.status === "cancelled" ? "The customer cancelled this request" : `Request is ${r.status}; it cannot be marked ${d.action}`);
  }
  if (d.action === "available" && (!d.price || d.price <= 0 || !d.deliverBy)) throw new HttpError(400, "Price and delivery time are required");
  if (d.action === "unavailable" && !d.reason) throw new HttpError(400, "Tell the customer why it could not be arranged");
  // A prescription medicine is handed over only against a verified prescription.
  if (d.action === "delivered" && r.rx === "yes" && findRx(u.data.rx, r.rxId)?.status !== "verified") throw new HttpError(409, "Prescription is not verified yet. Ask the customer to attach one and verify it in the prescription queue first.");
  const now = Date.now();
  const next: MedRequest = { ...r, status: d.action, times: { ...(r.times ?? {}), [d.action]: now } };
  if (d.action === "available") {
    next.offer = { price: d.price!, deliverBy: d.deliverBy! };
    if (d.pharmacy) next.offer.pharmacy = d.pharmacy;
    if (d.note) next.offer.note = d.note;
    delete next.reason;
  }
  if (d.action === "unavailable") { next.reason = d.reason; delete next.offer; }
  u.data.requests = requests.map((x) => (x && x.id === d.id ? next : x));
  u.rev += 1;
  u.updatedAt = now;
  await saveUser(u);
  return next;
}
