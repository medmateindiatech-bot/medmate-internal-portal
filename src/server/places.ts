import { randomBytes } from "crypto";
import { PHARMACIES } from "@/lib/data";
import { dbGet, dbGetMany, dbList, dbSet } from "./db";
import { HttpError } from "./http";
import { subOf, syncStores } from "./business";
import { localityOf } from "./ops-math";
import { getSettings } from "./tower/settings";
import type { Staff } from "./tower/staff";

/**
 * Hospitals, nursing homes and doctor clinics onboarded with MedMate (tower only), stored as partners/place:<id>, and
 * the one list the tower map uses for every partner: pharmacies (built-in and made live in the tower) plus these.
 * Every partner is also measured by the MedMate software it uses: the Pharmacy CRM, the doctor e-prescription
 * software, or both. Shift leads and city managers add and change them; support and desk agents can look. Nothing
 * here reaches the customer app.
 */
export type PlaceKind = "hospital" | "nursing_home" | "clinic";
export const PLACE_KINDS: PlaceKind[] = ["hospital", "nursing_home", "clinic"];
/** MedMate software in use: Pharmacy CRM, doctor e-prescription, both, or not yet. */
export type Software = "crm" | "erx" | "both" | "none";
export const SOFTWARE: Software[] = ["crm", "erx", "both", "none"];
export type Place = {
  id: string; kind: PlaceKind; software: Software; name: string; area: string; city: string; address: string; lat: number; lng: number;
  phone: string; contact: string; specialities: string; beds: number | null; hours: string;
  since: string; status: "active" | "paused"; note: string; sample?: boolean; by: string; at: number;
  history: { at: number; by: string; text: string }[];
};
export type MapPartner = {
  id: string; kind: "pharmacy" | PlaceKind; software: Software; name: string; area: string; city: string; lat: number; lng: number;
  since: string | null; status: "active" | "paused"; detail: string; initials: string; sample?: boolean; phone?: string; address?: string;
  /** The area without block/phase/stage/sector, so "Jayanagar 4th Block" and "Jayanagar" count together. */
  locality: string;
};

