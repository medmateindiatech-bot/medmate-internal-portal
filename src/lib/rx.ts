/** Turns a prescription into a proposed medicine schedule. The family always confirms before reminders start. */
import type { Food } from "./family";

export type RxLine = { productId: string; dose: string; times: string[]; food: Food; days: number; label: string };

/** The patterns our doctors' e-prescriptions use. The consult picks one per medicine in turn. */
export const RX_PATTERNS: Omit<RxLine, "productId">[] = [
  { dose: "1 tablet", times: ["08:00", "20:00"], food: "after", days: 5, label: "1 tablet twice daily, after meals · 5 days" },
  { dose: "1 tablet", times: ["21:00"], food: "any", days: 5, label: "1 tablet at night · 5 days" },
  { dose: "1 capsule", times: ["07:30"], food: "before", days: 5, label: "1 capsule before breakfast · 5 days" },
];
export const rxLinesFor = (productIds: string[]): RxLine[] => productIds.map((productId, i) => ({ productId, ...RX_PATTERNS[i % RX_PATTERNS.length] }));
/** A line for an uploaded prescription we cannot read yet: a gentle default the customer must check. */
export const defaultLine = (productId: string): RxLine => ({ productId, dose: "1 tablet", times: ["08:00"], food: "after", days: 5, label: "Please check against your prescription" });
