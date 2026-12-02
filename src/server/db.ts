import { createHash } from "crypto";
import { bumpChange, sql, tx } from "./pg";

/**
 * Key-value records, one row per bucket + key in the PostgreSQL `kv` table (see pg.ts). Until December 2026 these
 * lived in Netlify Blobs and local JSON files; pg.ts imports those once, on first start.
 *
 * Customer records ("users") are written only through user.ts, which checks nobody changed the record since it was
 * read and keeps the `orders` table in step.
 */
export type Bucket = "users" | "otp" | "ratelimit" | "rx" | "leads" | "devices" | "pairing" | "ops" | "events" | "clips" | "riderloc" | "tower" | "riders" | "compliance" | "stock" | "cases" | "outbox" | "partners" | "dispatch" | "chats";

export const keyOf = (phone: string) => createHash("sha256").update(phone).digest("hex").slice(0, 32);

/** Buckets whose changes staff screens should hear about at once. */
const WATCHED = new Set<Bucket>(["tower", "riderloc", "riders", "compliance", "stock", "cases", "partners", "dispatch", "chats", "leads"]);

export async function dbGet<T>(bucket: Bucket, key: string): Promise<T | null> {
  const r = await sql<{ value: T }>("select value from kv where bucket = $1 and key = $2", [bucket, key]);
  return r[0]?.value ?? null;
}

/** Many records at once, in the order of `keys` (missing ones are skipped). */
export async function dbGetMany<T>(bucket: Bucket, keys: string[]): Promise<{ key: string; value: T }[]> {
  if (!keys.length) return [];
  const r = await sql<{ key: string; value: T }>("select key, value from kv where bucket = $1 and key = any($2::text[])", [bucket, keys]);
  const m = new Map(r.map((x) => [x.key, x.value]));
  return keys.flatMap((k) => (m.has(k) ? [{ key: k, value: m.get(k)! }] : []));
}

export async function dbSet(bucket: Bucket, key: string, value: unknown): Promise<void> {
  if (bucket === "users") throw new Error("Save customer records with saveUser()");
  await tx(async (q) => {
    await q.query(
      `insert into kv (bucket, key, value) values ($1, $2, $3::jsonb)
       on conflict (bucket, key) do update set value = excluded.value, version = kv.version + 1, updated_at = now()`,
      [bucket, key, JSON.stringify(value)],
    );
    if (WATCHED.has(bucket)) await bumpChange(q);
  });
}

export async function dbDel(bucket: Bucket, key: string): Promise<void> {
  await tx(async (q) => {
    const gone = await q.query("delete from kv where bucket = $1 and key = $2 returning key", [bucket, key]);
    if (bucket === "users") await q.query("delete from orders where user_key = $1", [key]);
    // Only a real deletion counts as a change (deleting something already gone must not wake every screen).
    if (gone.rows.length && (WATCHED.has(bucket) || bucket === "users")) await bumpChange(q);
  });
}

/**
 * Writes `value` only if `key` does not exist yet, as one atomic step. Returns false when the key was already there.
 * Lets many people write at once without overwriting each other: give each record its own key and use this.
 */
export async function dbAdd(bucket: Bucket, key: string, value: unknown): Promise<boolean> {
  return tx(async (q) => {
    const r = await q.query("insert into kv (bucket, key, value) values ($1, $2, $3::jsonb) on conflict (bucket, key) do nothing returning key", [bucket, key, JSON.stringify(value)]);
    if (r.rows.length && WATCHED.has(bucket)) await bumpChange(q);
    return r.rows.length > 0;
  });
}

/** Keys in a bucket that start with `prefix`, in key order. */
export async function dbList(bucket: Bucket, prefix: string): Promise<string[]> {
  return (await sql<{ key: string }>("select key from kv where bucket = $1 and starts_with(key, $2) order by key", [bucket, prefix])).map((r) => r.key);
}

/** Every key in a bucket. Avoid for "users": ask the `orders` table instead. */
export async function dbKeys(bucket: Bucket): Promise<string[]> {
  return (await sql<{ key: string }>("select key from kv where bucket = $1", [bucket])).map((r) => r.key);
}
