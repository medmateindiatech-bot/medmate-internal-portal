// Catalogue search: forgiving of typos, aware of symptoms and salts, exact brand match first.

import { CATEGORIES, PRODUCTS, type Product } from "./data";

/** Everyday words people type, mapped to the salts, uses and categories that answer them. */
const SYMPTOMS: Record<string, { terms: string[]; cats: string[] }> = {
  fever: { terms: ["paracetamol", "dolo", "crocin", "calpol"], cats: ["fever"] },
  urine: { terms: ["urinary", "kidney stone", "tamsulosin", "prostate"], cats: ["urology"] },
  kidney: { terms: ["kidney stone", "urinary"], cats: ["urology"] },
  prostate: { terms: ["prostate", "tamsulosin"], cats: ["urology"] },
  toothache: { terms: ["tooth", "dental", "gum"], cats: ["oral"] },
  ulcer: { terms: ["mouth ulcer", "gum"], cats: ["oral"] },
  temperature: { terms: ["paracetamol"], cats: ["fever"] },
  headache: { terms: ["paracetamol", "pain relief"], cats: ["fever"] },
  pain: { terms: ["pain relief", "diclofenac", "paracetamol", "aceclofenac"], cats: ["fever"] },
  bodyache: { terms: ["paracetamol", "pain relief"], cats: ["fever"] },
  backache: { terms: ["diclofenac", "pain relief"], cats: ["fever"] },
  sprain: { terms: ["diclofenac", "gel", "spray"], cats: ["fever"] },
  cold: { terms: ["cetirizine", "cough", "nasal", "vicks", "common cold"], cats: ["cold", "respiratory"] },
  cough: { terms: ["cough", "syrup", "benadryl"], cats: ["cold", "respiratory"] },
  sneezing: { terms: ["cetirizine", "allergic", "allergy"], cats: ["cold"] },
  allergy: { terms: ["cetirizine", "allergic", "levocetirizine"], cats: ["cold"] },
  acidity: { terms: ["omeprazole", "pantoprazole", "antacid", "acid reflux", "acidity", "aluminium hydroxide"], cats: ["stomach"] },
  gas: { terms: ["simethicone", "antacid", "aluminium hydroxide"], cats: ["stomach"] },
  heartburn: { terms: ["omeprazole", "pantoprazole", "antacid"], cats: ["stomach"] },
  indigestion: { terms: ["antacid", "digestive", "simethicone"], cats: ["stomach"] },
  vomiting: { terms: ["domperidone", "ondansetron"], cats: ["stomach"] },
  nausea: { terms: ["domperidone", "ondansetron"], cats: ["stomach"] },
  diarrhoea: { terms: ["ors", "loperamide", "probiotic", "zinc"], cats: ["stomach"] },
  diarrhea: { terms: ["ors", "loperamide", "probiotic", "zinc"], cats: ["stomach"] },
  loose: { terms: ["ors", "probiotic"], cats: ["stomach"] },
  constipation: { terms: ["lactulose", "isabgol", "laxative"], cats: ["stomach"] },
  sugar: { terms: ["metformin", "glimepiride", "diabetes", "glucometer"], cats: ["diabetes"] },
  diabetes: { terms: ["metformin", "glimepiride", "diabetes"], cats: ["diabetes"] },
  bp: { terms: ["amlodipine", "telmisartan", "hypertension", "blood pressure"], cats: ["heart"] },
  pressure: { terms: ["amlodipine", "telmisartan", "hypertension", "blood pressure"], cats: ["heart"] },
  cholesterol: { terms: ["atorvastatin", "rosuvastatin"], cats: ["heart"] },
  thyroid: { terms: ["thyroxine", "levothyroxine"], cats: ["hormones"] },
  vitamin: { terms: ["vitamin", "multivitamin", "d3", "b12", "calcium"], cats: ["vitamins"] },
  weakness: { terms: ["multivitamin", "iron", "b12"], cats: ["vitamins"] },
  immunity: { terms: ["vitamin c", "zinc", "immunity"], cats: ["immunity", "vitamins"] },
  skin: { terms: ["cream", "ointment", "moisturiser"], cats: ["skin"] },
  rash: { terms: ["cream", "antifungal", "hydrocortisone"], cats: ["skin"] },
  itching: { terms: ["cetirizine", "cream", "antifungal"], cats: ["skin", "cold"] },
  fungal: { terms: ["antifungal", "clotrimazole", "fungal infections"], cats: ["skin"] },
  acne: { terms: ["acne", "face wash", "benzoyl"], cats: ["skin"] },
  hair: { terms: ["hair loss", "minoxidil", "biotin"], cats: ["hair"] },
  eye: { terms: ["eye drops", "lubricant"], cats: ["eye"] },
  wound: { terms: ["band-aid", "antiseptic", "betadine", "bandage"], cats: ["firstaid", "surgical"] },
  cut: { terms: ["band-aid", "antiseptic", "bandage"], cats: ["firstaid"] },
  burn: { terms: ["silver sulfadiazine", "burn cream"], cats: ["firstaid", "skin"] },
  sleep: { terms: ["melatonin"], cats: ["neuro"] },
  stress: { terms: ["ashwagandha", "mind care"], cats: ["ayush", "neuro"] },
  period: { terms: ["mefenamic", "women"], cats: ["women"] },
  pregnancy: { terms: ["folic acid", "pregnancy test", "women"], cats: ["women"] },
  baby: { terms: ["baby", "diaper"], cats: ["baby"] },
  diaper: { terms: ["diaper"], cats: ["baby"] },
  mask: { terms: ["n95", "mask"], cats: ["devices", "surgical"] },
  thermometer: { terms: ["thermometer"], cats: ["devices"] },
  oximeter: { terms: ["oximeter", "spo2"], cats: ["devices"] },
  sanitizer: { terms: ["sanitizer", "hand wash"], cats: ["personal"] },
  antibiotic: { terms: ["amoxycillin", "azithromycin", "bacterial infections"], cats: ["antibiotic"] },
  infection: { terms: ["bacterial infections", "antibiotic"], cats: ["antibiotic"] },
};
const ALIASES: Record<string, string> = { bodypain: "pain", headpain: "headache", motions: "loose", motion: "loose", stomachache: "acidity", tummy: "acidity", flu: "cold", runny: "cold", blocked: "cold", wheezing: "cough", sugar: "sugar", medicine: "", tablet: "", tablets: "", syrup: "", for: "", the: "", and: "", of: "", my: "", a: "" };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%.+ ]+/g, " ").replace(/\s+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter(Boolean);

/** Edit distance, capped early so long lists stay fast. */
function dist(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev.splice(0, prev.length, ...cur);
  }
  return prev[b.length];
}
/** How many typos a word of this length may carry. */
const slack = (w: string) => (w.length >= 8 ? 2 : w.length >= 5 ? 1 : 0);

