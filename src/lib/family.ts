/** Profile, family, medicine schedule and address types, plus the schedule maths used by several screens. */

export type Profile = { name: string; email: string; dob: string; gender: "" | "female" | "male" | "other"; blood: string; allergies: string; emergencyName: string; emergencyPhone: string };
export const EMPTY_PROFILE: Profile = { name: "", email: "", dob: "", gender: "", blood: "", allergies: "", emergencyName: "", emergencyPhone: "" };
export const BLOOD = ["A+", "A−", "B+", "B−", "AB+", "AB−", "O+", "O−"];

export type Member = {
  id: string; name: string; relation: string; dob: string; gender: Profile["gender"]; phone: string; allergies: string; conditions: string;
  /** When the exact birthday is not known: the age given, and the year it was given in */
  ageYears?: number; ageAsOf?: number;
};
/** Relations whose gender is obvious, so the form does not have to ask. */
export const RELATION_GENDER: Record<string, Profile["gender"]> = { Mother: "female", Daughter: "female", Sister: "female", Grandmother: "female", Father: "male", Son: "male", Brother: "male", Grandfather: "male" };
export const COMMON_CONDITIONS = ["Diabetes", "High BP", "Thyroid", "Asthma", "Heart disease", "Cholesterol", "Arthritis"];
export const COMMON_ALLERGIES = ["Penicillin", "Sulfa drugs", "Aspirin", "Painkillers"];
export const RELATIONS = ["Mother", "Father", "Spouse", "Son", "Daughter", "Brother", "Sister", "Grandmother", "Grandfather"];

export type Food = "before" | "after" | "any";
export type Med = {
  id: string;
  /** "self" or a family member id */
  memberId: string;
  name: string;
  productId?: string;
  dose: string;
  /** "HH:MM", 24 hour */
  times: string[];
  food: Food;
  /** 0 = Sunday … 6 = Saturday. Empty means every day. */
  days: number[];
  start: string;
  end: string;
  left: number;
  perDose: number;
  note: string;
  /** Set when the medicine came from a prescription */
  rxId?: string;
};
export type DoseStatus = "taken" | "skipped";
export type Address = { id: string; label: string; icon: string; line: string; lat: number; lng: number; pin: string; receiver: string; phone: string; landmark?: string; note?: string };

/** Shown only if a saved address has gone missing, so no screen has to handle "no address". */
export const FALLBACK_ADDRESS: Address = { id: "none", label: "Home", icon: "home", line: "Add a delivery address", lat: 12.9262, lng: 77.5838, pin: "", receiver: "", phone: "" };
export const DEFAULT_COORDS = { lat: 12.9262, lng: 77.5838 };

export const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`;
};
export const ageOf = (dob: string) => {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(+d)) return null;
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
  return a >= 0 ? a : null;
};

/** Age from the birthday if known, otherwise from the age the customer typed, moved on by the years since. */
export const memberAge = (m: Member) => (m.dob ? ageOf(m.dob) : typeof m.ageYears === "number" ? m.ageYears + Math.max(0, new Date().getFullYear() - (m.ageAsOf ?? new Date().getFullYear())) : null);

export type Slot = "Morning" | "Afternoon" | "Evening";
export const slotOf = (t: string): Slot => { const h = Number(t.split(":")[0]); return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening"; };
export const SLOT_ICON: Record<Slot, string> = { Morning: "bolt", Afternoon: "clock", Evening: "star" };

export type Dose = { med: Med; time: string; key: string };
const logKey = (medId: string, date: string, time: string) => `${medId}|${date}|${time}`;
export const doseKey = logKey;

const activeOn = (m: Med, date: string) => {
  if (m.start && date < m.start) return false;
  if (m.end && date > m.end) return false;
  if (m.days.length) return m.days.includes(new Date(`${date}T12:00:00`).getDay());
  return true;
};

/** Every dose due on `date` for one person (or everyone with "all"), earliest first. */
export function dosesOn(meds: Med[], member: string, date: string): Dose[] {
  return meds
    .filter((m) => (member === "all" || m.memberId === member) && activeOn(m, date))
    .flatMap((m) => m.times.map((time) => ({ med: m, time, key: logKey(m.id, date, time) })))
    .sort((a, b) => a.time.localeCompare(b.time) || a.med.name.localeCompare(b.med.name));
}

/** Whole days of medicine left, or null when it can't be worked out. */
export function daysLeft(m: Med): number | null {
  const perDay = m.perDose * m.times.length * (m.days.length ? m.days.length / 7 : 1);
  return perDay > 0 ? Math.floor(m.left / perDay) : null;
}
export const LOW_DAYS = 3;

/** Doses whose time has passed today and have not been marked. Used for the "N due" badges. */
export function dueNow(meds: Med[], log: Record<string, DoseStatus>, at: Date = new Date()): number {
  const date = dateKey(at);
  const hm = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  return dosesOn(meds, "all", date).filter((d) => d.time <= hm && !log[d.key]).length;
}
