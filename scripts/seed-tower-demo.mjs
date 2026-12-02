// Loads (or resets) the Control Tower demo data: every tab filled, with times relative to now.
// Local only. Needs the dev server running (npm run dev); the data lives in the local database in .data/pg.
//   node scripts/seed-tower-demo.mjs
const base = process.env.BASE_URL || "http://localhost:3000";
const r = await fetch(`${base}/api/tower/demo`, { method: "POST" }).catch(() => null);
if (!r) { console.error(`Can't reach ${base}. Start the app first: npm run dev`); process.exit(1); }
const d = await r.json();
if (!r.ok) { console.error(d.error ?? r.status); process.exit(1); }
console.log(`Demo data loaded: ${d.summary}. Live demo customer +91 ${d.phone}. Open ${base}/tower`);