type Indexed = { p: Product; name: string; nameWords: string[]; words: string[]; text: string };
let INDEX: Indexed[] | null = null;
const index = () => (INDEX ??= PRODUCTS.map((p) => {
  const name = norm(p.name);
  const cat = CATEGORIES.find((c) => c.id === p.cat)?.name ?? "";
  const text = norm(`${p.name} ${p.sub} ${p.comp} ${p.brand} ${p.use ?? ""} ${p.form} ${cat}`);
  return { p, name, nameWords: words(p.name), words: [...new Set(words(text))], text };
}));

export type SearchResult = {
  hits: Product[];
  /** Set when the result came from typo correction or a symptom, e.g. "paracetamol" for "paracetmol". */
  interpreted: string | null;
  /** Categories worth showing for this query (from the words or a symptom). */
  cats: typeof CATEGORIES;
  /** The query reads like a symptom or everyday need, so the empty state should suggest categories, not a prescription upload. */
  everyday: boolean;
};

const EMPTY: SearchResult = { hits: [], interpreted: null, cats: [], everyday: false };

export function search(query: string): SearchResult {
  const raw = norm(query);
  if (!raw) return EMPTY;
  const qWords = words(raw).map((w) => (w in ALIASES ? ALIASES[w] : w)).filter(Boolean);
  if (!qWords.length) return EMPTY;

  // Symptom and everyday-word expansion.
  const expand: string[] = []; const catIds = new Set<string>(); let everyday = false;
  for (const w of qWords) {
    const s = SYMPTOMS[w] ?? SYMPTOMS[w.replace(/s$/, "")];
    if (s) { everyday = true; expand.push(...s.terms); s.cats.forEach((c) => catIds.add(c)); }
  }

  const scored = new Map<string, { p: Product; score: number; via: string | null }>();
  const bump = (p: Product, score: number, via: string | null) => {
    const cur = scored.get(p.id);
    if (!cur || cur.score < score) scored.set(p.id, { p, score: Math.max(score, cur?.score ?? 0), via: via ?? cur?.via ?? null });
  };
  const corrections = new Map<string, string>();

  for (const it of index()) {
    // 1. Whole query against the name.
    if (it.name === raw) bump(it.p, 1000, null);
    else if (it.name.startsWith(raw)) bump(it.p, 800, null);
    else if (it.name.includes(raw)) bump(it.p, 650, null);
    else if (it.text.includes(raw)) bump(it.p, 500, null);
    // 2. Word by word: exact, prefix, then a typo away.
    let wordScore = 0; let allMatched = true; let via: string | null = null;
    for (const w of qWords) {
      if (it.words.some((x) => x === w)) { wordScore += it.nameWords.includes(w) ? 120 : 80; continue; }
      if (w.length >= 3 && it.words.some((x) => x.startsWith(w))) { wordScore += it.nameWords.some((x) => x.startsWith(w)) ? 90 : 60; continue; }
      const k = slack(w);
      const near = k ? it.words.find((x) => x.length >= 4 && dist(w, x, k) <= k) : undefined;
      if (near) { wordScore += 45; via = near; corrections.set(w, near); continue; }
      allMatched = false;
    }
    if (allMatched && wordScore) bump(it.p, 300 + wordScore, via);
    // 3. Symptom expansion: salts, uses and categories.
    if (expand.length) {
      const hit = expand.find((t) => it.text.includes(t));
      if (hit) bump(it.p, 200 + (it.p.rx ? 0 : 40), hit);
      else if (catIds.has(it.p.cat)) bump(it.p, 120 + (it.p.rx ? 0 : 40), null);
    }
  }

  const hits = [...scored.values()]
    .sort((a, b) => b.score - a.score || Number(!!a.p.rx) - Number(!!b.p.rx) || a.p.price - b.p.price)
    .map((x) => x.p);
  const topVia = [...scored.values()].sort((a, b) => b.score - a.score)[0]?.via ?? null;
  let interpreted: string | null = null;
  if (corrections.size && [...corrections.keys()].every((w) => raw.includes(w)) && !hits.some((p) => norm(p.name).includes(raw))) {
    interpreted = qWords.map((w) => corrections.get(w) ?? w).join(" ");
  } else if (everyday && hits.length && !hits.some((p) => norm(p.name).includes(raw))) interpreted = topVia;
  const cats = CATEGORIES.filter((c) => catIds.has(c.id) || c.name.toLowerCase().includes(raw) || qWords.some((w) => c.name.toLowerCase().includes(w) && w.length >= 4));
  return { hits, interpreted, cats, everyday: everyday || cats.length > 0 };
}
