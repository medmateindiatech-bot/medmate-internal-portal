"use client";

import { COUPONS, bill, pharmacy, viaList } from "@/lib/data";
import { useApp } from "@/lib/store";

/** Minimum item total for FLAT50. */
export const FLAT50_MIN = 399;

/** Full terms per coupon, shown on the offers page and in the cart. Every line here matches what the bill really does. */
export const COUPON_TERMS: Record<string, string[]> = {
  MEDMATE25: [
    "For your first MedMate order only.",
    "25% off health products (over-the-counter items). Prescription medicines are never discounted.",
    "No minimum order value.",
  ],
  FLAT50: [
    `Flat ₹50 off when your health products (over-the-counter items) add up to ₹${FLAT50_MIN} or more.`,
    "Prescription medicines do not count towards the minimum and are never discounted.",
  ],
  FREEDEL: [
    "Removes the delivery fee on any speed, including Express and extra pickups.",
    "The ₹5 handling charge still applies.",
  ],
};
export const COMMON_TERMS = [
  "One coupon per order. Coupons cannot be combined.",
  "MedMate Money can be used together with a coupon.",
  "The coupon is removed if you empty your cart, and after an order is placed.",
];

export type CouponCheck = { code: string; ok: boolean; save: number | null; why: string };

/**
 * Whether each coupon would apply to the cart as it is now, how much it would save, and why not if it does not.
 * Savings come from the same bill() the checkout uses, so the number shown is the number charged.
 */
export function useCouponChecks(): { checks: CouponCheck[]; best: CouponCheck | null; otcTotal: number; hasItems: boolean } {
  const app = useApp();
  const ph = app.cartPh ? pharmacy(app.cartPh) : null;
  const via = ph ? viaList(app.cartVia) : null;
  const opts = { firstOrder: app.orders.length === 0, riders: app.cartRiders };
  const none = bill(app.cart, null, app.speed, ph, via, opts);
  // After pharmacy and MedMate item offers: the same figure bill() works coupons out on.
  const otcTotal = none.otcAfter;
  const hasItems = none.basketCount > 0;
  const checks = Object.values(COUPONS).map(({ code }): CouponCheck => {
    if (code === "MEDMATE25") {
      if (!opts.firstOrder) return { code, ok: false, save: null, why: "For your first order only. You have ordered before." };
      if (!hasItems) return { code, ok: true, save: null, why: "Applies to health products once you add them" };
      if (otcTotal === 0) return { code, ok: false, save: null, why: "Your cart has only prescription medicines, which are never discounted" };
      const save = bill(app.cart, code, app.speed, ph, via, opts).discount;
      return { code, ok: true, save, why: none.needsRx ? "On health products only, not prescription medicines" : "On your health products" };
    }
    if (code === "FLAT50") {
      if (!hasItems) return { code, ok: true, save: null, why: `Needs ₹${FLAT50_MIN} of health products` };
      if (otcTotal < FLAT50_MIN) {
        const more = FLAT50_MIN - otcTotal;
        return { code, ok: false, save: null, why: none.needsRx ? `Add ₹${more} more of health products. Prescription medicines don’t count.` : `Add ₹${more} more to use it` };
      }
      return { code, ok: true, save: 50, why: "Your health products are above ₹399" };
    }
    if (code === "FREEDEL") {
      if (!hasItems) return { code, ok: true, save: null, why: "Removes the delivery fee" };
      if (!ph) return { code, ok: true, save: null, why: "Saving shows once you choose a pharmacy" };
      if (none.delivery === 0) return { code, ok: false, save: null, why: "Delivery is already ₹0 on this order" };
      return { code, ok: true, save: none.delivery, why: "Removes the delivery fee on this order" };
    }
    return { code, ok: true, save: null, why: "" };
  });
  const best = checks.filter((c) => c.ok && c.save).sort((a, b) => (b.save ?? 0) - (a.save ?? 0))[0] ?? null;
  return { checks, best, otcTotal, hasItems };
}
