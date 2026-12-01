"use client";

import { useApp } from "@/lib/store";
import { useCouponChecks } from "./coupons";

/**
 * One tap behaviour for coupon chips outside checkout (product page, storefront), using the cart's own eligibility check:
 * - not eligible: say why, change nothing;
 * - already applied: tapping removes it, with Undo;
 * - another coupon applied: replace it, and offer Undo back to the old one;
 * - otherwise apply it, with Undo.
 */
export function useCouponTap() {
  const app = useApp();
  const { checks } = useCouponChecks();
  const check = (code: string) => checks.find((c) => c.code === code);
  const caption = (code: string) => {
    if (app.coupon === code) return "applied · tap to remove";
    const c = check(code);
    if (c && !c.ok) return c.why;
    return app.coupon ? `tap to use instead of ${app.coupon}` : "tap to apply";
  };
  const tap = (code: string) => {
    const prev = app.coupon;
    if (prev === code) {
      app.set({ coupon: null });
      app.notify(`${code} removed`, { label: "Undo", run: () => app.set({ coupon: code }) });
      return;
    }
    const c = check(code);
    if (c && !c.ok) { app.notify(c.why, undefined, "warn"); return; }
    app.set({ coupon: code });
    app.notify(prev ? `${code} will apply at checkout instead of ${prev}` : `${code} will apply at checkout`, { label: "Undo", run: () => app.set({ coupon: prev }) });
  };
  return { tap, caption, eligible: (code: string) => check(code)?.ok ?? true };
}
