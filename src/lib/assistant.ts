/**
 * MedMate Assistant: types and wording shared by the app, the server and the device simulator.
 * No React and no server code in here, so all three can import it.
 */
import { dosesOn, doseKey, fmtTime, type Med, type Member } from "./family";

export type Lang = "en" | "hi" | "kn" | "ta" | "te" | "ml";
/** `tts` is the language tag a speech engine understands. */
export const LANGS: { id: Lang; label: string; native: string; tts: string }[] = [
  { id: "en", label: "English", native: "English", tts: "en-IN" },
  { id: "hi", label: "Hindi", native: "हिन्दी", tts: "hi-IN" },
  { id: "kn", label: "Kannada", native: "ಕನ್ನಡ", tts: "kn-IN" },
  { id: "ta", label: "Tamil", native: "தமிழ்", tts: "ta-IN" },
  { id: "te", label: "Telugu", native: "తెలుగు", tts: "te-IN" },
  { id: "ml", label: "Malayalam", native: "മലയാളം", tts: "ml-IN" },
];
export const ttsTag = (l: Lang) => LANGS.find((x) => x.id === l)?.tts ?? "en-IN";

export type Voice = "female" | "male" | "family";
export type MemberPrefs = {
  lang: Lang;
  voice: Voice;
  /** Recording made by a family member, played before the standard reminder */
  clipId?: string;
  clipSeconds?: number;
  /** Quiet hours: no phone calls inside this window */
  quietFrom: string;
  quietTo: string;
  /** Minutes after the dose time when each step of the family alert fires */
  appAfter: number;
  textAfter: number;
  callAfter: number;
};
export const DEFAULT_PREFS: MemberPrefs = { lang: "en", voice: "female", quietFrom: "22:00", quietTo: "06:00", appAfter: 30, textAfter: 45, callAfter: 60 };

export type DeviceInfo = { id: string; name: string; room: string; memberIds: string[]; pairedAt: number; model: string };
export type Contact = { id: string; name: string; phone: string; relation: string };
export type Assistant = { devices: DeviceInfo[]; prefs: Record<string, MemberPrefs>; contacts: Contact[]; countdown: number; refillLead: number };
export const EMPTY_ASSISTANT: Assistant = { devices: [], prefs: {}, contacts: [], countdown: 10, refillLead: 5 };
export const prefsOf = (a: Assistant | undefined, memberId: string): MemberPrefs => ({ ...DEFAULT_PREFS, ...(a?.prefs?.[memberId] ?? {}) });

/** Numbers the device reads out and the app lists. Confirm against official sources before launch. */
export const EMERGENCY_NUMBERS: { n: string; label: string; note?: string }[] = [
  { n: "112", label: "All emergencies", note: "Police, fire and ambulance" },
  { n: "108", label: "Ambulance", note: "Free in most states" },
  { n: "102", label: "Ambulance for mothers and babies", note: "Varies by state" },
  { n: "100", label: "Police" },
  { n: "101", label: "Fire" },
  { n: "181", label: "Women’s helpline" },
  { n: "1098", label: "Childline" },
  { n: "14416", label: "Tele-MANAS mental health" },
];

/* ---- events and server-side shapes the app also reads ---- */
export type EventType = "reminder" | "taken" | "later" | "no_answer" | "escalation" | "refill_due" | "sos" | "sos_cancel" | "sos_resolved" | "device_paired" | "device_offline" | "test";
export type AssistantEvent = { id: string; at: number; type: EventType; memberId?: string; text: string; channel?: string };
export type Refill = { id: string; medId: string; medName: string; productId?: string; memberId: string; daysLeft: number; at: number; status: "pending" | "approved" | "dismissed" };
export type Announcement = { id: string; kind: "refill" | "test"; memberId?: string; text: string; lang: Lang; at: number };
export type DeviceStatus = { id: string; lastSeen: number | null; online: boolean };
export type AssistantStatus = { devices: DeviceStatus[]; refills: Refill[]; sos: { id: string; at: number; deviceId?: string } | null; events: AssistantEvent[]; outbox: { id: string; at: number; channel: string; to: string; text: string }[]; announcements: Announcement[] };

