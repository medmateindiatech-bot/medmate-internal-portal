// Runs MedMate's reminder and escalation engine every 5 minutes (was every minute until 2026-11-12: about
// 86,000 function runs a month used up the free Netlify credits). Reminders can go out up to 5 minutes late.
// Needs two environment variables on the site: TICK_SECRET (any long random text) and the built-in URL.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.TICK_SECRET;
  if (!base || !secret) return;
  await fetch(`${base}/api/engine/tick`, { method: "POST", headers: { "content-type": "application/json", "x-tick-secret": secret }, body: "{}" });
};

export const config = { schedule: "*/5 * * * *" };
