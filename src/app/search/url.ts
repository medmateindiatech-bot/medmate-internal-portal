/**
 * Keeps a screen's query, filter and sort in its address so Back (and a reload) brings them back.
 * Uses history.replaceState, which Next.js integrates with its router: one history entry, no refetch.
 * Values equal to their default are left out to keep links short.
 */
export function readParams(): URLSearchParams {
  try { return new URLSearchParams(window.location.search); } catch { return new URLSearchParams(); }
}

export function writeParams(values: Record<string, string | number | null | undefined>, defaults: Record<string, string | number> = {}) {
  try {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(values)) {
      if (v === null || v === undefined || v === "" || String(v) === String(defaults[k] ?? "")) p.delete(k);
      else p.set(k, String(v));
    }
    const qs = p.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", url);
  } catch { /* history unavailable */ }
}
