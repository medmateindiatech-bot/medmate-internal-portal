// Demo data. No server: everything here is static.

import catalogue from "./catalogue.json";
import compliance from "./compliance.json";
import { DEFAULT_LIMITS, scheduleOf, type Limits, type Schedule } from "./schedule";
import { genericKey } from "./generic";
export { genericKey };

// Catalogue: prototype products plus a selection of ~1,650 from the Oct 2026 medicine master sheets
// (scripts/import_oct2026.py). Photos in public/products, full monographs in public/details/<id>.json.
export type Pack = { label: string; color: string; kind?: "box" | "bottle" | "device" };
export type Product = {
  id: string;
  name: string;
  sub: string;
  comp: string;
  form: string;
  brand: string;
  cat: string;
  price: number;
  mrp: number;
  rx?: boolean;
  img?: string;
  pack?: Pack;
  /** Main use, from the medicine master sheet. */
  use?: string;
  /** Pack size as printed, e.g. "strip of 10 tablets". */
  size?: string;
  /** Drug schedule, worked out from the composition (src/lib/schedule.ts). */
  sched?: Schedule;
};

/** Full monograph for a product, from the medicine master sheet (public/details/<id>.json). */
export type Details = {
  kind: "drug" | "otc";
  pack?: string;
  mrp?: number;
  images?: string[];
  intro?: string;
  uses?: string[];
  benefits?: string;
  howToUse?: string;
  howItWorks?: string;
  sideEffects?: string[];
  safety?: Record<string, string>;
  safetyNotes?: Record<string, string>;
  ifMiss?: string;
  storage?: string;
  facts?: Record<string, string>;
  faq?: [string, string][];
  interactions?: string[];
  highlights?: string[];
  ingredients?: string;
  safetyInfo?: string;
  marketer?: string;
  origin?: string;
};
export type Pharmacy = {
  id: string;
  name: string;
  initials: string;
  area: string;
  km: number;
  eta: number;
  rating: number;
  tag: string;
  offer: string;
  open: boolean;
  opens?: string;
  missing: string[];
  /** Out of stock right now, as the pharmacy marked it on its dashboard (kept current from /api/stores). */
  out?: string[];
  /** Map position */
  lat: number;
  lng: number;
  /** Store discount off MRP (0.15 = 15%), delivery charge and the order value above which delivery is free */
  disc: number;
  fee: number;
  freeAbove: number | null;
  /** Share of the catalogue (in %) this store does not stock */
  gap: number;
  /** Listing page extras */
  ratings: string;
  hours: string;
  tags: string[];
  perks: string[];
  cover: string[];
  promoted?: boolean;
  /** Shown on the store page so "licensed" is evidence, not a claim. Sample values until the pharmacy joins. */
  licence: string;
  pharmacist: { name: string; reg: string };
};

/** Compliance overrides (src/lib/compliance.json): products that must be prescription-only, and products kept out of online ordering. */
const HIDDEN = new Set(Object.values(compliance.hidden as Record<string, string[]>).flat());
const RX_ONLY = new Set(compliance.rx);
const SCHED_EXTRA = { h1: compliance.scheduleH1 as string[], x: compliance.scheduleX as string[] };
/** Quantity caps, prescription validity and minimum shelf life (policy, compliance.json "limits"). */
export const LIMITS: Limits = { ...DEFAULT_LIMITS, ...(compliance.limits as Partial<Limits>) };
export const PRODUCTS: Product[] = (catalogue as Product[])
  .filter((p) => !HIDDEN.has(p.id) && !compliance.hiddenCategories.includes(p.cat))
  .map((p) => { const rx = RX_ONLY.has(p.id) || !!p.rx; const sched = scheduleOf({ ...p, rx }, SCHED_EXTRA); return { ...p, rx: rx || sched === "H1", sched }; })
  // Schedule X and narcotic medicines are never sold online.
  .filter((p) => p.sched !== "X");

const CAT_NAMES: [string, string][] = [
  ["fever", "Fever & Pain"], ["cold", "Cough & Cold"], ["stomach", "Stomach"], ["antibiotic", "Antibiotics"],
  ["diabetes", "Diabetes"], ["heart", "Heart & BP"], ["vitamins", "Vitamins"], ["skin", "Skin Care"],
  ["baby", "Baby Care"], ["devices", "Devices"], ["personal", "Personal"], ["wellness", "Sexual Wellness"],
  ["injection", "Injections"], ["ayush", "Ayurveda"], ["firstaid", "First Aid"], ["eye", "Eye Care"],
  ["women", "Women’s Health"], ["elderly", "Elderly Care"], ["respiratory", "Respiratory"], ["immunity", "Immunity"],
  ["hair", "Hair Care"], ["surgical", "Surgical"], ["sports", "Sports Nutrition"],
  ["neuro", "Brain & Nerves"], ["hormones", "Hormones"], ["urology", "Kidney & Urology"], ["oral", "Mouth & Teeth"], ["homeopathy", "Homeopathy"], ["health", "Health & Wellness"],
  ["pet", "Pet Care"], ["other", "More Medicines"],
];
/**
 * Photos chosen by eye for Home (Oct 2026 catalogue): clean packshots of familiar products, no printed
 * "offer"/"saver" stickers. Category tiles prefer over-the-counter packs; where a category is prescription-only the tile
 * shows a pack with no price. Deals, offers and essentials are over-the-counter only.
 */
