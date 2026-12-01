/**
 * MedMate's real contact details, set once in the environment (NEXT_PUBLIC_* so screens can read them).
 * Screens only show a channel when it is set, so nothing in the app promises a line that does not exist yet.
 */
export const SUPPORT_PHONE = (process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "").replace(/\D/g, "");
export const SUPPORT_WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? SUPPORT_PHONE).replace(/\D/g, "");
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
export const SUPPORT_HOURS = process.env.NEXT_PUBLIC_SUPPORT_HOURS ?? "8 AM to 11 PM, every day";
export const GRIEVANCE_OFFICER = process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER ?? "";
export const GRIEVANCE_EMAIL = process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL ?? SUPPORT_EMAIL;

export const hasSupport = !!(SUPPORT_PHONE || SUPPORT_WHATSAPP || SUPPORT_EMAIL);
const e164 = (n: string) => (n.length === 10 ? `91${n}` : n);
export const telHref = SUPPORT_PHONE ? `tel:+${e164(SUPPORT_PHONE)}` : "";
export const waHref = (text = "") => (SUPPORT_WHATSAPP ? `https://wa.me/${e164(SUPPORT_WHATSAPP)}${text ? `?text=${encodeURIComponent(text)}` : ""}` : "");
export const mailHref = (subject = "") => (SUPPORT_EMAIL ? `mailto:${SUPPORT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}` : "");
export const prettyPhone = (n: string) => (n.length === 10 ? `+91 ${n.slice(0, 5)} ${n.slice(5)}` : n);
