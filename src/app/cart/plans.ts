"use client";

import { bill, plans, type Plan } from "@/lib/data";
import { useApp } from "@/lib/store";

/**
 * Fulfilment options for the basket, each with `total` replaced by what the customer would really pay if they chose it:
 * the same bill() the checkout uses, with the applied coupon, the chosen speed and MedMate Money. So the amount on an
 * option is the "To pay" amount once it is selected.
 */
export function usePricedPlans(all = false): Plan[] {
  const app = useApp();
  const opts = { firstOrder: app.orders.length === 0, walletAvail: app.wallet, useWallet: app.useWallet };
  return plans(app.cart, all).map((p) => {
    const b = bill(app.cart, app.coupon, app.speed, p.ph, p.stops.slice(1), { ...opts, riders: p.parcels ? 2 : 1 });
    return { ...p, total: b.toPay, offers: { shops: b.offers.shops.map((x) => ({ name: x.ph.name.split(" ")[0], amount: x.total })), medmate: b.offers.medmateTotal + b.discount } };
  });
}