const TILES: Record<string, string> = {
  fever: "DR186576", cold: "DR298216", stomach: "DR026901", antibiotic: "DRS027329", diabetes: "DR204607", heart: "DRS047449",
  vitamins: "DR062518", skin: "DR176290", baby: "DR142816", devices: "DR204293", personal: "DR064280", wellness: "DR112417",
  ayush: "DR071885", firstaid: "DR077275", eye: "DR283068", women: "DR121198", elderly: "DR142298", respiratory: "DRS088843",
  immunity: "DR026873", hair: "DR026929", surgical: "DR134233", sports: "DR204969", neuro: "DRS057930", hormones: "DRS021207",
  urology: "DRS063768", oral: "DRS066821", homeopathy: "DR108053", health: "DR142877", pet: "DR211929",
};
export const HOME_PICKS = {
  /** Today's deals */
  deals: ["DR204293", "DR077275", "DR186576", "DR064280", "DR298216", "DR204607", "DR204969", "DR142816"],
  /** Best offers near you */
  offers: ["DR035934", "DRS386049", "DR083844"],
  /** Everyday essentials */
  essentials: ["DR077275", "DR323165", "DR298216", "DRS386049", "DR012290", "DR132523", "DR026901", "DR142579"],
};

/** "New on MedMate": health products added with the Oct 2026 catalogue. Over-the-counter only, never prescription medicines. */
export const NEW_ARRIVALS = [
  "DR120090", "DR133614", "DR058938", "DR331938", "DR008619", "DR120111", "DR219601", "DR067398", "DR026950",
  "DR210778", "DR026935", "DR163791", "DR133205", "DR125839", "DR116123", "DR146442", "DR195567", "DR026910", "DR027136", "DR240569",
];
/**
 * The ad slot on Home (round button left of the bottom nav). Swap `href`, `label` and `title` to run another promotion.
 * Never point it at a prescription medicine.
 */
export const PROMO_FAB = { label: "New", title: "New arrivals", href: "/new-arrivals" };

export const CATEGORIES = CAT_NAMES.filter(([id]) => PRODUCTS.some((x) => x.cat === id)).map(([id, name]) => ({
  id,
  name,
  // Tile image: prefer an over-the-counter pack so no prescription-only medicine fronts a category.
  product: PRODUCTS.find((x) => x.id === TILES[id] && x.cat === id) ?? PRODUCTS.find((x) => x.cat === id && x.img && !x.rx) ?? PRODUCTS.find((x) => x.cat === id && x.img) ?? PRODUCTS.find((x) => x.cat === id)!,
}));

export const PHARMACIES: Pharmacy[] = [
  { id: "hf", licence: "KA-BLR-20B/21B 118744", pharmacist: { name: "Meena Rao", reg: "KSPC 41208" }, lat: 12.9166, lng: 77.6101, disc: 0.15, fee: 0, freeAbove: null, gap: 6, name: "HealthFirst Chemist", initials: "HF", area: "BTM Layout", km: 0.8, eta: 12, rating: 4.7, ratings: "2.1K+", tag: "Fastest", offer: "No delivery fee · no min", open: true, hours: "Open till 11 pm", tags: ["Medicines", "Baby care", "Devices"], perks: ["No delivery fee", "Rx accepted"], cover: ["DR204293", "DR077275", "DR298216"], promoted: true, missing: ["p28"] },
  { id: "ss", licence: "KA-BLR-20B/21B 102377", pharmacist: { name: "Sai Prasad", reg: "KSPC 38815" }, lat: 12.9250, lng: 77.5938, disc: 0.18, fee: 20, freeAbove: 199, gap: 10, name: "Sri Sai Medicals", initials: "SS", area: "Jayanagar 4th Block", km: 1.2, eta: 16, rating: 4.6, ratings: "3.4K+", tag: "Open 24×7", offer: "Open 24×7", open: true, hours: "Open 24×7", tags: ["Medicines", "Surgicals", "Ayurveda"], perks: ["Open 24×7", "Rx accepted"], cover: ["DR142816", "DR323165", "DR071885"], missing: ["p23", "p29"] },
  { id: "lp", licence: "KA-BLR-20B/21B 097650", pharmacist: { name: "Lakshmi Devi", reg: "KSPC 35502" }, lat: 12.9105, lng: 77.5857, disc: 0.12, fee: 25, freeAbove: 299, gap: 14, name: "Lakshmi Pharma", initials: "LP", area: "JP Nagar 2nd Phase", km: 2.1, eta: 18, rating: 4.5, ratings: "1.2K+", tag: "No delivery fee", offer: "No delivery fee above ₹299", open: true, hours: "Open till 10:30 pm", tags: ["Medicines", "Wellness", "Skin care"], perks: ["No delivery fee", "Rx accepted"], cover: ["DR064280", "DR176290", "DR186576"], missing: ["p10", "p4"] },
  { id: "jm", licence: "KA-BLR-20B/21B 110921", pharmacist: { name: "Ravi Kumar", reg: "KSPC 40177" }, lat: 12.9390, lng: 77.6245, disc: 0.20, fee: 25, freeAbove: 199, gap: 18, name: "Janata Medical Store", initials: "JM", area: "Koramangala 6th Block", km: 2.6, eta: 22, rating: 4.4, ratings: "860+", tag: "Local favourite", offer: "Generics available", open: true, hours: "Open till 10 pm", tags: ["Medicines", "Generics", "Diabetes care"], perks: ["Generics available", "Rx accepted"], cover: ["DR204607", "DR035934", "DR083844"], missing: [] },
  { id: "na", licence: "KA-BLR-20B/21B 121438", pharmacist: { name: "Anitha Shetty", reg: "KSPC 43390" }, lat: 12.9422, lng: 77.5738, disc: 0.15, fee: 30, freeAbove: 149, gap: 12, name: "Namma Arogya Pharmacy", initials: "NA", area: "Basavanagudi", km: 2.9, eta: 24, rating: 4.8, ratings: "540+", tag: "Top rated", offer: "No delivery fee above ₹149", open: true, hours: "Open till 11 pm", tags: ["Medicines", "Homeopathy", "Ayurveda"], perks: ["Top rated", "Rx accepted"], cover: ["DR108053", "DR026873", "DR071885"], missing: [] },
  { id: "cc", licence: "KA-BLR-20B/21B 115006", pharmacist: { name: "Farhan Ali", reg: "KSPC 42071" }, lat: 12.9116, lng: 77.6474, disc: 0.10, fee: 35, freeAbove: 399, gap: 8, name: "CityCare Chemists", initials: "CC", area: "HSR Layout", km: 3.4, eta: 27, rating: 4.3, ratings: "1.8K+", tag: "Open 24×7", offer: "Open 24×7 · devices in stock", open: true, hours: "Open 24×7", tags: ["Medicines", "Devices", "Nutrition"], perks: ["Open 24×7", "Rx accepted"], cover: ["DR204293", "DR204969", "DR062518"], missing: [] },
  { id: "mk", licence: "KA-BLR-20B/21B 123902", pharmacist: { name: "Divya N", reg: "KSPC 44125" }, lat: 12.9719, lng: 77.6412, disc: 0.22, fee: 30, freeAbove: 299, gap: 10, name: "MedKart Chemists", initials: "MK", area: "Indiranagar", km: 3.1, eta: 28, rating: 4.5, ratings: "970+", tag: "Generic experts", offer: "Generics available", open: false, opens: "8 am", hours: "Opens 8 am", tags: ["Medicines", "Generics"], perks: ["Generics available"], cover: ["DRS386049", "DR142579", "DR026901"], missing: [] },
];

