import { dbGet, dbList, dbSet } from "./db";
import { HttpError } from "./http";
import { product } from "@/lib/data";

/**
 * Live stock from partner pharmacies. Each pharmacy keeps a list of what it has run out of, from its dashboard: one
 * item at a time, from a stock file exported by its billing software, or automatically when it reports an item short
 * on an order. The customer app reads the lists (`/api/stores`) and stops offering an order to a pharmacy that is out
 * of one of its items, so fewer orders hit "an item is short".
 *
 * `stock` / `<pharmacy id>`: { out: { [productId]: { at, by, how } }, importedAt? }
 */
export type OutEntry = { at: number; by: string; how: "marked" | "short" | "file" };
export type StockDoc = { out: Record<string, OutEntry>; importedAt?: number; importedBy?: string };

/** Marks older than this are dropped: a pharmacy that forgets to mark an item back in shouldn't lose it forever. */
const KEEP_DAYS = 14;

export async function stockOf(ph: string): Promise<StockDoc> {
  const d = (await dbGet<StockDoc>("stock", ph)) ?? { out: {} };
  const cut = Date.now() - KEEP_DAYS * 864e5;
  return { ...d, out: Object.fromEntries(Object.entries(d.out ?? {}).filter(([, e]) => e.at >= cut)) };
}

export async function setOut(ph: string, id: string, out: boolean, by: string, how: OutEntry["how"] = "marked") {
  if (!product(id)) throw new HttpError(404, "Unknown product");
  const d = await stockOf(ph);
  if (out) d.out[id] = { at: Date.now(), by, how };
  else delete d.out[id];
  await dbSet("stock", ph, d);
  return d;
}

/**
 * A stock file: one line per product, "<product id or exact name>,<quantity>". Quantity 0 marks it out; above 0
 * marks it back in. Products not in the file are left as they are. Returns what changed and what wasn't recognised.
 */
export async function importStock(ph: string, text: string, by: string) {
  const d = await stockOf(ph);
  const byName = new Map<string, string>();
  const { PRODUCTS } = await import("@/lib/data");
  for (const p of PRODUCTS) byName.set(p.name.toLowerCase(), p.id);
  let out = 0, back = 0;
  const unknown: string[] = [];
  for (const raw of text.split(/\r?\n/).slice(0, 5000)) {
    const line = raw.trim();
    if (!line || /^(id|product|name)\b/i.test(line)) continue;
    const m = /^"?(.+?)"?\s*[,;\t]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(line);
    if (!m) { unknown.push(line.slice(0, 40)); continue; }
    const id = product(m[1].trim()) ? m[1].trim() : byName.get(m[1].trim().toLowerCase());
    if (!id) { unknown.push(m[1].slice(0, 40)); continue; }
    if (Number(m[2]) <= 0) { if (!d.out[id]) out++; d.out[id] = { at: Date.now(), by, how: "file" }; }
    else if (d.out[id]) { delete d.out[id]; back++; }
  }
  await dbSet("stock", ph, { ...d, importedAt: Date.now(), importedBy: by });
  return { out, back, unknown: unknown.slice(0, 20), unknownCount: unknown.length };
}

/** Every pharmacy's out-of-stock list, for the customer app. */
export async function allOut(): Promise<Record<string, string[]>> {
  const res: Record<string, string[]> = {};
  for (const k of await dbList("stock", "")) res[k] = Object.keys((await stockOf(k)).out);
  return res;
}
