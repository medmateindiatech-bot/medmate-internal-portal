"use client";

import { useEffect, useState } from "react";
import type { buildReport } from "@/server/tower/reports";
import { Button, inr } from "./kit";

/**
 * Reports (spec item 13): the shift report (today) and the weekly ops review (last 7 days), with every number limited
 * to the zones the person works, plus a CSV of the orders for Excel or Google Sheets.
 */
type R = Omit<Awaited<ReturnType<typeof buildReport>>, "perOrder"> & { orders: number };
const iso = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const RULE: Record<string, string> = {
  confirm: "Pharmacy not confirming", customer: "Waiting for customer", rx: "Prescription waiting", rider: "No rider", pickup: "Not picked up", gps: "No rider location",
  cold: "Cold-chain at risk", riderfail: "Rider can't complete", unreachable: "Customer unreachable", late: "Promise at risk or late", otp: "Wrong delivery codes", sos: "Rider SOS",
  stuck: "Stuck order", approval: "Needs approval", storequiet: "Pharmacy paused", cash: "Rider cash over limit", returning: "Going back", delayed: "Delay shown",
};
const ACTION: Record<string, string> = { advance: "Moved an order on", flag: "Flagged a problem", note: "Internal note", credit: "Goodwill credit", cancel_order: "Cancelled an order", cancel_parcel: "Cancelled a parcel", approve_return: "Approved a return", unlock_otp: "Unlocked a delivery code", cold_decision: "Cold-chain decision", clear_sos: "Closed an SOS", cash_deposit: "Recorded a cash deposit", return_decision: "Decided a return", approval_asked: "Asked for approval", approval_given: "Approved", approval_declined: "Declined a request", close_store: "Opened/closed a pharmacy", handover: "Wrote a handover", handover_ack: "Read a handover", settings: "Changed settings", export: "Downloaded a report", call: "Masked call", printed: "Printed the fallback sheet", sign_in: "Signed in with Google", dispatch_open: "Opened a trip to all riders", eta_apply: "Changed promised times", rain_mode: "Rain mode", stock: "Changed pharmacy stock", case_open: "Opened a case", case_resolve: "Resolved a case", refund_paid: "Recorded a refund payment", partner_record: "Updated a pharmacy record", pharmacy_payout: "Paid a pharmacy", rider_record: "Updated a rider record", rider_status: "Suspended/reinstated a rider", fraud_review: "Reviewed a fraud flag", auto_dispatch: "Offered a trip to a rider", offer: "Pharmacy offer", promotion: "Pharmacy promotion", plan: "Pharmacy plan", plan_bill: "Plan bill", lead: "Sales lead", go_live: "Pharmacy went live", place: "Hospital, nursing home or clinic", rider_pay: "Paid a rider", concern_answer: "Answered a rider concern", reveal_phone: "Saw a phone number", chat_close: "Closed a support chat" };