export const COUPONS: Record<string, { code: string; big: string; desc: string }> = {
  MEDMATE25: { code: "MEDMATE25", big: "25%", desc: "25% off health products on your first order" },
  FLAT50: { code: "FLAT50", big: "₹50", desc: "Flat ₹50 off above ₹399" },
  FREEDEL: { code: "FREEDEL", big: "₹0", desc: "No delivery fee on this order" },
};

/** Extra charged for Express, on top of the store's delivery fee. One constant so the bill and the speed picker agree. */
export const EXPRESS_FEE = 25;
/** Express is the store's own estimate on a dedicated rider; Standard is batched with nearby orders and is the default. */
export const SPEEDS = {
  express: { label: "Express", eta: "Store estimate", fee: EXPRESS_FEE },
  standard: { label: "Standard", eta: "Batched", fee: 0 },
  scheduled: { label: "Scheduled", eta: "Pick a slot", fee: 0 },
} as const;
export type Speed = keyof typeof SPEEDS;
/** Delivery time shown for a speed once the pharmacy is known (minutes from the store's own estimate). */
export const speedEta = (speed: Speed, eta: number) => (speed === "express" ? `${eta} min` : speed === "standard" ? `${eta + 20}–${eta + 35} min` : "Pick a slot");
/**
 * The delivery time promised before checkout. It is the Standard (free, default) window, so what the customer
 * sees on Home, store cards and product pages is what they get without paying for Express.
 */
export const etaLabel = (eta: number) => speedEta("standard", eta);

export const product = (id: string) => PRODUCTS.find((x) => x.id === id);
export const pharmacy = (id: string) => PHARMACIES.find((x) => x.id === id) ?? PHARMACIES[0];
export const off = (x: Product) => Math.round(((x.mrp - x.price) / x.mrp) * 100);
export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const hash = (x: string) => { let h = 0; for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) >>> 0; return h; };
/** Whether a store stocks a product. Sample rule until real inventory exists: a fixed share of the catalogue is missing per store. */
export const stocks = (ph: Pharmacy, id: string) => !ph.missing.includes(id) && !ph.out?.includes(id) && hash(ph.id + ":" + id) % 100 >= ph.gap;

/**
 * Same medicine, different brand: the same ingredients and strengths, the same form (tablet, capsule, syrup…) and the
 * same release type (SR, ER, MR…). Null for products that are not medicines with a stated strength.
 */
