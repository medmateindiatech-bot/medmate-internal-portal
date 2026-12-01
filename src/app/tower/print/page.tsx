"use client";

import { useEffect, useState } from "react";
import { post, STAGE, type Snap } from "../kit";

/**
 * Printable fallback sheet (spec item 18). For when the control tower or the apps are down: every live order in this
 * person's zones with its pharmacy, rider and stage, and the phone tree. Print it at the start of each shift and keep
 * it at the desk; practise working from it once a month. It holds customer first names and areas, so it is logged and
 * must be shredded at the end of the shift.
 */
export default function PrintSheet() {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [err, setErr] = useState("");
  const support = process.env.NEXT_PUBLIC_SUPPORT_PHONE || "";
  useEffect(() => {
    fetch("/api/tower/live", { cache: "no-store" }).then(async (r) => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Sign in to the control tower first");
      setSnap(d);
      const live = (d as Snap).orders.filter((o) => o.status !== "cancelled" && o.stage < 3).length;
      await post({ action: "printed", count: String(live) });
      setTimeout(() => window.print(), 400);
    }).catch((e) => setErr(String(e.message)));
  }, []);
  if (err) return <main className="p-8"><p className="font-bold text-red">{err}</p><a className="text-green-700 underline" href="/tower">Open the control tower</a></main>;
  if (!snap) return <main className="p-8"><p>Preparing the sheet…</p></main>;
  const live = snap.orders.filter((o) => o.status !== "cancelled" && o.stage < 3).sort((a, b) => b.stage - a.stage || a.at - b.at);
  const t = (n: number | null) => (n ? new Date(n).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");
  const cell = "border border-black/40 px-1.5 py-1 align-top";
  return (
    <main className="mx-auto max-w-[1100px] bg-white p-6 text-[12px] text-black print:p-0">
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm } .no-print { display: none !important } body { background: #fff } }`}</style>
      <div className="no-print mb-4 flex gap-3"><button type="button" onClick={() => window.print()} className="rounded-lg bg-forest px-3 py-2 font-semibold text-white">Print</button><a href="/tower" className="px-3 py-2 text-green-700 underline">Back to the tower</a></div>
      <header className="mb-3 flex items-end justify-between border-b-2 border-black pb-2">
        <div><h1 className="text-[18px] font-bold">MedMate · Control tower fallback sheet</h1><p>{snap.city.name} · printed {new Date(snap.now).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} by {snap.me.name} ({snap.me.roleName})</p></div>
        <p className="max-w-[360px] text-right font-semibold">Confidential: customer details. Keep at the desk, shred at the end of the shift.</p>
      </header>

      <section className="mb-3 grid grid-cols-3 gap-3">
        <div className="border border-black p-2">
          <h2 className="mb-1 font-bold">If the tower or the apps are down</h2>
          <ol className="list-decimal space-y-0.5 pl-4">
            <li>Shift lead calls the CTO / on-call engineer.</li>
            <li>Call each pharmacy below: confirm orders they hold, read the pickup code aloud to the rider.</li>
            <li>Call riders on trips: deliver what they carry; take the delivery code by phone from the customer.</li>
            <li>Write every change on this sheet (time, who, what). Enter it in the tower when it is back.</li>
            <li>Prescription and cold-chain parcels go only to the patient or an adult family member.</li>
          </ol>
        </div>
        <div className="border border-black p-2">
          <h2 className="mb-1 font-bold">Phone tree</h2>
          <p>Support line: {support || "____________"}</p>
          <p>Shift lead on duty: ____________</p>
          <p>City manager: ____________</p>
          <p>On-call engineer: ____________</p>
          <p>Emergency: 112 · Ambulance: 108</p>
        </div>
        <div className="border border-black p-2">
          <h2 className="mb-1 font-bold">Riders on duty</h2>
          {snap.riders.filter((r) => r.onDuty || r.onTrip).map((r) => <p key={r.phone}>{r.name} · +91 {r.phone}{r.cash ? ` · cash ₹${r.cash}` : ""}</p>)}
          {!snap.riders.some((r) => r.onDuty || r.onTrip) && <p>None recorded.</p>}
        </div>
      </section>

      <section className="mb-3">
        <h2 className="mb-1 font-bold">Pharmacies</h2>
        <table className="w-full border-collapse"><thead><tr>{["Pharmacy", "Area", "Status today", "Phone", "Orders they hold now"].map((h) => <th key={h} className={`${cell} text-left`}>{h}</th>)}</tr></thead>
          <tbody>{snap.pharmacies.map((p) => (
            <tr key={p.id}><td className={cell}>{p.name}</td><td className={cell}>{p.area}</td><td className={cell}>{snap.closed[p.id] ? "Closed today" : "Open"}</td><td className={cell}>____________</td>
              <td className={cell}>{live.filter((o) => o.phId === p.id || o.via.some((v) => v.id === p.id)).map((o) => o.id).join(", ")}</td></tr>
          ))}</tbody></table>
      </section>

      <section>
        <h2 className="mb-1 font-bold">Live orders ({live.length})</h2>
        <table className="w-full border-collapse"><thead><tr>{["Order", "Placed", "Promised by", "Stage", "Pharmacy", "Rider", "Customer", "Area", "Pay", "Flags", "Notes"].map((h) => <th key={h} className={`${cell} text-left`}>{h}</th>)}</tr></thead>
          <tbody>{live.map((o) => (
            <tr key={o.id} className="break-inside-avoid">
              <td className={`${cell} font-semibold`}>{o.id}</td><td className={cell}>{t(o.at)}</td><td className={cell}>{t(o.deadline)}</td><td className={cell}>{STAGE[o.stage]}</td>
              <td className={cell}>{o.phName}{o.via.length ? ` + ${o.via.map((v) => v.name).join(", ")}` : ""}</td>
              <td className={cell}>{o.rider ? `${o.rider.name} · ${o.rider.phone}` : ""}</td>
              <td className={cell}>{o.name.split(" ")[0]} · {o.phone}</td><td className={cell}>{o.address?.line?.split(",").slice(-2).join(",") ?? ""}</td>
              <td className={cell}>{o.pay === "cod" ? `Cash ₹${o.total}` : "Prepaid"}</td>
              <td className={cell}>{[o.lines.some((l) => l.rx) && "Rx", o.coldChain && "Cold", o.speed === "express" && "Express", ...snap.problems.filter((p) => p.orderId === o.id && p.level !== "grey").map((p) => p.code)].filter(Boolean).join(" ")}</td>
              <td className={`${cell} w-[160px]`}></td>
            </tr>
          ))}</tbody></table>
      </section>
    </main>
  );
}