export function Reports({ city }: { city: string }) {
  const today = iso(Date.now());
  const [range, setRange] = useState<"today" | "yesterday" | "week">("today");
  const [r, setR] = useState<R | null>(null);
  const [err, setErr] = useState("");
  const [from, to] = range === "today" ? [today, today] : range === "yesterday" ? [iso(Date.now() - 864e5), iso(Date.now() - 864e5)] : [iso(Date.now() - 6 * 864e5), today];
  const q = `from=${from}&to=${to}&city=${encodeURIComponent(city)}`;
  useEffect(() => {
    setR(null); setErr("");
    fetch(`/api/tower/reports?${q}`, { cache: "no-store" }).then(async (x) => { const d = await x.json(); if (!x.ok) throw new Error(d.error); setR(d); }).catch((e) => setErr(String(e.message ?? "Could not load")));
  }, [q]);
  const t = r?.totals;
  const tiles: [string, string | number | null, string?][] = t ? [
    ["Orders", t.orders], ["Delivered", t.delivered], ["On time", t.onTimePct === null ? "–" : `${t.onTimePct}%`],
    ["Needed a person", t.needsPersonPct === null ? "–" : `${t.needsPersonPct}%`, "Share of orders with an urgent or soon problem"],
    ["First staff action", t.medianFirstActionMin === null ? "–" : `${t.medianFirstActionMin} min`, "Median time from a problem appearing to the first staff action"],
    ["Cancelled by MedMate", t.cancelledByMedmate], ["Pharmacy accepted first offer", t.firstOfferAcceptPct === null ? "–" : `${t.firstOfferAcceptPct}%`],
    ["Avg minutes to confirm", t.avgConfirmMin ?? "–"], ["Avg minutes packing to pickup", t.avgPickupMin ?? "–"], ["Avg minutes on the road", t.avgRideMin ?? "–"],
    ["Cold-chain breaches", t.coldBreaches], ["Credits given", inr(t.credits)], ["Refunds", inr(t.refunds)], ["Marked delivered by hand", t.handDelivered],
  ] : [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {([["today", "Shift report · today"], ["yesterday", "Yesterday"], ["week", "Weekly review · last 7 days"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setRange(k)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${range === k ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{l}</button>
        ))}
        <span className="t-caption text-muted">{r ? `${r.city} · ${from === to ? from : `${from} to ${to}`}` : ""}</span>
        <a href={`/api/tower/reports?${q}&format=csv`} className="ml-auto"><Button small tone="secondary">Download orders (CSV)</Button></a>
      </div>
      {err && <p className="t-caption rounded-lg bg-red-bg px-3 py-2 font-semibold text-red">{err}</p>}
      {!r ? !err && <p className="t-caption text-muted">Working it out…</p> : (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {tiles.map(([k, v, hint]) => <div key={k} title={hint} className="rounded-xl border border-line bg-surface px-3 py-2"><dt className="t-caption text-muted">{k}</dt><dd className="t-h3">{v}</dd></div>)}
          </dl>
          <div className="grid gap-4 lg:grid-cols-3">
            <Table title="Problems raised" rows={r.problemsByRule.map(([k, n]) => [RULE[k] ?? k, n])} empty="No problems in this period" />
            <Table title="Why MedMate cancelled" rows={r.cancelReasons} empty="No cancellations by MedMate" />
            <Table title="Staff actions" rows={r.actionsByType.map(([k, n]) => [ACTION[k] ?? k, n])} empty="No staff actions" />
          </div>
          {r.byDay.length > 1 && (
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-left text-ink-2"><tr>{["Day", "Orders", "Delivered", "On time", "Needed a person", "Cancelled by MedMate", "Avg min to confirm", "Avg min on the road", "Credits", "Problems"].map((h) => <th key={h} className="t-caption px-3 py-2 font-bold">{h}</th>)}</tr></thead>
                <tbody>{r.byDay.map((d) => (
                  <tr key={d.day} className="border-t border-line">
                    <td className="px-3 py-2 font-semibold">{new Date(d.day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</td>
                    <td className="px-3">{d.orders}</td><td className="px-3">{d.delivered}</td><td className="px-3">{d.onTimePct === null ? "–" : `${d.onTimePct}%`}</td>
                    <td className="px-3">{d.needsPersonPct === null ? "–" : `${d.needsPersonPct}%`}</td><td className="px-3">{d.cancelledByMedmate}</td>
                    <td className="px-3">{d.avgConfirmMin ?? "–"}</td><td className="px-3">{d.avgRideMin ?? "–"}</td><td className="px-3">{inr(d.credits)}</td><td className="px-3">{d.problems}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="t-caption text-muted">Built from order records, the activity log and the problems the tower raised. Problems are counted from when this version of the tower started recording them.</p>
        </>
      )}
    </div>
  );
}

function Table({ title, rows, empty }: { title: string; rows: [string, number][]; empty: string }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-3">
      <h3 className="t-title mb-2">{title}</h3>
      {rows.length === 0 ? <p className="t-caption text-muted">{empty}</p> : <ul className="space-y-1 text-sm">{rows.map(([k, n]) => <li key={k} className="flex justify-between gap-2"><span className="text-ink-2">{k}</span><span className="font-semibold">{n}</span></li>)}</ul>}
    </section>
  );
}
