"use client";

import type { LogLine, snapshot, TowerOrder } from "@/server/tower/service";
import type { Rule } from "@/server/tower/rules";

export type Snap = Awaited<ReturnType<typeof snapshot>>;
export type Prob = Snap["problems"][number];
export type { LogLine, TowerOrder };

export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
export const clock = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
import { dur } from "@/server/tower/rules";
export const ago = dur;

export const STAGE = ["Placed", "Packing", "Out for delivery", "Delivered"];
export const SPEED: Record<string, string> = { express: "Express", standard: "Standard", scheduled: "Scheduled" };

/** The first thing to try for each kind of problem (spec, section 5). */
export const FIX: Record<Rule, string> = {
  confirm: "Call the pharmacy, or ask the customer to switch pharmacy",
  customer: "Call the customer; remove the item if there is still no answer",
  rx: "Ping the pharmacist on the Rx desk, or offer a doctor call",
  coldtemp: "Tell the rider not to hand it over; the pharmacist decides whether to replace it. Log it in Compliance → Cold chain",
  rider: "Assign a rider, or ask Fleet for one in this area",
  pickup: "Call the pharmacy and the rider",
  gps: "Call the rider; reassign if there is no answer in 2 min",
  riderfail: "Assign a new rider, or approve return to the pharmacy",
  late: "Add a delay reason; consider a goodwill credit",
  delayed: "Watch: the customer already sees the delay",
  stuck: "Find out what happened; a shift lead cancels it or marks it delivered",
  cold: "Call the rider: deliver now, or bring it back to be re-packed cold",
  otp: "Call the customer to confirm who is at the door, then unlock the code",
  sos: "Call the rider now; call 112 if there is no answer; tell the fleet lead",
  unreachable: "Call the customer once more; approve return to the pharmacy",
  returning: "Watch: the rider is taking the sealed parcel back",
  approval: "Check the request and approve or decline it",
  storequiet: "Call the pharmacy; mark it closed if nobody is there",
  cash: "Ask the rider to deposit the cash before more cash orders",
};

/** Short names for each kind of problem, for filters and reports. */
export const RULE_NAME: Record<string, string> = {
  confirm: "Pharmacy not confirming", customer: "Waiting for customer", rx: "Prescription waiting", rider: "No rider", pickup: "Not picked up", gps: "No rider location",
  cold: "Cold-chain at risk", coldtemp: "Cold-chain temperature breach", riderfail: "Rider can't complete", unreachable: "Customer unreachable", late: "Promise at risk or late", otp: "Wrong delivery codes", sos: "Rider SOS",
  stuck: "Stuck order", approval: "Needs approval", storequiet: "Pharmacy paused", cash: "Rider cash over limit", returning: "Going back", delayed: "Delay shown",
};

export const LEVEL = {
  red: { dot: "bg-red", chip: "bg-red-bg text-red", label: "Urgent" },
  amber: { dot: "bg-gold", chip: "bg-gold-100 text-gold-ink", label: "Soon" },
  grey: { dot: "bg-line-2", chip: "bg-surface-2 text-ink-2", label: "Watching" },
} as const;

export const DELAY_REASONS = ["Heavy traffic", "Rain", "Pharmacy busy", "Rider changed", "Waiting for prescription check", "Other"];
export const CANCEL_REASONS = ["No pharmacy can supply it", "No rider available", "Customer asked to cancel", "Customer not reachable", "Address outside the delivery area", "Payment problem", "Stuck or test order", "Other"];
export const CREDIT_REASONS = ["Late delivery", "Item short or removed", "Rider or pharmacy behaviour", "Order cancelled by MedMate", "Other"];

/** Time left against the promise, as a share for the bar and a short label. */
export function promise(o: TowerOrder, now: number) {
  if (o.deadline === null) return { pct: 0, label: "Scheduled slot", late: false };
  const total = o.deadline - o.at, left = o.deadline - now;
  return { pct: Math.min(100, Math.max(0, ((total - left) / total) * 100)), label: left >= 0 ? `${ago(left)} left` : `${ago(-left)} late`, late: left < 0 };
}