let GENERIC_GROUPS: Map<string, Product[]> | null = null;
/** Other brands of exactly the same medicine, cheapest first. Never Schedule X. */
export function substitutes(id: string): Product[] {
  const p = product(id);
  const k = p && genericKey(p);
  if (!k) return [];
  if (!GENERIC_GROUPS) {
    GENERIC_GROUPS = new Map();
    for (const x of PRODUCTS) { const g = genericKey(x); if (g) GENERIC_GROUPS.set(g, [...(GENERIC_GROUPS.get(g) ?? []), x]); }
  }
  return (GENERIC_GROUPS.get(k) ?? []).filter((x) => x.id !== id && x.sched !== "X").sort((a, b) => a.price - b.price);
}
/** Price at a given store; without a store, the standard MedMate price. */
export const priceAt = (p: Product, ph?: Pharmacy | null) => (ph ? Math.max(1, Math.round(p.mrp * (1 - ph.disc))) : p.price);
export const offAt = (p: Product, ph?: Pharmacy | null) => Math.round(((p.mrp - priceAt(p, ph)) / p.mrp) * 100);
export const deliveryFee = (ph: Pharmacy, subtotal: number) => (ph.freeAbove != null && subtotal >= ph.freeAbove ? 0 : ph.fee);
export const SECOND_PICKUP_FEE = 15;
export const HANDLING = 5;
/** Distance rules. Near is inside the neighbourhood; far is slower and costs more; beyond MAX_KM we do not deliver. */
export const NEAR_KM = 3;
export const MAX_KM = 8;
export const FAR_FEE = 20;
export const FAR_EXTRA_MIN = 25;
/** One rider can collect from at most this many pharmacies; two far pharmacies are only combined when this close together. */
export const MAX_STOPS = 3;
export const CLOSE_KM = 2;
export const isFar = (ph: Pharmacy) => ph.km > NEAR_KM;
/** Sample charge for two delivery partners, until real rider costs are known. */
export const TWO_PARTNER_FEE = 40;
/** The most pharmacies in one order: two partners, up to MAX_STOPS each. */
export const MAX_ORDER_STOPS = 6;
/** Nearby pharmacies farther apart than this are too far for one partner's trip. */
export const ONE_TRIP_KM = 5;

const rad = (d: number) => (d * Math.PI) / 180;
export const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const x = rad(b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2));
  return 6371 * Math.hypot(x, rad(b.lat - a.lat));
};

export type PlanLine = { product: Product; qty: number; price: number; ph: Pharmacy };

/**
 * Sample offers, until pharmacies can set their own. Item offers are rupees off one unit; `pct` is percent off that
 * pharmacy's health products. Prescription medicines are skipped wherever offers are worked out, whatever is listed here.
 */
export const SHOP_OFFERS: Record<string, { pct?: number; items?: Record<string, number> }> = {
  jm: { pct: 5, items: { DR186576: 3 } },
  ss: { items: { DR077275: 2 } },
  na: { pct: 5 },
};
/** Rupees a promoted pharmacy may cost more and still be recommended (kept current from /api/stores). */
export const PROMO = { maxBoost: 10 };
export const MEDMATE_ITEM_OFFERS: Record<string, number> = { DR298216: 10 };

export type OfferLine = { label: string; amount: number };
/** Offers grouped by who gives them, so the bill can say who gave each rupee. */
export type Offers = {
  shops: { ph: Pharmacy; lines: OfferLine[]; total: number }[];
  medmate: OfferLine[];
  /** Rupees off each product id, for the cart lines */
  items: Record<string, { amount: number; by: string }[]>;
  shopTotal: number;
  medmateTotal: number;
  /** Health products after these offers: what a coupon is worked out on */
  otcAfter: number;
};

/** Order of calculation: pharmacy prices, item offers, then each pharmacy's percent on its own health products. Never prescription medicines. */
export function offersFor(lines: { product: Product; qty: number; price: number; ph: Pharmacy | null }[]): Offers {
  const items: Offers["items"] = {};
  const medmate: OfferLine[] = [];
  const byShop = new Map<string, { ph: Pharmacy; lines: OfferLine[]; total: number; otc: number }>();
  let otcAfter = 0;
  for (const l of lines) {
    if (l.product.rx) continue;
    let left = l.price * l.qty;
    if (!l.ph) { otcAfter += left; continue; }
    const shop = byShop.get(l.ph.id) ?? { ph: l.ph, lines: [], total: 0, otc: 0 };
    byShop.set(l.ph.id, shop);
    const short = l.product.name;
    // A line always keeps at least ₹1 per unit, so an offer can never make it free or negative.
    const take = (per: number) => { const a = Math.min(per * l.qty, Math.max(0, left - l.qty)); left -= a; return a; };
    const s = take(SHOP_OFFERS[l.ph.id]?.items?.[l.product.id] ?? 0);
    if (s) { shop.lines.push({ label: `${inr(s)} off ${short}`, amount: s }); shop.total += s; (items[l.product.id] ??= []).push({ amount: s, by: l.ph.name.split(" ")[0] }); }
    const m = take(MEDMATE_ITEM_OFFERS[l.product.id] ?? 0);
    if (m) { medmate.push({ label: `${inr(m)} off ${short}`, amount: m }); (items[l.product.id] ??= []).push({ amount: m, by: "MedMate" }); }
    shop.otc += left;
  }
  for (const shop of byShop.values()) {
    const pct = SHOP_OFFERS[shop.ph.id]?.pct ?? 0;
    const a = pct ? Math.round((shop.otc * pct) / 100) : 0;
    if (a) { shop.lines.push({ label: `${pct}% off ${shop.ph.name.split(" ")[0]}’s health products`, amount: a }); shop.total += a; }
    otcAfter += shop.otc - a;
  }
  const shops = [...byShop.values()].filter((x) => x.total > 0).map(({ ph, lines: ls, total }) => ({ ph, lines: ls, total }));
  return { shops, medmate, items, shopTotal: shops.reduce((a, x) => a + x.total, 0), medmateTotal: medmate.reduce((a, x) => a + x.amount, 0), otcAfter };
}
/** One way to fulfil a basket: a lead pharmacy, optionally with extra pickups (up to MAX_STOPS in all) for items it lacks. */
export type Plan = {
  id: string;
  ph: Pharmacy;
  /** First extra pickup, kept for older code; `stops` has them all */
  via: Pharmacy | null;
  /** Every pharmacy the rider visits, lead first */
  stops: Pharmacy[];
  far: boolean;
  lines: PlanLine[];
  missing: { product: Product; qty: number }[];
  count: number;
  subtotal: number;
  mrp: number;
  delivery: number;
  eta: number;
  total: number;
  tags: string[];
  /** Set when two delivery partners carry the order: which pharmacies each one collects from */
  parcels?: { stops: Pharmacy[]; eta: number }[];
  /** Offers included in `total`, filled in when the option is priced for the customer */
  offers?: { shops: { name: string; amount: number }[]; medmate: number };
};

