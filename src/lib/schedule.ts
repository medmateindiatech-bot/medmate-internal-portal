import type { Product } from "./data";

/**
 * Drug schedules under the Drugs Rules, 1945, worked out from each product's composition (the catalogue has no
 * schedule column). The ingredient lists are a starting point the Head of Pharmacy must confirm against the current
 * CDSCO notifications; per-product overrides go in compliance.json ("scheduleH1", "scheduleX").
 *
 *   X   Schedule X and narcotic (NDPS) medicines. Never sold online by MedMate: hidden from the catalogue.
 *   H1  Schedule H1 (third-generation antibiotics, anti-TB drugs, some habit-forming drugs, 2013 list). Needs a
 *       prescription, a quantity cap and an entry in the H1 register (patient, prescriber, medicine, quantity, batch)
 *       kept for three years.
 *   H   Other prescription-only medicines (the catalogue's "rx" flag).
 */
export type Schedule = "X" | "H1" | "H" | null;

/** Schedule H1 ingredients (G.S.R. 588(E), 2013). Matched against the composition, lower case. */
export const H1_SALTS = [
  "alprazolam", "balofloxacin", "buprenorphine", "capreomycin", "cefdinir", "cefditoren", "cefepime", "cefetamet", "cefixime",
  "cefoperazone", "cefotaxime", "cefpirome", "cefpodoxime", "ceftazidime", "ceftibuten", "ceftizoxime", "ceftriaxone",
  "chlordiazepoxide", "clavulanic", "clofazimine", "codeine", "cycloserine", "diazepam", "diphenoxylate", "doripenem",
  "ertapenem", "ethambutol", "ethionamide", "faropenem", "gemifloxacin", "imipenem", "isoniazid", "levofloxacin",
  "meropenem", "midazolam", "moxifloxacin", "nitrazepam", "pentazocine", "prulifloxacin", "pyrazinamide", "rifabutin",
  "rifampicin", "aminosalicylate", "sparfloxacin", "thiacetazone", "tramadol", "zolpidem",
];

/** Schedule X and common narcotic ingredients. Any product containing one is kept out of online ordering. */
export const X_SALTS = [
  "amobarbital", "amphetamine", "barbital", "cyclobarbital", "dexamphetamine", "ethchlorvynol", "glutethimide", "meprobamate",
  "methamphetamine", "methylphenidate", "methylphenobarbital", "pentobarbital", "phencyclidine", "phenmetrazine", "secobarbital",
  "morphine", "fentanyl", "pethidine", "methadone", "tapentadol", "oxycodone", "hydrocodone", "ketamine",
];

const words = (p: Pick<Product, "comp" | "sub">) => `${p.comp ?? ""} ${p.sub ?? ""}`.toLowerCase();

/** The schedule of a product. `extra` carries the compliance.json overrides (product ids). */
export function scheduleOf(p: Pick<Product, "id" | "comp" | "sub" | "rx">, extra: { h1?: string[]; x?: string[] } = {}): Schedule {
  const w = words(p);
  if (extra.x?.includes(p.id) || X_SALTS.some((s) => w.includes(s))) return "X";
  if (extra.h1?.includes(p.id) || H1_SALTS.some((s) => w.includes(s))) return "H1";
  return p.rx ? "H" : null;
}

/** Quantity caps per order, in packs (strips, bottles). Policy, set in compliance.json; checked at packing too. */
export type Limits = { h1PerItem: number; rxPerItem: number; rxValidDays: number; minShelfDays: number };
export const DEFAULT_LIMITS: Limits = { h1PerItem: 2, rxPerItem: 5, rxValidDays: 180, minShelfDays: 30 };
export const maxQtyFor = (s: Schedule, l: Limits = DEFAULT_LIMITS) => (s === "X" ? 0 : s === "H1" ? l.h1PerItem : s === "H" ? l.rxPerItem : 20);

// ------------------------------------------------------------------ pack barcodes
/**
 * Reads the batch and expiry from a pack's barcode, as a USB or phone scanner types it. Indian drug packs carry GS1
 * DataMatrix / QR codes with (01) GTIN, (10) batch, (17) expiry YYMMDD, (11) manufacture date and (21) serial.
 * Scanners send either the bracketed form "(01)0890...(17)271231(10)AB123" or the raw form with a group separator
 * (ASCII 29) after variable-length fields. Returns null if it is not a GS1 code; type the batch by hand then.
 */
export function parseGs1(raw: string): { gtin?: string; batch?: string; exp?: string; serial?: string } | null {
  const s = raw.trim().replace(/^\][A-Za-z]\d/, ""); // symbology prefix some scanners add
  const out: { gtin?: string; batch?: string; exp?: string; serial?: string } = {};
  const put = (ai: string, v: string) => {
    if (ai === "01") out.gtin = v;
    else if (ai === "10") out.batch = v.slice(0, 20);
    else if (ai === "21") out.serial = v.slice(0, 20);
    else if (ai === "17" && /^\d{6}$/.test(v)) out.exp = yymmdd(v);
  };
  if (s.startsWith("(")) {
    for (const m of s.matchAll(/\((\d{2,4})\)([^(]*)/g)) put(m[1], m[2].trim());
  } else {
    const fixed: Record<string, number> = { "01": 14, "11": 6, "17": 6 };
    let i = 0;
    while (i < s.length) {
      const ai = s.slice(i, i + 2);
      if (!/^\d{2}$/.test(ai)) return null;
      i += 2;
      let v: string;
      if (fixed[ai]) { v = s.slice(i, i + fixed[ai]); i += fixed[ai]; }
      else { const end = s.indexOf("\x1d", i); v = s.slice(i, end < 0 ? undefined : end); i = end < 0 ? s.length : end + 1; }
      put(ai, v);
    }
  }
  return out.batch || out.exp ? out : null;
}

/** GS1 YYMMDD to "YYYY-MM" (day 00 means the end of the month, which is how expiry is printed anyway). */
function yymmdd(v: string) {
  return `20${v.slice(0, 2)}-${v.slice(2, 4)}`;
}

/** Reads an expiry typed as MM/YY, MM/YYYY or YYYY-MM. Returns "YYYY-MM" or null. */
export function parseExpiry(v: string): string | null {
  const t = v.trim();
  let m = /^(\d{1,2})\s*[/.-]\s*(\d{2}|\d{4})$/.exec(t);
  if (m) { const mo = +m[1]; const yr = m[2].length === 2 ? 2000 + +m[2] : +m[2]; return mo >= 1 && mo <= 12 ? `${yr}-${String(mo).padStart(2, "0")}` : null; }
  m = /^(\d{4})-(\d{1,2})$/.exec(t);
  if (m) { const mo = +m[2]; return mo >= 1 && mo <= 12 ? `${m[1]}-${String(mo).padStart(2, "0")}` : null; }
  return null;
}

/** Last moment a "YYYY-MM" expiry is good for (end of that month, India time). */
export const expiryEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return Date.UTC(y, m, 1) - 5.5 * 3600e3 - 1;
};
