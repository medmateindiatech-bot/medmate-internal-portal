"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { AssistantStatus } from "./assistant";

/** Live state of the home devices: online or not, pending refills, an active SOS, and what happened recently. */
export function useAssistantStatus(everyMs = 8000) {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const load = useCallback(async () => {
    const r = await api<AssistantStatus>("/api/assistant/status");
    if (r.ok) setStatus(r.data);
  }, []);
  useEffect(() => {
    if (everyMs <= 0) return;
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, everyMs);
    return () => clearInterval(t);
  }, [load, everyMs]);
  return { status, reload: load };
}
