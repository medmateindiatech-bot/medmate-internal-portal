// Pack size and per-unit price, read from the pack description the catalogue and the medicine master sheet already carry.
import type { Details, Product } from "@/lib/data";

export type Units = { n: number; unit: "tablet" | "capsule" | "sachet" | "unit" | "ml" | "g"; label: string };

const KINDS: [RegExp, Units["unit"]][] = [
  [/^(tablets?|tabs?|s)$/i, "tablet"],
  [/^(capsules?|caps?)$/i, "capsule"],
  [/^(sachets?)$/i, "sachet"],
  [/^(units?|pieces?|each|pcs?|strips?|lenses|contact)$/i, "unit"],
  [/^ml$/i, "ml"],
  [/^(g|gm|grams?)$/i, "g"],
];

function read(text: string | undefined): Units | null {
  if (!text) return null;
  const m = text.match(/(\d+(?:\.\d+)?)\s*(tablets?|tabs?|capsules?|caps?|sachets?|units?|pieces?|pcs?|each|ml|gm|g|grams?|lenses|s)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const kind = KINDS.find(([re]) => re.test(m[2]))?.[1];
  if (!kind || !n) return null;
  const word = kind === "ml" || kind === "g" ? kind : n === 1 ? kind : kind + "s";
  return { n, unit: kind, label: `${n} ${word}` };
}

/** How much is in one pack. The master sheet's pack line wins, then the pack suffix in the name, then the subtitle. */
export function packUnits(p: Product, d?: Details | null): Units | null {
  const fromName = p.name.match(/\(([^)]*)\)\s*$/)?.[1];
  // "Strip of 10 tablets", "(10s)", "(30 Each)", "Paracetamol · 15 tablets"
  return read(d?.pack) ?? read(p.size) ?? read(fromName) ?? (/(tablet|capsule|sachet)/i.test(p.sub) ? read(p.sub) : null);
}

/** "₹4.70 / tablet", or per 10 ml / 10 g for liquids and creams. Null when a pack has a single unit. */
export function perUnit(price: number, u: Units | null): { value: number; label: string } | null {
  if (!u || u.n <= 1) return null;
  if (u.unit === "ml" || u.unit === "g") {
    if (u.n < 10) return null;
    const v = (price / u.n) * 10;
    return { value: v / 10, label: `₹${v.toFixed(2)} / 10 ${u.unit}` };
  }
  const v = price / u.n;
  return { value: v, label: `₹${v.toFixed(2)} / ${u.unit}` };
}
