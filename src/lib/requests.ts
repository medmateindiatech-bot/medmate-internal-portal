/**
 * "Request a medicine": when no partner pharmacy nearby has a medicine, the customer asks MedMate to source it.
 * The MedMate team checks and answers on the review desk (/review); the answer lands on the customer's account.
 *
 * Lifecycle (who moves it):
 *   submitted (customer) → checking (team) → available (team: price, delivery time) → confirmed (customer) → delivered (team)
 *                                          ↘ unavailable (team: reason)
 *   cancelled (customer, any time before delivered)
 */

export type RequestStatus = "submitted" | "checking" | "available" | "unavailable" | "confirmed" | "delivered" | "cancelled";

export type MedRequest = {
  id: string;
  /** When the customer sent it */
  at: number;
  /** Catalogue id when the request started from a product page, else null */
  productId: string | null;
  /** What the customer typed or the product name */
  name: string;
  /** Strength, pack or brand details, free text */
  details: string;
  qty: number;
  /** Customer's answer: does it need a prescription? */
  rx: "yes" | "no" | "unsure";
  /** Prescription the customer attached (id from app.rxs), if any */
  rxId: string | null;
  /** "asap" = as soon as it can be arranged; otherwise a chosen date and time slot */
  when: { kind: "asap" } | { kind: "scheduled"; date: string; slot: string };
  /** Delivery address id (from app.addresses) */
  addressId: string | null;
  note: string;
  status: RequestStatus;
  /** Time of each status change, keyed by status */
  times: Partial<Record<RequestStatus, number>>;
  /** Filled by the team when available */
  offer?: { price: number; deliverBy: string; pharmacy?: string; note?: string };
  /** Filled by the team when unavailable */
  reason?: string;
};

/** Team reply promise shown to the customer. Keep it honest: a target, not a guarantee. */
export const REQUEST_REPLY = "The MedMate team checks with pharmacies and distributors and calls you back to confirm whether it can be arranged, usually within 4 hours (8 AM to 11 PM).";
/** Everyday example used on the request screens and in chat. */
export const REQUEST_EXAMPLE = "Travelling and can’t find your usual medicine in a new city? Schedule a request and our team will check and call you back to confirm if it can be arranged.";

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: "gold" | "mint" | "red" | "plain" | "forest"; sub: string }> = {
  submitted: { label: "Request sent", tone: "gold", sub: "Waiting for the MedMate team to start checking" },
  checking: { label: "Checking", tone: "gold", sub: "The team is checking with pharmacies and distributors" },
  available: { label: "Can be arranged", tone: "mint", sub: "Confirm the price and delivery time to go ahead" },
  unavailable: { label: "Not available", tone: "red", sub: "The team could not arrange it" },
  confirmed: { label: "Confirmed", tone: "forest", sub: "The team is arranging it for delivery" },
  delivered: { label: "Delivered", tone: "plain", sub: "Delivered to you" },
  cancelled: { label: "Cancelled", tone: "plain", sub: "You cancelled this request" },
};

/** Requests still needing someone to act. */
export const openRequest = (r: MedRequest) => !["unavailable", "delivered", "cancelled"].includes(r.status);
