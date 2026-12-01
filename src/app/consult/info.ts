/** Facts about the doctor call shared by the consult screens. Hours match the review desk. */
export const CALL_HOURS = "8 AM to 11 PM";
export const inCallHours = (d: Date = new Date()) => d.getHours() >= 8 && d.getHours() < 23;
export const KEEP_READY: [string, string][] = [
  ["pill", "The medicines you take now, or their strips"],
  ["rx-doc", "Any old prescription or recent test reports"],
  ["alert", "Allergies and long-term conditions (diabetes, BP, thyroid)"],
  ["user", "The patient nearby, if the medicine is for someone else"],
  ["phone", "Your phone charged, in a quiet place"],
];