const basket = (cart: Record<string, number>) =>
  Object.entries(cart).map(([id, qty]) => ({ product: product(id)!, qty })).filter((l) => l.product && l.qty > 0);

/** Extra-pickup ids are stored as one comma-separated string so an order keeps working with one, two or three pharmacies. */
export const viaList = (v?: string | null): Pharmacy[] => (v ? v.split(",").filter(Boolean).map(pharmacy) : []);

/** Two groups for two partners: start from the two pharmacies farthest apart, and add each other one to the closer group. */
function splitStops(stops: Pharmacy[]): [Pharmacy[], Pharmacy[]] {
  let seeds: [Pharmacy, Pharmacy] = [stops[0], stops[1]];
  stops.forEach((a, i) => stops.slice(i + 1).forEach((b) => { if (kmBetween(a, b) > kmBetween(seeds[0], seeds[1])) seeds = [a, b]; }));
  const one = [seeds[0]], two = [seeds[1]];
  for (const x of stops) {
    if (x === seeds[0] || x === seeds[1]) continue;
    const toOne = kmBetween(x, seeds[0]) <= kmBetween(x, seeds[1]);
    if (one.length >= MAX_STOPS) two.push(x); else if (two.length >= MAX_STOPS) one.push(x); else (toOne ? one : two).push(x);
  }
  return [one, two];
}
const tripEta = (stops: Pharmacy[]) => Math.max(...stops.map((x) => x.eta + (isFar(x) ? FAR_EXTRA_MIN : 0))) + 8 * (stops.length - 1);

export function planFor(cart: Record<string, number>, ph: Pharmacy, via: Pharmacy | Pharmacy[] | null = null, riders = 1): Plan {
  const extra = (Array.isArray(via) ? via : via ? [via] : []).slice(0, (riders === 2 ? MAX_ORDER_STOPS : MAX_STOPS) - 1);
  const lines: PlanLine[] = [];
  const missing: Plan["missing"] = [];
  for (const l of basket(cart)) {
    // Each item comes from whichever of these pharmacies sells it cheapest (the lead wins a tie), since prices differ by store.
    const from = [ph, ...extra].filter((x) => stocks(x, l.product.id)).sort((a, b) => priceAt(l.product, a) - priceAt(l.product, b))[0];
    if (from) lines.push({ ...l, price: priceAt(l.product, from), ph: from });
    else missing.push(l);
  }
  const used = extra.filter((x) => lines.some((l) => l.ph.id === x.id));
  const stops = [ph, ...used];
  const far = stops.some(isFar);
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  // Two partners only make sense with two pharmacies or more. Each pickup beyond a partner's first adds the usual charge.
  const split = riders === 2 && stops.length > 1 ? splitStops(stops) : null;
  const delivery = !lines.length ? 0 : split ? TWO_PARTNER_FEE + SECOND_PICKUP_FEE * (stops.length - 2) + (far ? FAR_FEE : 0) : deliveryFee(ph, subtotal) + SECOND_PICKUP_FEE * used.length + (far ? FAR_FEE : 0);
  const off = offersFor(lines);
  return {
    id: stops.map((x) => x.id).join("+") + (split ? "~2" : ""),
    parcels: split ? split.map((g) => ({ stops: g, eta: tripEta(g) })) : undefined,
    ph,
    via: used[0] ?? null,
    stops,
    far,
    lines,
    missing,
    count: lines.reduce((a, l) => a + l.qty, 0),
    subtotal,
    mrp: lines.reduce((a, l) => a + l.product.mrp * l.qty, 0),
    delivery,
    eta: split ? Math.max(...split.map(tripEta)) : tripEta(stops),
    // The number on the option card must be the number on the bill: items less offers, plus delivery and handling.
    total: subtotal - off.shopTotal - off.medmateTotal + delivery + (lines.length ? HANDLING : 0),
    tags: [],
  };
}

