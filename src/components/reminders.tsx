"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { dateKey, dosesOn, fmtTime, type Dose } from "@/lib/family";
import { useApp } from "@/lib/store";

/** Doses already announced this session, so a reload inside the window does not repeat them. */
const FIRED_KEY = "medmate-reminded";
/** A dose is announced from its time until this many minutes after, if it is still not marked. */
const WINDOW_MIN = 10;

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function loadFired(): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(FIRED_KEY) ?? "[]") as string[]); } catch { return new Set(); }
}

/**
 * Dose-time reminders while MedMate is open: an in-app message, plus a phone notification when the customer has
 * allowed notifications. Nothing is sent when the app is closed (there is no push service yet), and the copy says so.
 */
export function DoseReminders() {
  const app = useApp();
  const router = useRouter();
  const path = usePathname();
  const ref = useRef({ app, router, path });
  useEffect(() => { ref.current = { app, router, path }; });
  const active = app.ready && app.authed && app.meds.length > 0;

  useEffect(() => {
    if (!active) return;
    const fired = loadFired();
    const tick = () => {
      const { app: a } = ref.current;
      const now = new Date();
      const date = dateKey(now);
      const at = now.getHours() * 60 + now.getMinutes();
      const due = dosesOn(a.meds, "all", date).filter((d) => !a.medLog[d.key] && !fired.has(d.key) && at - mins(d.time) >= 0 && at - mins(d.time) <= WINDOW_MIN);
      if (!due.length) return;
      due.forEach((d) => fired.add(d.key));
      try { sessionStorage.setItem(FIRED_KEY, JSON.stringify([...fired].filter((k) => k.includes(`|${date}|`)))); } catch { /* storage blocked */ }
      announce(due);
    };
    const announce = (due: Dose[]) => {
      const { app: a, router: r, path: p } = ref.current;
      const who = (id: string) => (id === "self" ? "" : a.family.find((f) => f.id === id)?.name.split(" ")[0] ?? "");
      const line = (d: Dose) => [d.med.name, d.med.dose, who(d.med.memberId) && `for ${who(d.med.memberId)}`].filter(Boolean).join(" · ");
      const msg = due.length === 1 ? `Time for ${due[0].med.name}${who(due[0].med.memberId) ? ` (${who(due[0].med.memberId)})` : ""}` : `${due.length} doses due now`;
      a.notify(msg, p === "/schedule" ? undefined : { label: "Open", run: () => r.push("/schedule") });
      if (a.perms.notifications !== "granted" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      try {
        const n = new Notification("Medicine reminder", { body: `${due.map(line).join("\n")}\nDue at ${fmtTime(due[0].time)}. Tap to mark it in MedMate.`, tag: due[0].key, icon: "/icon.svg" });
        n.onclick = () => { window.focus(); r.push("/schedule"); n.close(); };
      } catch { /* this browser only shows notifications from a service worker; the in-app message above still shows */ }
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [active]);
  return null;
}