export async function post(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; data: Record<string, unknown> }> {
  try {
    const r = await fetch("/api/tower/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return r.ok ? { ok: true, data: d } : { ok: false, error: String(d.error ?? "Something went wrong"), data: d };
  } catch { return { ok: false, error: "No connection. Try again.", data: {} }; }
}

export function Chip({ tone = "plain", children }: { tone?: "plain" | "red" | "amber" | "green" | "forest"; children: React.ReactNode }) {
  const cls = { plain: "bg-surface-2 text-ink-2", red: "bg-red-bg text-red", amber: "bg-gold-100 text-gold-ink", green: "bg-mint-100 text-green-700", forest: "bg-forest text-gold" }[tone];
  return <span className={`t-micro inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-0.5 font-bold ${cls}`}>{children}</span>;
}

/**
 * Where an urgent problem stands on the escalation ladder: gone to the shift lead or city manager (with how long ago),
 * or, while nobody is on it, how soon it will go up. Nothing for problems that don't escalate or are being worked on.
 */
export function EscChip({ p, now }: { p: Prob; now: number }) {
  const e = p.esc;
  if (!e) return null;
  const MIN = 60_000;
  if (e.level > 0) {
    return <span className={`t-micro inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 font-bold ${e.level === 2 ? "bg-[#c2392d] text-white" : "bg-red-bg text-red ring-1 ring-red/40"}`} title={`Urgent for ${ago(now - e.redAt)} and nobody is working on it. Taking it stops the escalation.`}>
      ↑ {e.level === 2 ? "City manager" : "Shift lead"}{e.level === 1 && e.next !== null ? ` · city manager in ${Math.max(1, Math.ceil((e.next - now) / MIN))} min` : ""}
    </span>;
  }
  if (e.next === null) return null;
  const left = Math.max(0, Math.ceil((e.next - now) / MIN));
  return <span className={`t-micro whitespace-nowrap ${left <= 2 ? "font-bold text-gold-ink" : "text-muted"}`} title="Nobody is working on it yet. Taking it stops the clock.">Goes to the shift lead {left <= 0 ? "now" : `in ${left} min`}</span>;
}

export function Button({ children, onClick, tone = "primary", disabled, small, type = "button", title }: { children: React.ReactNode; onClick?: () => void; tone?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; small?: boolean; type?: "button" | "submit"; title?: string }) {
  const cls = {
    primary: "bg-forest text-white hover:bg-green-700",
    secondary: "border border-line-2 bg-surface text-ink hover:border-green",
    danger: "border border-red/40 bg-red-bg text-red hover:border-red",
    ghost: "text-green-700 hover:bg-mint-50",
  }[tone];
  return <button type={type} title={title} disabled={disabled} onClick={onClick} className={`${small ? "h-8 px-2.5 text-[13px]" : "h-10 px-3.5 text-sm"} inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${cls}`}>{children}</button>;
}

export const field = "h-9 rounded-lg border border-line-2 bg-surface px-2.5 text-sm text-ink outline-none focus:border-green";

/** Plain names for every activity-log action (Reports and the Activity log). Unknown ones fall back to the code with spaces. */
export const ACTION_NAME: Record<string, string> = { advance: "Moved an order on", flag: "Flagged a problem", note: "Internal note", credit: "Goodwill credit", cancel_order: "Cancelled an order", cancel_parcel: "Cancelled a parcel", approve_return: "Approved a return", unlock_otp: "Unlocked a delivery code", cold_decision: "Cold-chain decision", clear_sos: "Closed an SOS", cash_deposit: "Recorded a cash deposit", return_decision: "Decided a return", approval_asked: "Asked for approval", approval_given: "Approved a request", approval_declined: "Declined a request", close_store: "Opened/closed a pharmacy", handover: "Wrote a handover", handover_ack: "Read a handover", settings: "Changed settings", export: "Downloaded a report", call: "Masked call", printed: "Printed the fallback sheet", sign_in: "Signed in with Google", dispatch_open: "Opened a trip to all riders", eta_apply: "Changed promised times", rain_mode: "Rain mode", stock: "Changed pharmacy stock", case_open: "Opened a case", case_resolve: "Resolved a case", refund_paid: "Recorded a refund payment", partner_record: "Updated a pharmacy record", pharmacy_payout: "Paid a pharmacy", rider_record: "Updated a rider record", rider_status: "Suspended/reinstated a rider", fraud_review: "Reviewed a fraud flag", auto_dispatch: "Offered a trip to a rider", offer: "Pharmacy offer", promotion: "Pharmacy promotion", plan: "Pharmacy plan", plan_bill: "Plan bill", lead: "Sales lead", go_live: "Pharmacy went live", place: "Hospital, nursing home or clinic", rider_pay: "Paid a rider", concern_answer: "Answered a rider concern", reveal_phone: "Saw a phone number on a profile", chat_close: "Closed a support chat", rx_verified: "Checked a prescription", rider_concern: "Rider raised a concern", concern_resolved: "Closed a rider concern", breach_logged: "Logged a data breach", breach_updated: "Updated a data breach", demo_data: "Demo data", duty: "Rider went on or off duty", offer_missed: "Pharmacy missed an offer", privacy_closed: "Closed a privacy request", reveal: "Saw a customer number on an order", claim: "Took a problem", release: "Let go of a problem", sos: "Rider SOS", store_paused: "Pharmacy paused itself", store_rx_view: "Pharmacy viewed a prescription", store_stock: "Pharmacy changed stock", store_accept: "Pharmacy accepted an order", store_decline: "Pharmacy declined an order", store_packed: "Pharmacy packed an order", store_rx: "Pharmacy checked a prescription", store_short: "Pharmacy reported an item short", store_closed: "Pharmacy closed for the day", store_opened: "Pharmacy opened", rx_rejected: "Rejected a prescription", view: "Team view", escalated: "Escalated a problem", escalation_sms: "Escalation text" };
export const actionName = (a: string) => ACTION_NAME[a] ?? a.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
