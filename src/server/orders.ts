import { orderRows } from "./user";
import { HttpError } from "./http";
import { loadUser, loadUserByKey, saveUser, type UserDoc } from "./user";

type Parcel = { n: number; rx?: boolean; stage: number; stageAt?: number[]; rider?: { name: string; phone: string }; delayed?: boolean; cancelled?: boolean };
type Ord = Record<string, unknown> & { id: string; stage?: number; stageAt?: number[]; status?: string; rxPending?: boolean; at: number; parcels?: Parcel[]; issue?: unknown; delayed?: boolean; lines?: { id: string; ph?: string }[]; phId?: string };

/** Orders that still need the pharmacy or a rider, oldest first, across all accounts. */
export async function liveOrders() {
  const out: { phone: string; order: Ord; address: Record<string, unknown> | null; rxStatus: string | null }[] = [];
  // The orders table says which orders are live; only their customers' records are read (for prescription status).
  const docs = new Map<string, UserDoc | null>();
  for (const r of await orderRows({ live: true })) {
    const o = r.data as Ord;
    if (o.status === "cancelled" || (o.stage ?? 0) >= 3 || o.stage === undefined) continue;
    let rx = null as { id?: string; status?: string } | null | undefined;
    if (o.rxId) {
      if (!docs.has(r.user_key)) docs.set(r.user_key, await loadUserByKey(r.user_key));
      rx = docs.get(r.user_key)?.data.rx as typeof rx;
    }
    out.push({ phone: r.phone, order: o, address: (r.addr as Record<string, unknown> | null) ?? null, rxStatus: o.rxId && rx?.id === o.rxId ? (rx.status ?? "pending") : null });
  }
  return out.sort((a, b) => a.order.at - b.order.at);
}

/** Moves an order to the next stage. Packing cannot start while a prescription is still unverified. */
export async function setOrderStage(d: { phone: string; orderId: string; stage: number; parcel?: number; rider?: { name: string; phone: string } }) {
  const u = await loadUser(d.phone);
  const orders = Array.isArray(u?.data.orders) ? (u!.data.orders as Ord[]) : [];
  const o = orders.find((x) => x.id === d.orderId);
  if (!u || !o) throw new HttpError(404, "Order not found");
  if (o.status === "cancelled") throw new HttpError(409, "The customer cancelled this order");
  if (o.issue) throw new HttpError(409, "Waiting for the customer to answer the supply problem");
  const riderOf = () => (d.rider && d.rider.name ? { name: d.rider.name.slice(0, 60), phone: d.rider.phone.replace(/\D/g, "").slice(0, 12) } : undefined);
  if (o.parcels?.length) {
    const g = o.parcels.find((x) => x.n === d.parcel);
    if (!g || g.cancelled) throw new HttpError(404, "Parcel not found");
    if (d.stage !== g.stage + 1) throw new HttpError(409, `Parcel is at stage ${g.stage}; next is ${g.stage + 1}`);
    if (d.stage >= 1 && g.rx && o.rxPending) throw new HttpError(409, "Prescription is not verified yet");
    const now = Date.now();
    const gAt = [...(g.stageAt ?? [])];
    gAt[d.stage] = now;
    const parcels = o.parcels.map((x) => (x === g ? { ...x, stage: d.stage, stageAt: gAt, rider: riderOf() ?? x.rider, delayed: riderOf() ? undefined : x.delayed } : x));
    const stage = Math.min(...parcels.filter((x) => !x.cancelled).map((x) => x.stage));
    const stageAt = [...(o.stageAt ?? [o.at])];
    if (stage > (o.stage ?? 0)) stageAt[stage] = now;
    u.data.orders = orders.map((x) => (x.id === d.orderId ? { ...o, parcels, stage, stageAt } : x));
    u.rev += 1;
    u.updatedAt = now;
    await saveUser(u);
    return;
  }
  const cur = o.stage ?? 0;
  if (d.stage !== cur + 1) throw new HttpError(409, `Order is at stage ${cur}; next is ${cur + 1}`);
  if (d.stage >= 1 && o.rxPending) throw new HttpError(409, "Prescription is not verified yet");
  const stageAt = [...(o.stageAt ?? [o.at])];
  stageAt[d.stage] = Date.now();
  const next: Ord = { ...o, stage: d.stage, stageAt };
  if (d.rider && d.rider.name) next.rider = { name: d.rider.name.slice(0, 60), phone: d.rider.phone.replace(/\D/g, "").slice(0, 12) };
  u.data.orders = orders.map((x) => (x.id === d.orderId ? next : x));
  u.rev += 1;
  u.updatedAt = Date.now();
  await saveUser(u);
}

/** Stands in for the pharmacy and rider apps: the desk reports a supply problem, a pharmacy that didn't respond, or a rider who can't finish. */
export async function flagOrder(d: { phone: string; orderId: string; flag: "item" | "pharmacy" | "delay" | "rider"; itemId?: string; parcel?: number; rider?: { name: string; phone: string } }) {
  const u = await loadUser(d.phone);
  const orders = Array.isArray(u?.data.orders) ? (u!.data.orders as Ord[]) : [];
  const o = orders.find((x) => x.id === d.orderId);
  if (!u || !o) throw new HttpError(404, "Order not found");
  if (o.status === "cancelled") throw new HttpError(409, "The customer cancelled this order");
  let next: Ord = o;
  if (d.flag === "item" || d.flag === "pharmacy") {
    if (o.issue) throw new HttpError(409, "The customer is already answering a supply problem");
    if ((o.stage ?? 0) !== 0) throw new HttpError(409, "Only before packing starts");
    const line = o.lines?.find((l) => l.id === d.itemId);
    if (d.flag === "item" && !line) throw new HttpError(404, "Item not found");
    next = { ...o, issue: { kind: d.flag, id: d.itemId, ph: line?.ph ?? o.phId, at: Date.now() } };
  } else {
    const rider = d.flag === "rider" && d.rider?.name ? { name: d.rider.name.slice(0, 60), phone: d.rider.phone.replace(/\D/g, "").slice(0, 12) } : undefined;
    if (d.flag === "rider" && !rider) throw new HttpError(400, "Rider name and number are required");
    if (o.parcels?.length) next = { ...o, parcels: o.parcels.map((x) => (x.n === d.parcel ? { ...x, delayed: d.flag === "delay", rider: rider ?? x.rider } : x)) };
    else next = { ...o, delayed: d.flag === "delay" ? true : undefined, rider: rider ?? (o.rider as Ord["rider"]) };
  }
  u.data.orders = orders.map((x) => (x.id === d.orderId ? next : x));
  u.rev += 1;
  u.updatedAt = Date.now();
  await saveUser(u);
}
