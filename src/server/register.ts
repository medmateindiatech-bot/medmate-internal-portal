import { dbAdd } from "./db";
import { pharmacy, product } from "@/lib/data";

/**
 * The Schedule H1 register (Drugs Rules, 1945, Schedule H1): for every supply of an H1 medicine, the patient's name
 * and address, the prescriber's name and address (registration number here), the medicine and the quantity, kept for
 * three years. MedMate keeps it on behalf of the partner pharmacy that dispensed.
 *
 * Entries are written once (`compliance` / `h1:<day>:<order>:<pharmacy>`), the first time a pharmacy's part of an
 * order is packed on the dashboard, or leaves the pharmacy when MedMate staff move it. They are kept separately from
 * the customer's account, so deleting the account does not delete them (the privacy notice says so).
 */
export type H1Entry = {
  at: number; day: string; orderId: string; ph: string; pharmacy: string;
  patient: string; address: string; phone: string;
  prescriber: { name: string; reg: string } | null; rxId: string | null; rxDate: string | null; checkedBy: string | null;
  items: { id: string; name: string; qty: number; batch: string | null; exp: string | null }[];
  dispensedBy: string;
};

type Line = { id: string; qty: number; ph?: string };
type Ord = {
  id: string; at: number; phId: string; lines: Line[]; stage?: number; stageAt?: number[]; status?: string; rxId?: string; dest?: string;
  packed?: Record<string, { at: number; by: string }>; batches?: Record<string, { id: string; batch: string; exp: string }[]>;
};
type Doc = { phone: string; data: Record<string, unknown> };

const day = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const WINDOW = 7 * 864e5; // only orders dispensed in the last week are looked at on each save

/** Writes any H1 register entries this customer's latest save makes due. Safe to call after every save. */
export async function recordDispensing(u: Doc) {
  const orders = Array.isArray(u.data.orders) ? (u.data.orders as Ord[]) : [];
  const now = Date.now();
  for (const o of orders) {
    if (!o || typeof o.id !== "string" || !Array.isArray(o.lines) || o.status === "cancelled") continue;
    const h1 = o.lines.filter((l) => product(l.id)?.sched === "H1");
    if (!h1.length) continue;
    for (const ph of [...new Set(h1.map((l) => l.ph ?? o.phId))]) {
      const at = o.packed?.[ph]?.at ?? ((o.stage ?? 0) >= 2 ? o.stageAt?.[2] ?? null : null);
      if (!at || now - at > WINDOW) continue;
      await dbAdd("compliance", `h1:${day(at)}:${o.id}:${ph}`, entry(u, o, ph, at, h1.filter((l) => (l.ph ?? o.phId) === ph)));
    }
  }
}

function entry(u: Doc, o: Ord, ph: string, at: number, lines: Line[]): H1Entry {
  const profile = (u.data.profile ?? {}) as { name?: string };
  const addrs = Array.isArray(u.data.addresses) ? (u.data.addresses as { id?: string; line?: string; receiver?: string }[]) : [];
  const addr = addrs.find((a) => a.id === o.dest);
  const rx = u.data.rx as { id?: string; status?: string; prescriber?: { name: string; reg: string }; rxDate?: string; doctor?: { name: string; reg: string } } | null | undefined;
  const ok = !!rx && rx.id === o.rxId && rx.status === "verified";
  const batches = o.batches?.[ph] ?? [];
  return {
    at, day: day(at), orderId: o.id, ph, pharmacy: pharmacy(ph).name,
    patient: String(addr?.receiver || profile.name || "Not recorded").slice(0, 80), address: String(addr?.line ?? "").slice(0, 200), phone: u.phone,
    prescriber: ok ? rx!.prescriber ?? null : null, rxId: o.rxId ?? null, rxDate: ok ? rx!.rxDate ?? null : null, checkedBy: ok && rx!.doctor ? `${rx!.doctor.name} (${rx!.doctor.reg})` : null,
    items: lines.map((l) => { const b = batches.find((x) => x.id === l.id); return { id: l.id, name: product(l.id)?.name ?? l.id, qty: l.qty, batch: b?.batch ?? null, exp: b?.exp ?? null }; }),
    dispensedBy: o.packed?.[ph]?.by ?? "MedMate desk (pharmacy not on the dashboard)",
  };
}
