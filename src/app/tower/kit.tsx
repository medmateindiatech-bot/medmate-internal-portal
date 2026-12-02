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
