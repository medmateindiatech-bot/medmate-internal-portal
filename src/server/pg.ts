import path from "path";

/**
 * PostgreSQL access (same approach as the MedMate clinic app).
 *
 * DATABASE_URL set   → that Postgres server (production: keep it in an India region).
 * On Netlify          → Netlify Database (a migration in netlify/database/migrations makes Netlify create it on deploy).
 * Neither, locally    → an embedded Postgres (PGlite) in .data/pg, so the app runs with no setup.
 *                      Refused on a deployment, so live data never lands in a throwaway file.
 *
 * Tables:
 *   kv      every record the app used to keep in Netlify Blobs (customers, prescriptions, OTPs, tower records…),
 *           one row per bucket + key. `version` goes up on every write.
 *   orders  one row per order, kept in step with the customer's record on every save, so staff screens can ask
 *           "which orders are live?" without reading every customer.
 *   changes a counter that goes up whenever an order or a tower record changes (drives instant updates).
 */
export type Runner = { query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>; exec(text: string): Promise<void> };
type Db = Runner & { tx<T>(fn: (q: Runner) => Promise<T>): Promise<T>; embedded: boolean };

export const SCHEMA = `
create table if not exists app_meta (key text primary key, value text not null);
create table if not exists kv (
  bucket text not null, key text not null, value jsonb not null,
  version bigint not null default 1, updated_at timestamptz not null default now(),
  primary key (bucket, key)
);
create table if not exists orders (
  user_key text not null, id text not null, phone text not null,
  placed_at bigint not null, stage int not null, status text, live boolean not null,
  ph_id text, city text, zone text, cust_name text, addr jsonb,
  updated_at bigint not null, data jsonb not null,
  primary key (user_key, id)
);
create index if not exists orders_live on orders (live) where live;
create index if not exists orders_updated on orders (updated_at);
create sequence if not exists change_seq;
`;

const deployed = !!(process.env.NETLIFY || process.env.NODE_ENV === "production") && process.env.MM_ALLOW_LOCAL_DB !== "1";

async function serverUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { getConnectionString } = await import("@netlify/database");
  try { return getConnectionString(); } catch { return undefined; }
}

async function connect(): Promise<Db> {
  const url = await serverUrl();
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({
      connectionString: url,
      max: Number(process.env.DATABASE_POOL ?? 5),
      ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: process.env.DATABASE_SSL !== "no-verify" },
    });
    const runner = (c: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Runner => ({
      query: async (t, p) => (await c.query(t, p)) as { rows: never[] },
      exec: async (t) => { await c.query(t); },
    });
    return {
      ...runner(pool), embedded: false,
      async tx(fn) {
        const client = await pool.connect();
        try { await client.query("BEGIN"); const out = await fn(runner(client)); await client.query("COMMIT"); return out; }
        catch (e) { await client.query("ROLLBACK"); throw e; }
        finally { client.release(); }
      },
    };
  }
  if (deployed) throw new Error("No database: set DATABASE_URL or add Netlify Database to the site");
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdir } = await import("fs/promises");
  await mkdir(path.join(process.cwd(), ".data"), { recursive: true });
  const pg = await PGlite.create(process.env.MM_PG_DIR || path.join(process.cwd(), ".data", "pg"));
  const runner = (c: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }>; exec: (t: string) => Promise<unknown> }): Runner => ({
    query: async (t, p) => (await c.query(t, p)) as { rows: never[] },
    exec: async (t) => { await c.exec(t); },
  });
  // PGlite runs one statement at a time; queue transactions so they never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const tx = <T>(fn: (q: Runner) => Promise<T>) => { const run = chain.then(() => pg.transaction((t) => fn(runner(t)))); chain = run.catch(() => {}); return run as Promise<T>; };
  return { ...runner(pg), tx, embedded: true };
}

const g = globalThis as unknown as { __mmPg?: Promise<Db> };

/** The database, created and brought up to date on first use (one connection per server process). */
export function pg(): Promise<Db> {
  if (!g.__mmPg) {
    g.__mmPg = (async () => {
      const d = await connect();
      await d.exec(SCHEMA);
      const { importOldData } = await import("./import");
      await importOldData(d);
      return d;
    })().catch((e) => { g.__mmPg = undefined; throw e; });
  }
  return g.__mmPg;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await (await pg()).query<T>(text, params)).rows;
}
export async function tx<T>(fn: (q: Runner) => Promise<T>): Promise<T> {
  return (await pg()).tx(fn);
}
/** Marks that something staff screens show has changed. */
export const bumpChange = (q: Runner) => q.query("select nextval('change_seq')");