/** Every complete multi-pharmacy plan for the basket, built from the open stores in range. */
function combos(cart: Record<string, number>, open: Pharmacy[]): Plan[] {
  const items = basket(cart);
  const cover = (ph: Pharmacy) => items.filter((l) => stocks(ph, l.product.id)).length;
  const sets: Pharmacy[][] = [];
  open.forEach((a, i) => {
    open.slice(i + 1).forEach((b, j) => {
      sets.push([a, b]);
      open.slice(i + j + 2).forEach((c) => sets.push([a, b, c]));
    });
  });
  const out: Plan[] = [];
  const works = (plan: Plan, lead: Pharmacy, size: number) => plan.missing.length === 0 && plan.stops.length === size && plan.lines.some((l) => l.ph.id === lead.id);
  for (const set of sets) {
    const far = set.filter(isFar);
    // One partner can't do this trip when the pharmacies are too spread out; two partners can.
    const oneTrip = !(far.length > 1 && far.some((x) => far.some((y) => x !== y && kmBetween(x, y) > CLOSE_KM))) && !(far.length && set.length > 2) && !set.some((x) => set.some((y) => kmBetween(x, y) > ONE_TRIP_KM));
    const [lead, ...rest] = [...set].sort((x, y) => cover(y) - cover(x));
    if (oneTrip) { const plan = planFor(cart, lead, rest); if (works(plan, lead, set.length)) out.push(plan); }
    const two = planFor(cart, lead, rest, 2);
    if (works(two, lead, set.length)) out.push(two);
  }
  // Rare: nothing with up to three pharmacies covers the basket, so try four to six with two partners.
  if (!out.length) {
    const pick = (from: Pharmacy[], size: number): Pharmacy[][] => (size === 0 ? [[]] : from.flatMap((x, i) => pick(from.slice(i + 1), size - 1).map((r) => [x, ...r])));
    for (let size = 4; size <= MAX_ORDER_STOPS && !out.length; size++) {
      for (const set of pick(open, size)) {
        const [lead, ...rest] = [...set].sort((x, y) => cover(y) - cover(x));
        const two = planFor(cart, lead, rest, 2);
        if (works(two, lead, size)) out.push(two);
      }
    }
  }
  return out;
}

/**
 * Every way MedMate can fulfil the basket right now, best first, tagged for the customer.
 * When no single near pharmacy has everything, the best combination is added; with `all`, every workable
 * combination is added too (for "See all options").
 */
export function plans(cart: Record<string, number>, all = false): Plan[] {
  const open = PHARMACIES.filter((p) => p.open && p.km <= MAX_KM);
  const singles = open.map((ph) => planFor(cart, ph)).filter((p) => p.lines.length);
  const list = [...singles];
  if (all || !singles.some((p) => p.missing.length === 0 && !p.far)) {
    // No near store has everything: offer combinations, near ones first.
    const every = combos(cart, open);
    const best = (xs: Plan[]) => [...xs].sort((a, b) => a.total - b.total || a.eta - b.eta)[0];
    const near = every.filter((p) => !p.far);
    const two = near.filter((p) => p.stops.length === 2);
    if (all) {
      // Near combinations first, fewer stops first, then cheaper; at most 12 so the list stays readable.
      const ranked = [...every].sort((a, b) => Number(a.far) - Number(b.far) || a.stops.length - b.stops.length || a.total - b.total || a.eta - b.eta);
      const have = new Set(list.map((p) => p.id));
      list.push(...ranked.filter((p) => !have.has(p.id)).slice(0, 12));
    } else if (two.length) list.push(best(two));
    else if (near.length) list.push(best(near));
    else if (every.length) list.push(best(every));
  }
  // A far complete order ranks behind a near order that is only one item short, so the near items go out now by default.
  // When one near pharmacy has everything, it stays the recommendation; splits are listed after it (and may be cheaper).
  const nearComplete = singles.some((p) => p.missing.length === 0 && !p.far);
  // A promoted pharmacy (labelled "Promoted") wins against one at most PROMO.maxBoost rupees cheaper; never against one with more of the basket.
  const rank = (p: Plan) => (p.missing.length + (p.far && p.missing.length === 0 ? 1.5 : 0) + (nearComplete && p.stops.length > 1 ? 0.5 : 0)) * 1e6 + (p.total - (p.ph.promoted ? PROMO.maxBoost : 0)) * 10 + p.eta / 10;
  list.sort((a, b) => rank(a) - rank(b));
  const pool = list.filter((p) => p.missing.length === list[0]?.missing.length && (p.far === list[0]?.far || p.stops.length > 1 && !p.far));
  const fastest = [...pool].sort((a, b) => a.eta - b.eta)[0];
  const cheapest = [...pool].sort((a, b) => a.total - b.total)[0];
  const completeFar = list.some((p) => p.missing.length === 0 && (p.far || p.stops.length > 1));
  list.forEach((p, i) => {
    if (i === 0) p.tags.push("Recommended");
    if (p === cheapest) p.tags.push("Lowest total");
    if (p === fastest) p.tags.push("Fastest");
    if (p.delivery === 0) p.tags.push("No delivery fee");
    if (p.stops.length > 1) p.tags.push(`${p.stops.length} pharmacies · ${p.parcels ? "2 partners" : "1 rider"}`);
    if (p.far) p.tags.push("Far pharmacy");
    if (p.ph.promoted) p.tags.push("Promoted");
  });
  const now = list.find((p) => p.missing.length > 0 && !p.far);
  if (now && completeFar) now.tags.push("Send now");
  return list;
}

/** Whether any partner pharmacy can deliver to a place. */
export const inDeliveryRange = (at: { lat: number; lng: number }) => PHARMACIES.some((p) => kmBetween(at, p) <= MAX_KM);

/** A product's name without its pack size, so "Dettol Liquid 60 ml" and "Dettol Liquid 125 ml" read the same. */
const packless = (name: string) => name.toLowerCase().replace(/\(?\b\d[\d.,]*\s*(ml|gm|g|kg|ltr|litre|pcs|pack)\b\)?/g, " ").replace(/[^a-z0-9+]+/g, " ").trim();

