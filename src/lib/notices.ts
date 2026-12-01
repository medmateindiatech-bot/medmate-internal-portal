"use client";

import { useEffect, useState } from "react";
import type { AssistantStatus } from "./assistant";
import { inr, pharmacy, plural } from "./data";
import { LOW_DAYS, dateKey, daysLeft, dosesOn, fmtTime } from "./family";
import { orderLate, orderRx, orderStage, rxNextStep, stageTime, useApp } from "./store";

export type Kind = "orders" | "offers" | "health";
export type Item = { id: string; kind: Kind; icon: string; title: string; body: string; when: string; group: "Today" | "Earlier"; link: string; href: string; live?: boolean };

const READ_KEY = "medmate-read";

/** Ids the customer has opened or marked read, kept on this device. */
export function readIds(): string[] {
  try { return JSON.parse(localStorage.getItem(READ_KEY) ?? "[]"); } catch { return []; }
}
export function markRead(ids: string[]) {
  try { localStorage.setItem(READ_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-300))); } catch { /* storage blocked */ }
}

/** Everything the app has to tell the customer right now, built from their own account: no made-up offers. */
export function useNotices(status: AssistantStatus | null = null): Item[] {
  const app = useApp();
  const items: Item[] = [];
  const now = Date.now();
  const clock = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const isToday = (t: number) => new Date(t).toDateString() === new Date(now).toDateString();
  const when = (t: number) => (isToday(t) ? clock(t) : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }));
  // One notice per order still in progress, plus orders delivered in the last two days. Wording follows the stage.
  app.orders
    .filter((o) => o.status !== "cancelled")
    .map((o) => ({ o, st: orderStage(o, now) }))
    .filter(({ o, st }) => st < 3 || now - (stageTime(o, 3) ?? o.at) < 48 * 3600e3)
    .slice(0, 5)
    .forEach(({ o, st }) => {
      const rxs = orderRx(o, app.rxOf(o.rxId));
      const hold = !!o.rxPending;
      const late = orderLate(o, now);
      const ph = pharmacy(o.phId).name;
      const at = stageTime(o, st) ?? o.at;
      const r = app.rxOf(o.rxId);
      const [title, link, icon] = hold
        ? rxs === "pending" ? [r?.kind === "e" ? "Doctor call requested for your order" : "Your prescription is being checked", "Track order", "clock"]
          : rxs === "rejected" ? [r?.kind === "e" ? "No prescription was issued" : "Prescription not accepted", "See next steps", "alert"]
          : ["Your order is waiting for a prescription", "Verify prescription", "rx-doc"]
        : late ? ["Your order is taking longer than usual", "Track order", "clock"]
        : st === 0 ? [`Waiting for ${ph} to confirm`, "Track order", "store"]
        : st === 1 ? ["Your order is being packed", "Track order", "box"]
        : st === 2 ? ["Your order is on its way", "Track order", "scooter"]
        : ["Order delivered", "View order", "check"];
      items.push({
        id: `order-${o.id}-s${st}-${hold ? `rx-${rxs}` : late ? "late" : "ok"}`, kind: "orders", icon, title,
        body: `${ph} · Order #${o.id}`, when: st < 3 ? (hold ? when(at) : "Live") : when(at), group: isToday(at) || st < 3 ? "Today" : "Earlier",
        link, href: `/track/${o.id}`, live: st < 3 && !hold,
      });
    });
  // Messages from the MedMate team about an order (a cancellation, a delay reason, a credit), for two days.
  app.orders.filter((o) => o.mmMsg && now - o.mmMsg.at < 2 * 864e5).forEach((o) => {
    const m = o.mmMsg!;
    const title = { cancel: "MedMate cancelled your order", parcel: "Part of your order was cancelled", credit: "MedMate Money added", delay: "Your order is running late", return: "Your parcel is going back" }[m.kind];
    const item: Item = { id: `order-${o.id}-mm-${m.at}`, kind: "orders", icon: m.kind === "credit" ? "wallet" : "alert", title, body: `${m.text} Order #${o.id}.`, when: when(m.at), group: isToday(m.at) ? "Today" : "Earlier", link: "View order", href: `/track/${o.id}`, live: m.kind === "delay" };
    if (m.kind === "credit") items.push(item); else items.unshift(item);
  });
  // A problem only the customer can answer comes first.
  app.orders.filter((o) => o.status !== "cancelled" && (o.issue || ((o.delayed || o.parcels?.some((x) => x.delayed && !x.cancelled)) && o.mmMsg?.kind !== "delay"))).forEach((o) => {
    const t = o.issue?.at ?? o.at;
    items.unshift({ id: `order-${o.id}-attention-${t}`, kind: "orders", icon: "alert", title: o.issue ? "Your order needs your answer" : "Your delivery is delayed", body: `Order #${o.id}`, when: when(t), group: "Today", link: "Open order", href: `/track/${o.id}`, live: true });
  });
  // Prescriptions still under review, or decided in the last two days.
  app.rxs
    .filter((rx) => rx.status === "pending" || now - (rx.verifiedAt ?? rx.at) < 48 * 3600e3)
    .slice(0, 3)
    .forEach((rx) => {
      const t = rx.verifiedAt ?? rx.at;
      items.push({ id: `rx-${rx.id}-${rx.status}`, kind: "health", icon: "rx-doc", title: rx.status === "verified" ? "Prescription verified" : rx.status === "rejected" ? (rx.kind === "e" ? "No prescription was issued" : "Prescription not accepted") : rx.kind === "e" ? "Doctor call requested" : "Prescription under review", body: rx.status === "verified" ? `Checked by ${rx.doctor?.name || rx.by} · ${plural(rx.meds.length, "medicine")}.` : rx.status === "rejected" ? (rx.note || rxNextStep(rx)) : rx.kind === "e" ? "A doctor will call you soon." : "A pharmacist is checking it.", when: when(t), group: isToday(t) ? "Today" : "Earlier", link: rx.status === "verified" ? "Order medicines" : "View", href: `/e-prescription?id=${rx.id}` });
    });
  // "Request a medicine" answers from the MedMate team, and the customer's own confirmation. The id carries the status, so each change shows as new.
  app.requests
    .filter((r) => r.status === "available" || r.status === "unavailable" || r.status === "confirmed")
    .slice(0, 5)
    .forEach((r) => {
      const t = r.times?.[r.status] ?? r.at;
      const [icon, title, body, link] =
        r.status === "available"
          ? ["pill", `${r.name} can be arranged`, r.offer ? `${inr(r.offer.price)}, ${r.offer.deliverBy}. Confirm to go ahead` : "Confirm to go ahead", "Review and confirm"]
          : r.status === "unavailable"
            ? ["alert", `${r.name} could not be arranged`, r.reason || "The MedMate team could not arrange it.", "View request"]
            : ["box", `${r.name} is being arranged`, "The MedMate team is arranging it for delivery.", "View request"];
      items.push({ id: `request-${r.id}-${r.status}`, kind: "orders", icon, title, body, when: when(t), group: isToday(t) ? "Today" : "Earlier", link, href: "/requests" });
    });
  const due = dosesOn(app.meds, "all", dateKey()).filter((d) => d.time <= new Date().toTimeString().slice(0, 5) && !app.medLog[d.key]);
  if (due.length) items.push({ id: `dose-${dateKey()}-${due.length}`, kind: "health", icon: "pill", title: `${due.length} ${due.length === 1 ? "dose" : "doses"} due`, body: due.slice(0, 3).map((d) => `${d.med.name} at ${fmtTime(d.time)}`).join(" · "), when: "Now", group: "Today", link: "Open schedule", href: "/schedule" });
  const low = app.meds.map((m) => ({ m, d: daysLeft(m) })).filter((x) => x.d !== null && x.d <= LOW_DAYS)[0];
  if (low) items.push({ id: `refill-${low.m.id}`, kind: "health", icon: "refill", title: "Refill reminder", body: `${low.m.name} is running low, about ${low.d} ${low.d === 1 ? "day" : "days"} of supply left.`, when: "Today", group: "Today", link: "Refill", href: "/schedule" });
  if (status?.sos) items.unshift({ id: "sos", kind: "health", icon: "alert", title: "The Help button was pressed", body: "Your emergency contacts were alerted. Call them, and call 112 if needed.", when: "Now", group: "Today", link: "Open Assistant", href: "/assistant", live: true });
  (status?.events ?? []).filter((e) => ["escalation", "refill_due", "device_offline"].includes(e.type) && Date.now() - e.at < 48 * 3600e3).slice(0, 5).forEach((e) => items.push({
    id: e.id, kind: "health", icon: e.type === "refill_due" ? "refill" : e.type === "device_offline" ? "info" : "bell", title: e.type === "refill_due" ? "Refill" : e.type === "device_offline" ? "Device offline" : "Dose not taken", body: e.text,
    when: new Date(e.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }), group: Date.now() - e.at < 24 * 3600e3 ? "Today" : "Earlier", link: e.type === "refill_due" ? "Review refills" : "Open Assistant", href: "/assistant",
  }));
  if (app.orders.length === 0) items.push({ id: "first25", kind: "offers", icon: "percent", title: "25% off health products on your first order", body: "Use code MEDMATE25 at checkout. Valid once. Not on prescription medicines.", when: "Today", group: "Today", link: "Shop now", href: "/home" });
  return items;
}

/** How many notices have not been opened yet. Drives the dot on the bell. */
export function useUnread() {
  const items = useNotices();
  const [read, setRead] = useState<string[] | null>(null);
  useEffect(() => setRead(readIds()), []);
  return read === null ? 0 : items.filter((n) => !read.includes(n.id)).length;
}
