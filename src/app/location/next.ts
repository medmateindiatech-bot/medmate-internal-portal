/**
 * Where to go after an address is picked or saved, carried as `?next=` so checkout gets the customer back.
 * Only internal paths are accepted ("/cart", never "//evil.com" or "https://…").
 */
export function readNext(): string | null {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("next");
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : null;
}

/** Adds `?next=` to a path when there is somewhere to return to. */
export const withNext = (path: string, next: string | null) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);