const KEY = (id: string) => `place:${id}`;
const stamp = () => `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const ymd = (t: number) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const demoAllowed = () => !(process.env.NETLIFY || process.env.NODE_ENV === "production") || process.env.MM_DEMO_DATA === "1";
const initialsOf = (name: string) => name.replace(/^sample\s*/i, "").split(/[\s·–-]+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

/** Made-up sample places so a test portal's map isn't empty. Marked "Sample" everywhere; remove them any time. */
const SAMPLES: Omit<Place, "id" | "by" | "at" | "history" | "status" | "note" | "city" | "sample">[] = [
  { kind: "hospital", software: "both", name: "Sample Hospital · Jayanagar", area: "Jayanagar", address: "9th Main, Jayanagar 4th Block", lat: 12.9259, lng: 77.5838, phone: "", contact: "", specialities: "Multispeciality, emergency", beds: 120, hours: "24×7", since: "2026-10-01" },
  { kind: "hospital", software: "erx", name: "Sample Children's Hospital · Koramangala", area: "Koramangala", address: "80 Feet Road, Koramangala 4th Block", lat: 12.9339, lng: 77.6301, phone: "", contact: "", specialities: "Paediatrics", beds: 60, hours: "24×7", since: "2026-11-05" },
  { kind: "nursing_home", software: "crm", name: "Sample Nursing Home · Indiranagar", area: "Indiranagar", address: "12th Main, HAL 2nd Stage", lat: 12.9719, lng: 77.6412, phone: "", contact: "", specialities: "Maternity, general surgery", beds: 25, hours: "24×7", since: "2026-11-20" },
  { kind: "nursing_home", software: "both", name: "Sample Nursing Home · Basavanagudi", area: "Basavanagudi", address: "Gandhi Bazaar Main Road", lat: 12.9449, lng: 77.5738, phone: "", contact: "", specialities: "Elderly care, physiotherapy", beds: 18, hours: "24×7", since: "2026-10-12" },
  { kind: "clinic", software: "erx", name: "Sample Family Clinic · HSR Layout", area: "HSR Layout", address: "27th Main, HSR Sector 1", lat: 12.9121, lng: 77.6446, phone: "", contact: "", specialities: "General physician", beds: null, hours: "9 am – 9 pm", since: "2026-09-15" },
  { kind: "clinic", software: "both", name: "Sample Diabetes Clinic · BTM Layout", area: "BTM Layout", address: "16th Main, BTM 2nd Stage", lat: 12.9172, lng: 77.6122, phone: "", contact: "", specialities: "Diabetes, thyroid", beds: null, hours: "8 am – 1 pm, 5 – 8 pm", since: "2026-10-20" },
  { kind: "clinic", software: "erx", name: "Sample Skin Clinic · JP Nagar", area: "JP Nagar", address: "24th Main, JP Nagar 2nd Phase", lat: 12.9086, lng: 77.5891, phone: "", contact: "", specialities: "Dermatology", beds: null, hours: "10 am – 7 pm", since: "2026-11-28" },
  { kind: "clinic", software: "none", name: "Sample Dental Clinic · Basavanagudi", area: "Basavanagudi", address: "Bull Temple Road", lat: 12.9427, lng: 77.5703, phone: "", contact: "", specialities: "Dental", beds: null, hours: "10 am – 8 pm", since: "2026-12-01" },
];
async function seedSamples() {
  if (!demoAllowed() || (await dbGet("partners", "places-seeded-2"))) return;
  // Samples from before nursing homes and software were added are replaced.
  for (const x of await dbGetMany<Place>("partners", await dbList("partners", "place:"))) if (x.value.sample) await dbSet("partners", x.key, { ...x.value, removed: true });
  for (const p of SAMPLES) {
    const id = stamp();
    await dbSet("partners", KEY(id), { ...p, id, city: "Bengaluru", status: "active", note: "", sample: true, by: "MedMate", at: Date.now(), history: [{ at: Date.now(), by: "MedMate", text: "Sample added" }] } satisfies Place);
  }
  await dbSet("partners", "places-seeded-2", { at: Date.now() });
}

export async function listPlaces() {
  await seedSamples();
  return (await dbGetMany<Place>("partners", await dbList("partners", "place:"))).map((x) => ({ ...x.value, software: x.value.software ?? "none" })).filter((p) => !(p as { removed?: boolean }).removed);
}

const canEdit = (s: Staff) => s.role === "lead" || s.role === "manager";
export async function savePlace(s: Staff, b: Record<string, unknown>) {
  if (!canEdit(s)) throw new HttpError(403, "Only a shift lead or city manager can add or change hospitals, nursing homes and clinics");
  const id = clip(b.id, 30);
  const old = id ? await dbGet<Place>("partners", KEY(id)) : null;
  if (id && !old) throw new HttpError(404, "Not found");
  const kind = PLACE_KINDS.find((k) => k === b.kind);
  if (!kind) throw new HttpError(400, "Choose hospital, nursing home or doctor clinic");
  const software = SOFTWARE.find((k) => k === b.software);
  if (!software) throw new HttpError(400, "Choose which MedMate software they use");
  const name = clip(b.name, 80), area = clip(b.area, 40);
  if (name.length < 3) throw new HttpError(400, "Write the name");
  if (area.length < 2) throw new HttpError(400, "Write the area");
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 37 || lng < 68 || lng > 98) throw new HttpError(400, "Set the location: click the map, or type a latitude and longitude in India");
  const since = clip(b.since, 10) || ymd(Date.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || since > ymd(Date.now())) throw new HttpError(400, "The onboarding date can't be in the future");
  const phone = clip(b.phone, 15).replace(/[^\d+ ]/g, "");
  const beds = kind !== "clinic" && b.beds !== "" && b.beds !== null && b.beds !== undefined ? Math.max(0, Math.min(5000, Math.round(Number(b.beds) || 0))) : null;
  const now = Date.now();
  const p: Place = {
    id: old?.id ?? stamp(), kind, software, name, area, city: clip(b.city, 40) || old?.city || "Bengaluru", address: clip(b.address, 160), lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6,
    phone, contact: clip(b.contact, 60), specialities: clip(b.specialities, 120), beds, hours: clip(b.hours, 60), since,
    status: old?.status ?? "active", note: clip(b.note, 300), sample: old?.sample, by: old?.by ?? s.name, at: old?.at ?? now,
    history: [...(old?.history ?? []), { at: now, by: s.name, text: old ? (old.software !== software ? `Software: ${software}` : "Details changed") : "Onboarded" }].slice(-50),
  };
  await dbSet("partners", KEY(p.id), p);
  return p;
}
export async function setPlaceStatus(s: Staff, id: string, status: unknown) {
  if (!canEdit(s)) throw new HttpError(403, "Only a shift lead or city manager can change hospitals, nursing homes and clinics");
  const p = await dbGet<Place>("partners", KEY(id));
  if (!p) throw new HttpError(404, "Not found");
  if (status === "remove") {
    if (!p.sample && s.role !== "manager") throw new HttpError(403, "Only a city manager can remove a partner; pause it instead");
    await dbSet("partners", KEY(id), { ...p, removed: true, history: [...p.history, { at: Date.now(), by: s.name, text: "Removed" }] });
    return { ...p, removed: true };
  }
  if (status !== "active" && status !== "paused") throw new HttpError(400, "Unknown status");
  await dbSet("partners", KEY(id), { ...p, status, history: [...p.history, { at: Date.now(), by: s.name, text: status === "paused" ? "Paused" : "Active again" }].slice(-50) } satisfies Place);
  return p;
}

/** Every partner for the map: pharmacies (plan, joining date where known; on the pharmacy dashboard = Pharmacy CRM) plus hospitals, nursing homes and clinics. */
export async function mapPartners(): Promise<MapPartner[]> {
  await syncStores();
  const { dashboardStores } = await getSettings();
  const out: MapPartner[] = [];
  for (const ph of PHARMACIES) {
    if (typeof ph.lat !== "number" || typeof ph.lng !== "number") continue;
    const sub = await subOf(ph.id);
    out.push({
      id: ph.id, kind: "pharmacy", software: dashboardStores.includes(ph.id) ? "crm" : "none", name: ph.name, area: ph.area, locality: localityOf(ph.area), city: "Bengaluru", lat: ph.lat, lng: ph.lng, initials: ph.initials,
      since: sub.since ? ymd(sub.since) : null, status: sub.status === "cancelled" ? "paused" : "active",
      detail: `${sub.plan[0].toUpperCase()}${sub.plan.slice(1)} plan${sub.status === "trial" ? ` (trial to ${sub.trialEnds})` : ""}${sub.status === "cancelled" ? " · plan cancelled" : ""}`,
    });
  }
  for (const p of await listPlaces()) {
    out.push({
      id: p.id, kind: p.kind, software: p.software, name: p.name, area: p.area, locality: localityOf(p.area), city: p.city, lat: p.lat, lng: p.lng, initials: initialsOf(p.name), since: p.since, status: p.status, sample: p.sample,
      detail: [p.specialities, p.beds ? `${p.beds} beds` : "", p.hours].filter(Boolean).join(" · "), phone: p.phone, address: p.address,
    });
  }
  return out;
}