/* ---- words the device says. Hindi and the South Indian languages are first drafts and need a native speaker to review. ---- */
type Phrases = { remind: string; again: string; thanks: string; later: string; refill: string; sos: string; cancelled: string; test: string; and: string };
const PHRASES: Record<Lang, Phrases> = {
  en: {
    remind: "{name}, it is {time}. Time for your {meds}. Press the green button when you have taken them.",
    again: "{name}, a reminder. Please take your {meds}, then press the green button.",
    thanks: "Thank you, {name}. Noted.",
    later: "Okay {name}, I will remind you again in 15 minutes.",
    refill: "{name}, your {med} will last {days} more days. I have asked your family to order more.",
    sos: "Help is being arranged. I am alerting your family now. Please call 112 for an ambulance.",
    cancelled: "Cancelled. No alert was sent.",
    test: "{name}, this is a test from MedMate Assistant. Everything is working.",
    and: "and",
  },
  hi: {
    remind: "{name}, अभी {time} हुए हैं। आपकी दवा लेने का समय हो गया है: {meds}। दवा लेने के बाद हरा बटन दबाइए।",
    again: "{name}, याद दिलाना है। कृपया अपनी दवा लीजिए: {meds}, फिर हरा बटन दबाइए।",
    thanks: "धन्यवाद {name}। दर्ज कर लिया।",
    later: "ठीक है {name}, मैं 15 मिनट बाद फिर याद दिलाऊँगा।",
    refill: "{name}, आपकी {med} अब {days} दिन और चलेगी। मैंने आपके परिवार से और मँगवाने को कहा है।",
    sos: "मदद का इंतज़ाम हो रहा है। मैं अभी आपके परिवार को खबर दे रहा हूँ। एम्बुलेंस के लिए कृपया 112 पर कॉल कीजिए।",
    cancelled: "रद्द किया। कोई सूचना नहीं भेजी गई।",
    test: "{name}, यह मेडमेट असिस्टेंट की जाँच है। सब ठीक चल रहा है।",
    and: "और",
  },
  kn: {
    remind: "{name}, ಈಗ {time}. ನಿಮ್ಮ ಔಷಧ ತೆಗೆದುಕೊಳ್ಳುವ ಸಮಯ: {meds}. ತೆಗೆದುಕೊಂಡ ನಂತರ ಹಸಿರು ಬಟನ್ ಒತ್ತಿರಿ.",
    again: "{name}, ನೆನಪಿಸುತ್ತಿದ್ದೇನೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಔಷಧ ತೆಗೆದುಕೊಳ್ಳಿ: {meds}, ನಂತರ ಹಸಿರು ಬಟನ್ ಒತ್ತಿರಿ.",
    thanks: "ಧನ್ಯವಾದಗಳು {name}. ದಾಖಲಿಸಿದ್ದೇನೆ.",
    later: "ಸರಿ {name}, 15 ನಿಮಿಷದ ನಂತರ ಮತ್ತೆ ನೆನಪಿಸುತ್ತೇನೆ.",
    refill: "{name}, ನಿಮ್ಮ {med} ಇನ್ನೂ {days} ದಿನ ಬರುತ್ತದೆ. ಹೆಚ್ಚು ತರಿಸಲು ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ ಹೇಳಿದ್ದೇನೆ.",
    sos: "ಸಹಾಯಕ್ಕೆ ವ್ಯವಸ್ಥೆ ಮಾಡುತ್ತಿದ್ದೇನೆ. ಈಗ ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ. ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗಾಗಿ ದಯವಿಟ್ಟು 112 ಗೆ ಕರೆ ಮಾಡಿ.",
    cancelled: "ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ. ಯಾವುದೇ ಸೂಚನೆ ಕಳುಹಿಸಿಲ್ಲ.",
    test: "{name}, ಇದು ಮೆಡ್‌ಮೇಟ್ ಅಸಿಸ್ಟೆಂಟ್‌ನ ಪರೀಕ್ಷೆ. ಎಲ್ಲವೂ ಸರಿಯಾಗಿದೆ.",
    and: "ಮತ್ತು",
  },
  ta: {
    remind: "{name}, இப்போது {time}. உங்கள் மருந்து எடுக்கும் நேரம்: {meds}. எடுத்த பிறகு பச்சை பொத்தானை அழுத்தவும்.",
    again: "{name}, நினைவூட்டல். தயவுசெய்து உங்கள் மருந்தை எடுங்கள்: {meds}, பிறகு பச்சை பொத்தானை அழுத்தவும்.",
    thanks: "நன்றி {name}. பதிவு செய்துவிட்டேன்.",
    later: "சரி {name}, 15 நிமிடத்தில் மீண்டும் நினைவூட்டுகிறேன்.",
    refill: "{name}, உங்கள் {med} இன்னும் {days} நாட்களுக்கு வரும். மேலும் வாங்க உங்கள் குடும்பத்திடம் சொல்லியுள்ளேன்.",
    sos: "உதவிக்கு ஏற்பாடு செய்கிறேன். இப்போது உங்கள் குடும்பத்தினருக்குத் தெரிவிக்கிறேன். ஆம்புலன்சுக்கு தயவுசெய்து 112 ஐ அழைக்கவும்.",
    cancelled: "ரத்து செய்யப்பட்டது. எந்த எச்சரிக்கையும் அனுப்பப்படவில்லை.",
    test: "{name}, இது மெட்மேட் அசிஸ்டன்ட் சோதனை. எல்லாம் சரியாக உள்ளது.",
    and: "மற்றும்",
  },
  te: {
    remind: "{name}, ఇప్పుడు {time}. మీ మందులు వేసుకునే సమయం: {meds}. వేసుకున్న తర్వాత ఆకుపచ్చ బటన్ నొక్కండి.",
    again: "{name}, గుర్తు చేస్తున్నాను. దయచేసి మీ మందులు వేసుకోండి: {meds}, తర్వాత ఆకుపచ్చ బటన్ నొక్కండి.",
    thanks: "ధన్యవాదాలు {name}. నమోదు చేశాను.",
    later: "సరే {name}, 15 నిమిషాల తర్వాత మళ్లీ గుర్తు చేస్తాను.",
    refill: "{name}, మీ {med} ఇంకా {days} రోజులు వస్తుంది. మరింత తెప్పించమని మీ కుటుంబానికి చెప్పాను.",
    sos: "సహాయం ఏర్పాటు చేస్తున్నాను. ఇప్పుడే మీ కుటుంబానికి తెలియజేస్తున్నాను. అంబులెన్స్ కోసం దయచేసి 112 కు కాల్ చేయండి.",
    cancelled: "రద్దు చేశాను. ఎలాంటి సందేశం పంపలేదు.",
    test: "{name}, ఇది మెడ్‌మేట్ అసిస్టెంట్ పరీక్ష. అన్నీ బాగానే ఉన్నాయి.",
    and: "మరియు",
  },
  ml: {
    remind: "{name}, ഇപ്പോൾ {time}. നിങ്ങളുടെ മരുന്ന് കഴിക്കാനുള്ള സമയം: {meds}. കഴിച്ച ശേഷം പച്ച ബട്ടൺ അമർത്തുക.",
    again: "{name}, ഓർമ്മപ്പെടുത്തൽ. ദയവായി നിങ്ങളുടെ മരുന്ന് കഴിക്കുക: {meds}, എന്നിട്ട് പച്ച ബട്ടൺ അമർത്തുക.",
    thanks: "നന്ദി {name}. രേഖപ്പെടുത്തി.",
    later: "ശരി {name}, 15 മിനിറ്റിനുശേഷം വീണ്ടും ഓർമ്മിപ്പിക്കാം.",
    refill: "{name}, നിങ്ങളുടെ {med} ഇനി {days} ദിവസം കൂടി മതിയാകും. കൂടുതൽ വാങ്ങാൻ കുടുംബത്തോട് പറഞ്ഞിട്ടുണ്ട്.",
    sos: "സഹായത്തിനുള്ള ക്രമീകരണം നടത്തുന്നു. ഇപ്പോൾ നിങ്ങളുടെ കുടുംബത്തെ അറിയിക്കുന്നു. ആംബുലൻസിനായി ദയവായി 112 ലേക്ക് വിളിക്കുക.",
    cancelled: "റദ്ദാക്കി. ഒരു അറിയിപ്പും അയച്ചിട്ടില്ല.",
    test: "{name}, ഇത് മെഡ്‌മേറ്റ് അസിസ്റ്റന്റിന്റെ പരിശോധനയാണ്. എല്ലാം ശരിയായി പ്രവർത്തിക്കുന്നു.",
    and: "ഒപ്പം",
  },
};
export type SpeechKind = keyof Omit<Phrases, "and">;
export function speech(kind: SpeechKind, lang: Lang, v: { name?: string; time?: string; meds?: string[]; med?: string; days?: number } = {}) {
  const p = PHRASES[lang] ?? PHRASES.en;
  const meds = (v.meds ?? []).length > 1 ? `${v.meds!.slice(0, -1).join(", ")} ${p.and} ${v.meds![v.meds!.length - 1]}` : (v.meds ?? [])[0] ?? "";
  return p[kind].replace("{name}", v.name ?? "").replace("{time}", v.time ?? "").replace("{meds}", meds).replace("{med}", v.med ?? "").replace("{days}", String(v.days ?? ""));
}

/* ---- schedule grouping used by the device sync and the engine ---- */
/** Dose keys look like `medId|2026-10-04|08:00`; a reminder groups every medicine due at one time for one person. */
export const groupKey = (memberId: string, date: string, time: string) => `${memberId}|${date}|${time}`;
export type DoseGroup = { key: string; memberId: string; date: string; time: string; meds: Med[]; doseKeys: string[] };
export function groupsOn(meds: Med[], memberId: string, date: string): DoseGroup[] {
  const map = new Map<string, DoseGroup>();
  for (const d of dosesOn(meds, memberId, date)) {
    const k = groupKey(memberId, date, d.time);
    const g = map.get(k) ?? { key: k, memberId, date, time: d.time, meds: [], doseKeys: [] };
    g.meds.push(d.med);
    g.doseKeys.push(doseKey(d.med.id, date, d.time));
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => a.time.localeCompare(b.time));
}
export const memberName = (id: string, family: Member[], selfName: string) => (id === "self" ? selfName || "you" : family.find((m) => m.id === id)?.name.split(" ")[0] ?? "");
export { fmtTime };

/** The home device is parked for now: while false, no screen in the app links to it. */
export const ASSISTANT_ENABLED = false;
