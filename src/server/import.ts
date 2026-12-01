import { promises as fs } from "fs";
import path from "path";
import type { Runner } from "./pg";
import { projectOrders, type UserDoc } from "./user";

/**
 * One-time move of the app's records from where they used to live into PostgreSQL:
 *   - locally: the JSON files in .data/ (users.json, rx.json, tower.json…)
 *   - on Netlify: the Netlify Blobs stores named medmate-<bucket>
 * Runs on first start only (marked in app_meta), copies every record, then fills the orders table.
 * The old files and blobs are left untouched, so nothing is lost if the move has to be redone.
 *
 * To import again (for example after testing a preview while the live site kept writing to Blobs), set
 * MM_IMPORT_VERSION to a new value (v2, v3…) and redeploy. A customer record is taken only if it is newer (higher
 * rev) than the one already in the database, and other records only if missing, so nothing newer is overwritten.
 */
const BUCKETS = ["users", "otp", "ratelimit", "rx", "leads", "devices", "pairing", "ops", "events", "clips", "riderloc", "tower", "riders"] as const;
const SKIP = new Set(["ratelimit", "otp"]); // short-lived; no need to carry over

export async function importOldData(q: Runner & { tx<T>(fn: (q: Runner) => Promise<T>): Promise<T> }) {
  const mark = `imported_${(process.env.MM_IMPORT_VERSION || "v1").replace(/[^a-z0-9]/gi, "").slice(0, 10) || "v1"}`;
  const done = await q.query("select value from app_meta where key = $1", [mark]);
  if (done.rows.length) return;
  const onNetlify = !!(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT);
  const counts: Record<string, number> = {};
  await q.tx(async (t) => {
    // Another server process may be doing the same at this moment: only the first one through does the work.
    const claim = await t.query("insert into app_meta (key, value) values ($1, $2) on conflict (key) do nothing returning key", [mark, new Date().toISOString()]);
    if (!claim.rows.length) return;
    for (const bucket of BUCKETS) {
      if (SKIP.has(bucket)) continue;
      const records = onNetlify ? await fromBlobs(bucket) : await fromFile(bucket);
      for (const [key, value] of records) {
        const r = bucket === "users"
          ? await t.query(`insert into kv (bucket, key, value) values ($1, $2, $3::jsonb) on conflict (bucket, key) do update set value = excluded.value, version = kv.version + 1, updated_at = now()
              where coalesce((excluded.value->>'rev')::bigint, 0) > coalesce((kv.value->>'rev')::bigint, 0) returning key`, [bucket, key, JSON.stringify(value)])
          : await t.query("insert into kv (bucket, key, value) values ($1, $2, $3::jsonb) on conflict (bucket, key) do nothing returning key", [bucket, key, JSON.stringify(value)]);
        if (bucket === "users" && r.rows.length) await projectOrders(t, key, value as UserDoc);
      }
      counts[bucket] = records.length;
    }
    await t.query("update app_meta set value = $1 where key = $2", [`${new Date().toISOString()} ${JSON.stringify(counts)}`, mark]);
  });
  if (Object.keys(counts).length) console.info("[db] imported old records into PostgreSQL:", counts);
}

async function fromFile(bucket: string): Promise<[string, unknown][]> {
  try { return Object.entries(JSON.parse(await fs.readFile(path.join(process.cwd(), ".data", `${bucket}.json`), "utf8"))); }
  catch { return []; }
}

async function fromBlobs(bucket: string): Promise<[string, unknown][]> {
  const { getStore } = await import("@netlify/blobs");
  const store = getStore({ name: `medmate-${bucket}`, consistency: "strong" });
  const out: [string, unknown][] = [];
  for await (const page of store.list({ paginate: true })) {
    for (const b of page.blobs) {
      const v = await store.get(b.key, { type: "json" }).catch(() => null);
      if (v != null) out.push([b.key, v]);
    }
  }
  return out;
}
