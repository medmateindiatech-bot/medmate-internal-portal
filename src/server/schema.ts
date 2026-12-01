/**
 * What a customer account may store. The client sends partial updates; anything not listed here is dropped,
 * strings and lists are clamped, and prototype-pollution keys are removed.
 */
export const SYNC_KEYS = ["profile", "family", "meds", "medLog", "addresses", "orders", "requests", "rx", "consent", "wallet", "abha", "addressId", "assistant", "favs"] as const;
export type SyncKey = (typeof SYNC_KEYS)[number];

const MAX_LIST: Partial<Record<SyncKey, number>> = { family: 20, meds: 150, addresses: 20, orders: 200, requests: 50, favs: 300 };
const SHAPE: Record<SyncKey, "object" | "objectOrNull" | "array" | "number" | "boolean" | "stringOrNull"> = {
  profile: "object", family: "array", meds: "array", medLog: "object", addresses: "array", orders: "array", requests: "array",
  rx: "objectOrNull", consent: "object", wallet: "number", abha: "boolean", addressId: "stringOrNull", assistant: "object", favs: "array",
};

function clean(v: unknown, depth = 0): unknown {
  if (depth > 7) return undefined;
  if (typeof v === "string") return v.slice(0, 1000);
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean" || v === null) return v;
  if (Array.isArray(v)) return v.slice(0, 600).map((x) => clean(x, depth + 1)).filter((x) => x !== undefined);
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 3000)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      const c = clean(x, depth + 1);
      if (c !== undefined) out[k.slice(0, 80)] = c;
    }
    return out;
  }
  return undefined;
}

/** Returns the safe subset of `input`, or an error message. */
export function sanitize(input: unknown): { ok: true; data: Partial<Record<SyncKey, unknown>> } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Body must be an object" };
  const data: Partial<Record<SyncKey, unknown>> = {};
  for (const k of SYNC_KEYS) {
    if (!(k in (input as object))) continue;
    const v = (input as Record<string, unknown>)[k];
    const shape = SHAPE[k];
    const okType =
      shape === "array" ? Array.isArray(v)
      : shape === "object" ? !!v && typeof v === "object" && !Array.isArray(v)
      : shape === "objectOrNull" ? v === null || (typeof v === "object" && !Array.isArray(v))
      : shape === "stringOrNull" ? v === null || typeof v === "string"
      : typeof v === shape;
    if (!okType) return { ok: false, error: `${k} has the wrong type` };
    if (shape === "array" && (v as unknown[]).length > (MAX_LIST[k] ?? 200)) return { ok: false, error: `${k} has too many items` };
    data[k] = clean(v);
  }
  if (JSON.stringify(data).length > 400_000) return { ok: false, error: "Too much data" };
  return { ok: true, data };
}
