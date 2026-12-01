/**
 * What the customer reads after a control tower action (spec section 7: "What the customer sees").
 * Plain words, no blame, never the agent's name, the internal note, or which pharmacy declined.
 * Staff pick a reason from a fixed list; each maps to customer wording here. "Other" says no reason at all.
 * Pure functions with no imports, tested in tests/tower-messages.test.mjs.
 */

export type MsgKind = "cancel" | "parcel" | "credit" | "delay" | "return";
export type CustomerMsg = { at: number; kind: MsgKind; text: string };

const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

const CANCEL_WHY: Record<string, string> = {
  "No pharmacy can supply it": "no nearby pharmacy could supply it",
  "No rider available": "no delivery partner was free",
  "Customer asked to cancel": "you asked us to",
  "Customer not reachable": "we couldn't reach you",
  "Address outside the delivery area": "the address is outside our delivery area",
  "Payment problem": "there was a problem with the payment",
};

const DELAY_WHY: Record<string, string> = {
  "Heavy traffic": "of heavy traffic",
  Rain: "of the rain",
  "Pharmacy busy": "the pharmacy is busy",
  "Rider changed": "we changed your delivery partner",
  "Waiting for prescription check": "your prescription is still being checked",
};

const CREDIT_WHY: Record<string, string> = {
  "Late delivery": "Sorry about the wait.",
  "Item short or removed": "Sorry about the missing item.",
  "Rider or pharmacy behaviour": "Sorry about your experience.",
  "Order cancelled by MedMate": "Sorry we couldn't complete your order.",
};

/** The whole order cancelled by MedMate. `walletBack` is MedMate Money returned; `prepaid` means a real online payment to refund. */
export function cancelText(reason: string, o: { total: number; walletBack: number; prepaid: boolean }) {
  const why = CANCEL_WHY[reason];
  const money = o.prepaid
    ? ` Your ${rupees(o.total)} will be back in 3 to 5 working days.`
    : " You won't be charged.";
  const wallet = o.walletBack > 0 ? ` ${rupees(o.walletBack)} MedMate Money is back in your wallet.` : "";
  return `We're sorry, we had to cancel your order${why ? ` because ${why}` : ""}.${money}${wallet}`;
}

/** One parcel of a two-parcel order cancelled; the rest keeps coming. */
export function parcelText(n: number, shops: string, stillComing: boolean) {
  return `Parcel ${n} from ${shops} is cancelled, and you won't pay for it.${stillComing ? " The rest of your order is still on its way." : ""}`;
}

export function creditText(reason: string, amount: number) {
  return `${CREDIT_WHY[reason] ?? "Sorry for the trouble."} We've added ${rupees(amount)} MedMate Money to your wallet.`;
}

export function delayText(reason: string) {
  const why = DELAY_WHY[reason];
  return why ? `Your order is running late because ${why}. We'll update the time as soon as we can.` : "Your order is running a little late. We'll update the time as soon as we can.";
}