/**
 * The same product in another pack, for a health product nobody nearby has. Only the same maker, category and name
 * apart from the pack size qualify, and never homeopathic remedies, where the name can hide the potency. Bare numbers
 * in a name stay significant, so a different strength or model never matches. The customer always approves first. Prescription medicines are never swapped.
 */
export function similarOf(p: Product): Product | undefined {
  if (p.rx || p.cat === "homeopathy" || packless(p.name).split(" ").length < 2) return undefined;
  return PRODUCTS.filter((x) => !x.rx && x.id !== p.id && x.brand === p.brand && x.cat === p.cat && packless(x.name) === packless(p.name) && (x.name !== p.name || x.size !== p.size) && PHARMACIES.some((ph) => ph.open && stocks(ph, x.id))).sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price))[0];
}

/** A combination must save at least this much to appear when one nearby pharmacy already has everything. */
export const COMBO_MIN_SAVE = 30;

/**
 * The options worth choosing between at checkout. Any option that costs more and takes longer than another is left out,
 * a combination appears only if it is needed or really saves money, and a part order only when nothing nearby has it all.
 * Every option stays on the full comparison page. `keepId` is the customer's current choice, which is never hidden.
 */
export function worthShowing(list: Plan[], keepId?: string | null): Plan[] {
  const full = list.filter((p) => p.missing.length === 0);
  const nearFull = full.filter((p) => !p.far);
  const singles = nearFull.filter((p) => p.stops.length === 1);
  const cheapest = singles.length ? Math.min(...singles.map((p) => p.total)) : Infinity;
  const fewestMissing = list.length ? Math.min(...list.map((p) => p.missing.length)) : 0;
  const beaten = (p: Plan, i: number, pool: Plan[]) => pool.some((q) => {
    if (q === p) return false;
    if (q.total === p.total && q.eta === p.eta) return pool.indexOf(q) < i;
    return q.total <= p.total && q.eta <= p.eta;
  });
  const shown = list.filter((p) => {
    if (p.id === keepId) return true;
    if (p.missing.length === 0) {
      if (beaten(p, full.indexOf(p), full)) return false;
      return !(p.stops.length > 1 && singles.length > 0 && p.total > cheapest - COMBO_MIN_SAVE);
    }
    // Nothing nearby has it all: offer the near option that sends the most, alongside any complete far option.
    if (nearFull.length > 0 || p.far) return false;
    const same = list.filter((q) => q.missing.length === p.missing.length && !q.far);
    return p.missing.length <= fewestMissing + 1 && !beaten(p, same.indexOf(p), same);
  });
  return shown.slice(0, 4);
}

/** Open stores that stock a product, nearest first. */
export const sellers = (id: string) => PHARMACIES.filter((p) => p.open && stocks(p, id)).sort((a, b) => a.eta - b.eta);

/** Bill for the basket. Without a chosen pharmacy it is an estimate at standard prices with delivery still open. */
export type BillOpts = { firstOrder?: boolean; walletAvail?: number; useWallet?: boolean; riders?: number };

/** One parcel's share of a two-partner order. The amounts always add up to the amount to pay. */
export type ParcelBill = { n: number; stops: string[]; ids: string[]; eta: number; amount: number; wallet: number; rx: boolean };
type PricedLine = { product: Product; qty: number; price: number; ph: Pharmacy | null };

