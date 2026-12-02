/** A partner on the tower map (pharmacy, hospital, nursing home or doctor clinic); built by src/server/places.ts. */
export type MapPartner = {
  id: string; kind: "pharmacy" | "hospital" | "nursing_home" | "clinic"; software: Software; name: string; area: string; city?: string; lat: number; lng: number;
  since: string | null; status: "active" | "paused"; detail: string; initials: string; sample?: boolean; address?: string; phone?: string; locality?: string;
};
export type Software = "crm" | "erx" | "both" | "none";
export const KIND_STYLE = {
  pharmacy: { bg: "#fff", fg: "#1B3D29", letter: "", label: "Pharmacy", plural: "Pharmacies" },
  hospital: { bg: "#B42318", fg: "#fff", letter: "H", label: "Hospital", plural: "Hospitals" },
  nursing_home: { bg: "#C2410C", fg: "#fff", letter: "N", label: "Nursing home", plural: "Nursing homes" },
  clinic: { bg: "#6D28D9", fg: "#fff", letter: "C", label: "Doctor clinic", plural: "Doctor clinics" },
} as const;
/** Which MedMate software a partner uses. */
export const SOFTWARE_LABEL: Record<Software, string> = { crm: "Pharmacy CRM", erx: "Doctor e-prescription", both: "Both", none: "Not using yet" };
export const SOFTWARE_SHORT: Record<Software, string> = { crm: "CRM", erx: "e-Rx", both: "Both", none: "" };
