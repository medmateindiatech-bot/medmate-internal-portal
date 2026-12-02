import { keyOf } from "./db";
import { HttpError } from "./http";
import { bumpChange, sql, tx, type Runner } from "./pg";
import type { SyncKey } from "./schema";
import { isLive, stageOf, type RuleOrder } from "./tower/rules";
import { recordDispensing } from "./register";

export type UserDoc = {
  phone: string;
  rev: number;
  createdAt: number;
  updatedAt: number;
  /** Bumped to sign the account out everywhere. Cookies carrying an older value are refused. */
  sessionEpoch?: number;
  data: Partial<Record<SyncKey, unknown>>;
};

/**
 * Customer records live in the kv table (bucket "users"). Every save checks the record has not changed since it was
 * read; if it has (the customer's phone synced, a rider moved the order, staff acted), the save is refused with a
 * 409 instead of quietly overwriting the other change. `updateUser` retries such a clash for you.
 */
const loadedRev = new WeakMap<UserDoc, number>();

export class ConflictError extends HttpError {
  constructor() { super(409, "This order just changed. Refresh and try again."); }
}

export async function loadUser(phone: string): Promise<UserDoc | null> {
  return loadUserByKey(keyOf(phone));
}
export async function loadUserByKey(key: string): Promise<UserDoc | null> {
  const r = await sql<{ value: UserDoc }>("select value from kv where bucket = 'users' and key = $1", [key]);
  const u = r[0]?.value ?? null;
  if (u) loadedRev.set(u, u.rev);
  return u;
}

type Addr = { id?: string; label?: string; line?: string; lat?: number; lng?: number; pin?: string };
type Ord = RuleOrder & { phId?: string; dest?: string };

/** Keeps the `orders` table in step with this customer's record (same transaction as the save). */
export async function projectOrders(q: Runner, key: string, u: UserDoc) {
  const orders = (Array.isArray(u.data.orders) ? u.data.orders : []) as Ord[];
  const addrs = (Array.isArray(u.data.addresses) ? u.data.addresses : []) as Addr[];
  const name = String(((u.data.profile ?? {}) as { name?: unknown }).name ?? "").slice(0, 60) || null;
  const rows = orders.filter((o) => o && typeof o.id === "string").map((o) => ({
    id: o.id, placed_at: Math.round(Number(o.at) || 0), stage: stageOf(o), status: o.status ?? null, live: isLive(o),
    ph_id: o.phId ?? null, addr: addrs.find((a) => a.id === o.dest) ?? null, data: o,
  }));
  const ids = rows.map((r) => r.id);
  const del = await q.query("delete from orders where user_key = $1 and not (id = any($2::text[])) returning id", [key, ids]);
  const up = await q.query(
    `insert into orders (user_key, id, phone, placed_at, stage, status, live, ph_id, cust_name, addr, updated_at, data)
     select $1, r.id, $2, r.placed_at, r.stage, r.status, r.live, r.ph_id, $3, r.addr, $4, r.data
     from jsonb_to_recordset($5::jsonb) as r(id text, placed_at bigint, stage int, status text, live boolean, ph_id text, addr jsonb, data jsonb)
     on conflict (user_key, id) do update set
       phone = excluded.phone, placed_at = excluded.placed_at, stage = excluded.stage, status = excluded.status, live = excluded.live,
       ph_id = excluded.ph_id, cust_name = excluded.cust_name, addr = excluded.addr, updated_at = excluded.updated_at, data = excluded.data
     where orders.data is distinct from excluded.data or orders.addr is distinct from excluded.addr or orders.cust_name is distinct from excluded.cust_name
     returning id`,
    [key, u.phone, name, Date.now(), JSON.stringify(rows)],
  );
  if (del.rows.length || up.rows.length) await bumpChange(q);
}

/**
 * Saves a customer record. Refused with ConflictError if someone else saved it after it was loaded. The new revision
 * is always at least one above the loaded one, whether or not the caller bumped `rev` itself.
 */
