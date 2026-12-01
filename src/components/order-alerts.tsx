"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { orderStage, useApp } from "@/lib/store";

const SEEN_KEY = "medmate-order-seen";
const MSG: Record<number, [string, string]> = {
  1: ["Your order is being packed", "The pharmacist is checking and packing your items."],
  2: ["Your order is on the way", "Your delivery partner has picked it up."],
  3: ["Delivered", "Your order has been handed over. Get well soon!"],
};

/**
 * Order updates while MedMate is open or in the background: an in-app message, plus a phone notification when the
 * customer has allowed notifications and the app is not on screen. Built without a push server (sample stage):
 * nothing arrives once the app is fully closed. The service worker already has the push handler for later.
 */
export function OrderAlerts() {
  const app = useApp();
  const router = useRouter();
  const ref = useRef({ app, router });
  useEffect(() => { ref.current = { app, router }; });
  const active = app.ready && app.authed;

  useEffect(() => {
    if (!active) return;
    const check = () => {
      const { app: a, router: r } = ref.current;
      let seen: Record<string, number> = {};
      try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}"); } catch { /* storage blocked */ }
      const now = Date.now();
      let changed = false;
      for (const o of a.orders) {
        if (o.status === "cancelled" || now - o.at > 2 * 864e5) continue;
        const st = orderStage(o, now);
        const was = seen[o.id];
        if (was === undefined) { seen[o.id] = st; changed = true; continue; }
        if (st <= was) continue;
        seen[o.id] = st; changed = true;
        const [title, body] = MSG[st];
        a.notify(`${title} · #${o.id}`, { label: "Track", run: () => r.push(`/track/${o.id}`) });
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
          const opts = { body: `${body} Order #${o.id}.`, icon: "/icons/any-192.png", tag: `order-${o.id}`, data: { url: `/track/${o.id}` } };
          const fallback = () => { try { new Notification(title, opts); } catch { /* not allowed here */ } };
          if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then((reg) => { if (reg) reg.showNotification(title, opts); else fallback(); }).catch(fallback);
          else fallback();
        }
      }
      if (changed) { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* storage blocked */ } }
    };
    check();
    const t = setInterval(check, 15000);
    return () => clearInterval(t);
  }, [active, app.orders]);
  return null;
}