/** Splits a bill between parcels: each gets its own items and offers, a share of the coupon by health products, and half the delivery. */
export function parcelBills(parcels: { stops: Pharmacy[]; eta: number }[], lines: PricedLine[], offers: Offers, discount: number, delivery: number, handling: number, wallet: number): ParcelBill[] {
  const raw = parcels.map((g, i) => {
    const ids = g.stops.map((x) => x.id);
    const ls = lines.filter((l) => l.ph && ids.includes(l.ph.id));
    const shopOff = offers.shops.filter((x) => ids.includes(x.ph.id)).reduce((a, x) => a + x.total, 0);
    const mmOff = ls.reduce((a, l) => a + (offers.items[l.product.id] ?? []).filter((x) => x.by === "MedMate").reduce((b, x) => b + x.amount, 0), 0);
    const rxTotal = ls.filter((l) => l.product.rx).reduce((a, l) => a + l.price * l.qty, 0);
    const net = ls.reduce((a, l) => a + l.price * l.qty, 0) - shopOff - mmOff;
    return { n: i + 1, stops: ids, ids: ls.map((l) => l.product.id), eta: g.eta, net, otc: net - rxTotal, rx: ls.some((l) => l.product.rx) };
  });
  const otcAll = raw.reduce((a, x) => a + x.otc, 0);
  let disLeft = discount, delLeft = delivery, walletLeft = wallet;
  return raw.map((x, i) => {
    const last = i === raw.length - 1;
    const dis = last ? disLeft : otcAll ? Math.round((discount * x.otc) / otcAll) : 0;
    const del = last ? delLeft : Math.ceil(delivery / raw.length);
    disLeft -= dis; delLeft -= del;
    const before = x.net - dis + del + (i === 0 ? handling : 0);
    const w = Math.min(walletLeft, before);
    walletLeft -= w;
    return { n: x.n, stops: x.stops, ids: x.ids, eta: x.eta, amount: before - w, wallet: w, rx: x.rx };
  });
}
export function bill(cart: Record<string, number>, coupon: string | null, speed: Speed, ph: Pharmacy | null = null, via: Pharmacy | Pharmacy[] | null = null, opts: BillOpts = {}) {
  const plan = ph ? planFor(cart, ph, via, opts.riders ?? 1) : null;
  const all = basket(cart);
  const lines = plan ? plan.lines : all.map((l) => ({ ...l, price: l.product.price, ph: null as Pharmacy | null }));
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const mrp = lines.reduce((a, l) => a + l.product.mrp * l.qty, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const base = plan ? plan.delivery : 0;
  let delivery = !plan ? 0 : speed === "express" && !plan.far && !plan.parcels ? base + EXPRESS_FEE : speed === "scheduled" ? 0 : base;
  // Pharmacy and MedMate offers come first; a coupon is worked out on what is left of the health products.
  const offers = offersFor(lines);
  const offerTotal = offers.shopTotal + offers.medmateTotal;
  const otc = offers.otcAfter;
  let discount = 0;
  let couponNote: string | null = null;
  // NAMMA25 was the old code; carts saved with it keep working.
  // The first-order discount applies to over-the-counter items only: prescription medicines are never discounted.
  if (coupon === "MEDMATE25" || coupon === "NAMMA25") {
    if (!(opts.firstOrder ?? true)) couponNote = `${coupon} is for your first order only`;
    else if (otc === 0) couponNote = `${coupon} applies to health products, not prescription medicines`;
    else { discount = Math.round(otc * 0.25); if (lines.some((l) => l.product.rx)) couponNote = `${coupon} applied to health products only (not prescription medicines)`; }
  }
  if (coupon === "FLAT50") {
    // Like MEDMATE25: counts only over-the-counter items, never prescription medicines.
    if (otc >= 399) discount = 50; else couponNote = "FLAT50 needs ₹399 or more of health products (prescription medicines don’t count)";
  }
  if (coupon === "FREEDEL") delivery = 0;
  const handling = count ? HANDLING : 0;
  const beforeWallet = Math.max(0, subtotal - offerTotal + delivery + handling - discount);
  // MedMate Money pays for part or all of the bill; cash collects only the rest.
  const walletUsed = opts.useWallet ? Math.min(Math.max(0, Math.floor(opts.walletAvail ?? 0)), beforeWallet) : 0;
  const toPay = beforeWallet - walletUsed;
  // What delivery would have cost before a coupon or free-delivery threshold removed it. Only a fee that was really due counts as a saving.
  const deliveryWas = plan && delivery === 0 ? (speed === "express" && !plan.far && !plan.parcels ? base + EXPRESS_FEE : speed === "scheduled" ? 0 : base) : 0;
  return {
    parcels: plan?.parcels ? parcelBills(plan.parcels, lines, offers, discount, delivery, handling, walletUsed) : null,
    plan, lines, subtotal, mrp, count, delivery, deliveryWas, handling, discount, couponNote, walletUsed, toPay, offers, offerTotal, otcAfter: otc,
    missing: plan ? plan.missing : [],
    basketCount: all.reduce((a, l) => a + l.qty, 0),
    eta: plan ? plan.eta : 0,
    // Savings shown to customers count health products only: prescription medicines are never presented as discounted.
    saved: lines.filter((l) => !l.product.rx).reduce((a, l) => a + (l.product.mrp - l.price) * l.qty, 0) + offerTotal + discount + deliveryWas,
    needsRx: lines.some((l) => l.product.rx),
  };
}

export const FAQS = [
  ["How fast is delivery?", "Most orders from a nearby pharmacy arrive in 12–30 minutes, depending on distance and stock."],
  ["What if a medicine needs a prescription?", "Prescription-only items need a valid Rx. You can upload one at checkout, or ask for a consultation: place the order and a registered doctor calls you. The doctor decides independently whether a prescription is right for you; if not, you can cancel before packing at no charge."],
  ["Can I order from two pharmacies at once?", "Yes. If your chosen pharmacy is missing an item, checkout can add a second nearby pickup for a small extra fee, and one rider brings everything."],
  ["How do refunds work?", "Orders are Cash on Delivery for now, so nothing is charged until the medicines reach you. Any MedMate Money used on a cancelled order goes straight back to your wallet."],
  ["Are the medicines genuine?", "Yes. All partner pharmacies are licensed and we verify genuine, in-date stock against your order."],
];

/** What an order's numbers become when its lines change after it was placed. Delivery stays as agreed plus any new pickup. */
export function repriceLines(lines: PricedLine[], coupon: string | undefined, delivery: number, handling: number, wallet: number) {
  const offers = offersFor(lines);
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const otc = offers.otcAfter;
  const discount = coupon === "MEDMATE25" || coupon === "NAMMA25" ? Math.round(otc * 0.25) : coupon === "FLAT50" && otc >= 399 ? 50 : 0;
  const before = Math.max(0, subtotal - offers.shopTotal - offers.medmateTotal - discount + delivery + handling);
  const walletUsed = Math.min(wallet, before);
  return { offers, discount, walletUsed, total: before - walletUsed };
}

/** Products that must stay cold (compliance.json "coldChain", kept by the Head of Pharmacy). */
const COLD = new Set((compliance as { coldChain?: string[] }).coldChain ?? []);
/** Whether an order needs the cold chain: flagged on the order, or any of its items is on the cold list. */
export const needsCold = (o: { coldChain?: boolean; lines?: { id: string }[] }) => !!o.coldChain || (o.lines ?? []).some((l) => COLD.has(l.id));