export async function saveUser(u: UserDoc): Promise<void> {
  const key = keyOf(u.phone);
  const base = loadedRev.get(u);
  await tx(async (q) => {
    const cur = await q.query<{ rev: string }>("select value->>'rev' as rev from kv where bucket = 'users' and key = $1 for update", [key]);
    if (base === undefined) {
      if (cur.rows.length) throw new ConflictError(); // a new account that already exists
    } else if (!cur.rows.length || Number(cur.rows[0].rev) !== base) throw new ConflictError();
    u.rev = Math.max(u.rev, (base ?? 0) + 1);
    u.updatedAt = Date.now();
    await q.query(
      `insert into kv (bucket, key, value) values ('users', $1, $2::jsonb)
       on conflict (bucket, key) do update set value = excluded.value, version = kv.version + 1, updated_at = now()`,
      [key, JSON.stringify(u)],
    );
    await projectOrders(q, key, u);
  });
  loadedRev.set(u, u.rev);
  // Schedule H1 register entries this save made due. Logged, never thrown: the save itself already succeeded.
  await recordDispensing(u).catch((e) => console.error("H1 register:", e));
}

/** Load, change and save, trying again (up to 3 times) if the record changed in between. `fn` may throw to stop. */
export async function updateUser<T>(key: string, fn: (u: UserDoc) => T | Promise<T>): Promise<{ u: UserDoc; out: T }> {
  for (let i = 0; ; i++) {
    const u = await loadUserByKey(key);
    if (!u) throw new HttpError(404, "Account not found");
    const out = await fn(u);
    try { await saveUser(u); return { u, out }; }
    catch (e) { if (!(e instanceof ConflictError) || i >= 2) throw e; }
  }
}

export async function createUser(phone: string): Promise<UserDoc> {
  const now = Date.now();
  const u: UserDoc = { phone, rev: 1, createdAt: now, updatedAt: now, data: {} };
  await saveUser(u);
  return u;
}

// ------------------------------------------------------------------ the orders table, for staff screens
export type OrderRow = { user_key: string; id: string; phone: string; placed_at: number; stage: number; status: string | null; live: boolean; ph_id: string | null; cust_name: string | null; addr: Addr | null; updated_at: number; data: Record<string, unknown> };

/** Orders that are live, changed since `since`, or were placed since `placedSince` (any that match), oldest first. */
export async function orderRows(opts: { since?: number; placedSince?: number; live?: boolean; userKey?: string } = {}): Promise<OrderRow[]> {
  const where: string[] = [], p: unknown[] = [];
  if (opts.userKey) { p.push(opts.userKey); where.push(`user_key = $${p.length}`); }
  const or: string[] = [];
  if (opts.live) or.push("live");
  if (opts.since !== undefined) { p.push(opts.since); or.push(`updated_at >= $${p.length}`); }
  if (opts.placedSince !== undefined) { p.push(opts.placedSince); or.push(`placed_at >= $${p.length}`); }
  if (or.length) where.push(`(${or.join(" or ")})`);
  const rows = await sql<OrderRow>(`select * from orders ${where.length ? "where " + where.join(" and ") : ""} order by placed_at`, p);
  return rows.map((r) => ({ ...r, placed_at: Number(r.placed_at), updated_at: Number(r.updated_at) }));
}

/** Customer records matching a SQL condition on `value` (the record). Read-only: load again before saving. */
export async function usersWhere(condition: string): Promise<UserDoc[]> {
  return (await sql<{ value: UserDoc }>(`select value from kv where bucket = 'users' and (${condition})`)).map((r) => r.value);
}

/**
 * Runs `fn` again (up to 3 tries in all) when it fails because a customer record changed under it. Use around a whole
 * action whose writes all go through saveUser, so a clash with the customer's phone or a rider is retried, not shown.
 */
export async function retryOnConflict<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) { if (!(e instanceof ConflictError) || i >= 2) throw e; }
  }
}
