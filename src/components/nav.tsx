"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";

/**
 * In-app history depth. Every pushState gets an index one above the entry it was pushed from, replaceState keeps the
 * current one, so `history.state.mmIdx > 0` means Back stays inside MedMate (not out to another site or a blank tab).
 */
const IDX = "mmIdx";
let patched = false;
const idxOf = (s: unknown) => (s && typeof s === "object" && typeof (s as Record<string, unknown>)[IDX] === "number" ? ((s as Record<string, number>)[IDX]) : 0);

function patchHistory() {
  if (patched || typeof window === "undefined") return;
  patched = true;
  const h = window.history;
  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);
  h.pushState = (data: unknown, unused: string, url?: string | URL | null) => push({ ...(data && typeof data === "object" ? data : {}), [IDX]: idxOf(h.state) + 1 }, unused, url);
  h.replaceState = (data: unknown, unused: string, url?: string | URL | null) => replace({ ...(data && typeof data === "object" ? data : {}), [IDX]: idxOf(h.state) }, unused, url);
}
if (typeof window !== "undefined") patchHistory();

/** True when the previous history entry is a MedMate screen. */
export const canGoBack = () => typeof window !== "undefined" && idxOf(window.history.state) > 0;

/** Mounted once in the layout so the history patch is in place before the first in-app navigation. */
export function NavTracker() {
  useEffect(() => patchHistory(), []);
  return null;
}

/** `const back = useBack("/account")`: Back if there is in-app history, otherwise replace with the fallback screen. */
export function useBack(fallback: string) {
  const router = useRouter();
  return useCallback(() => (canGoBack() ? router.back() : router.replace(fallback)), [router, fallback]);
}
