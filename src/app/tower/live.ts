"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `onChange` within about a second of anything changing on the server (orders, riders, tower records), using
 * the /api/stream event stream, plus a slow safety refresh in case the stream is blocked by a network or proxy.
 */
export function useLiveUpdates(onChange: () => void, fallbackMs = 15000) {
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });
  useEffect(() => {
    let es: EventSource | null = null, timer: ReturnType<typeof setTimeout> | null = null;
    const fire = () => { if (timer) return; timer = setTimeout(() => { timer = null; if (document.visibilityState === "visible") cb.current(); }, 250); };
    if (typeof EventSource !== "undefined") { es = new EventSource("/api/stream"); es.addEventListener("change", fire); }
    const poll = setInterval(() => { if (document.visibilityState === "visible") cb.current(); }, fallbackMs);
    const vis = () => { if (document.visibilityState === "visible") cb.current(); };
    document.addEventListener("visibilitychange", vis);
    return () => { es?.close(); clearInterval(poll); if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", vis); };
  }, [fallbackMs]);
}
