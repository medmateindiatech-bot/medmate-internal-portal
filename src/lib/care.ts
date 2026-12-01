/**
 * Health stores on Home ("care" pages): product groups by need. Over-the-counter products only; names describe the
 * products, never a medical claim. `ids` are hand-picked to lead; `match` adds more catalogue items on the store page.
 */
import { PRODUCTS, product, type Product } from "./data";

export type CareStore = {
  id: string;
  name: string;
  sub: string;
  icon: string;
  /** Background tint and accent text colour */
  tint: string;
  accent: string;
  ids: string[];
  match: RegExp;
  /** Names that match but do not belong (e.g. adult diapers under baby) */
  not?: RegExp;
  cats?: string[];
};

export const CARE: CareStore[] = [
  { id: "ortho", name: "Ortho & pain care", sub: "Belts, supports, hot & cold packs, pain relief gels", icon: "shield", tint: "bg-[var(--tint-blue)]", accent: "text-[var(--acc-blue)]",
    ids: ["DR271786", "DR008619", "DRS328505", "DR186576", "DR169488", "DR272519"], match: /tynor|vissco|lumbo|sacral|knee|back support|cervical|ankle|wrist support|posture|hot.{0,5}cold|volini|moov|iodex|diclofam|pain relief/i },
  { id: "baby", name: "Baby & child care", sub: "Gentle wash, lotion, diapers, mosquito care", icon: "heart", tint: "bg-[var(--tint-peach)]", accent: "text-[var(--acc-peach)]",
    ids: ["DR142816", "DR064241", "DR071923", "DR142502", "DR176166", "DR065288"], match: /baby|kids|child|diaper pant|pampers|mamypoko|huggies|johnson/i, not: /adult|tonic|syrup|drops?\b/i, cats: ["baby"] },
  { id: "women", name: "Women’s health", sub: "Period care, menstrual cups, menopause support", icon: "user", tint: "bg-[var(--tint-pink)]", accent: "text-[var(--acc-pink)]",
    ids: ["DR121198", "DR012291", "DR012296", "DR133205", "DR065331"], match: /sanitary|period (cup|pant)|menstrual|stayfree|fem ultra|panty liner|menopaus|breast pad|stretch mark/i },
  { id: "diabetes", name: "Diabetes care", sub: "Glucometers, test strips, sugar-free nutrition", icon: "flask", tint: "bg-[var(--tint-leaf)]", accent: "text-green-700",
    ids: ["DR204607", "DR035934", "DR084084", "DR204593"], match: /glucometer|glucose|blood sugar|test strip|lancet|onetouch|accu.?chek|freestyle|contour plus/i, not: /suspension|syrup|tablet/i },
  { id: "heart", name: "Heart & BP", sub: "BP monitors, omega-3, home checks", icon: "heart", tint: "bg-[var(--tint-rose)]", accent: "text-red",
    ids: ["DR204293", "DR059078", "DR037520", "DR106277"], match: /blood pressure|bp monitor|omron|sphygmo|omega.?3|fish oil|krill/i, not: /pets?\b|weighing|body composition/i },
  { id: "elderly", name: "Elderly care", sub: "Adult diapers, underpads, mobility aids", icon: "home", tint: "bg-gold-50", accent: "text-gold-ink",
    ids: ["DR142298", "DR125835", "DR125803", "DR116512"], match: /adult diaper|underpad|walker|walking stick|commode|wheelchair|crutch|fall detection/i },
];

export const SEASON = {
  title: "This season in Bengaluru",
  sub: "Oct–Nov: cold evenings, mosquitoes after the rains, Deepavali",
  tabs: [
    { name: "Cold & cough", ids: ["DR298216", "DR176219", "DR027481", "DR012290", "DR037622"] },
    { name: "Mosquito care", ids: ["DR176131", "DR065288"] },
    { name: "Deepavali first aid", ids: ["DR077275", "DR323165", "DR132523", "DR083861"] },
  ],
};

/** Product names that make disease or body claims are never featured in a store. */
const CLAIMS = /pcod|pcos|tightening|fairness|whitening|slim|weight loss|libido|stamina|cure|diabetes management|immunity booster/i;

/** Hand-picked ids that exist and are over-the-counter. */
export const otcPick = (ids: string[]) => ids.map((id) => product(id)).filter((p): p is Product => !!p && !p.rx);

export const careStore = (id: string) => CARE.find((s) => s.id === id);

/** Everything in a store: the picks first, then other over-the-counter matches (at most 60). */
export function careProducts(s: CareStore): Product[] {
  const lead = otcPick(s.ids);
  const have = new Set(lead.map((p) => p.id));
  const more = PRODUCTS.filter((p) => !p.rx && p.img && !have.has(p.id) && !CLAIMS.test(p.name) && !(s.not?.test(p.name) ?? false) && (s.match.test(p.name) || (s.cats?.includes(p.cat) ?? false)));
  return [...lead, ...more].slice(0, 60);
}
