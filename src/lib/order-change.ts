import { bill, parcelBills, pharmacy, plans, priceAt, product, repriceLines, sellers, worthShowing, SECOND_PICKUP_FEE, viaList, type Pharmacy, type Plan, type Product } from "./data";
import type { Order, OrderParcel } from "./store";

type Line = { product: Product; qty: number; price: number; ph: Pharmacy };
const linesOf = (o: Order): Line[] => o.lines.flatMap((l) => { const p = product(l.id); return p ? [{ product: p, qty: l.qty, price: l.price ?? p.price, ph: pharmacy(l.ph ?? o.phId) }] : []; });
const stopsOf = (o: Order) => [pharmacy(o.phId), ...viaList(o.via)];

/** The furthest-behind parcel still coming sets the order's stage. */
export const parcelStage = (ps: OrderParcel[]): 0 | 1 | 2 | 3 => { const live = ps.filter((x) => !x.cancelled); return live.length ? (Math.min(...live.map((x) => x.stage)) as 0 | 1 | 2 | 3) : 3; };

/** An order's numbers after its lines change. Anything already agreed keeps its stage; the customer has approved the total. */
function withLines(o: Order, lines: Line[], delivery: number, stops: Pharmacy[]): Partial<Order> {
  const r = repriceLines(lines, o.coupon, delivery, o.handling ?? 5, o.walletUsed ?? 0);
  const groups = o.parcels?.map((g) => ({ g, stops: stops.filter((s) => g.stops.includes(s.id) || (lines.some((l) => l.ph.id === s.id) && !o.parcels!.some((q) => q.stops.includes(s.id)) && g.n === 1)) }));
  const priced = groups ? parcelBills(groups.map((x) => ({ stops: x.stops, eta: x.g.eta })), lines, r.offers, r.discount, delivery, o.handling ?? 5, r.walletUsed) : null;
  return {
    lines: lines.map((l) => ({ id: l.product.id, qty: l.qty, price: l.price, ph: l.ph.id })),
    total: r.total, discount: r.discount || undefined, shopOffers: r.offers.shopTotal || undefined, medmateOffers: r.offers.medmateTotal || undefined,
    delivery, walletUsed: r.walletUsed || undefined,
    phId: stops[0]?.id ?? o.phId, via: stops.length > 1 ? stops.slice(1).map((x) => x.id).join(",") : undefined,
    rxPending: lines.some((l) => l.product.rx) ? o.rxPending : undefined,
    parcels: groups && priced ? groups.map((x, i) => ({ ...x.g, ...priced[i] })) : undefined,
    issue: undefined,
  };
}

/** What the customer can do when a pharmacy can't supply one item. A prescription medicine never moves without a new pharmacist check. */
export function itemChoices(o: Order) {
  const issue = o.issue!;
  const all = linesOf(o);
  const line = all.find((l) => l.product.id === issue.id);
  if (!line) return null;
  const stops = stopsOf(o);
  const rest = all.filter((l) => l !== line);
  const removedStops = stops.filter((s) => rest.some((l) => l.ph.id === s.id));
  const remove = rest.length ? withLines(o, rest, o.delivery ?? 0, removedStops.length ? removedStops : stops) : null;
  const alt = line.product.rx ? undefined : [...stops.filter((s) => s.id !== issue.ph), ...sellers(line.product.id).filter((s) => !stops.includes(s) && s.id !== issue.ph)].find((s) => sellers(line.product.id).includes(s));
  const added = alt && !stops.includes(alt);
  const move = alt ? withLines(o, all.map((l) => (l === line ? { ...l, ph: alt, price: priceAt(l.product, alt) } : l)), (o.delivery ?? 0) + (added ? SECOND_PICKUP_FEE : 0), added ? [...stops, alt] : stops) : null;
  // The pharmacist offered the same medicine in another brand, from the same pharmacy: no extra stop.
  const subP = issue.sub ? product(issue.sub.id) : undefined;
  const swap = subP ? withLines(o, all.map((l) => (l === line ? { ...l, product: subP, price: issue.sub!.price } : l)), o.delivery ?? 0, stops) : null;
  const sub = subP && swap ? { name: subP.name, brand: subP.brand, price: issue.sub!.price, was: line.price, patch: swap } : null;
  return { name: line.product.name, rx: !!line.product.rx, shop: pharmacy(issue.ph).name, alt, price: alt ? priceAt(line.product, alt) : 0, added: !!added, move: line.product.rx ? null : move, remove, sub };
}

/** The next-best pharmacies when one doesn't respond, none of them the one that went quiet. */
export function pharmacyChoices(o: Order): { plan: Plan; total: number; patch: Partial<Order> }[] {
  const cart = Object.fromEntries(o.lines.map((l) => [l.id, l.qty]));
  const usable = plans(cart, true).filter((p) => !p.missing.length && !p.stops.some((s) => s.id === o.issue?.ph));
  return worthShowing(usable).slice(0, 2).map((plan) => {
    const b = bill(cart, o.coupon ?? null, o.speed, plan.ph, plan.stops.slice(1), { firstOrder: true, walletAvail: o.walletUsed ?? 0, useWallet: true, riders: plan.parcels ? 2 : 1 });
    return { plan, total: b.toPay, patch: {
      phId: plan.ph.id, via: plan.stops.length > 1 ? plan.stops.slice(1).map((x) => x.id).join(",") : undefined,
      lines: b.lines.map((l) => ({ id: l.product.id, qty: l.qty, price: l.price, ph: l.ph?.id })), total: b.toPay, eta: b.eta, delivery: b.delivery,
      discount: b.discount || undefined, shopOffers: b.offers.shopTotal || undefined, medmateOffers: b.offers.medmateTotal || undefined, walletUsed: b.walletUsed || undefined,
      parcels: b.parcels ? b.parcels.map((x) => ({ ...x, stage: 0 as const, stageAt: [Date.now()] })) : undefined, issue: undefined,
    } };
  });
}

/** Cancelling one parcel: the customer doesn't pay for it, and the rest of the order isn't touched. */
export function cancelParcelPatch(o: Order, n: number): Partial<Order> {
  const ps = (o.parcels ?? []).map((x) => (x.n === n ? { ...x, cancelled: true, delayed: undefined } : x));
  const gone = ps.find((x) => x.n === n)!;
  const stage = parcelStage(ps);
  const stageAt = [...(o.stageAt ?? [o.at])];
  if (stage > (o.stage ?? 0)) stageAt[stage] = Date.now();
  return { parcels: ps, stage, stageAt, total: o.total - gone.amount, walletUsed: Math.max(0, (o.walletUsed ?? 0) - gone.wallet) || undefined, rxPending: ps.some((x) => !x.cancelled && x.rx) ? o.rxPending : undefined };
}
