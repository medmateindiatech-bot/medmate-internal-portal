"use client";

import { Icon } from "@/components/ui";
import { SECOND_PICKUP_FEE, etaLabel, inr, plural, type Plan } from "@/lib/data";

/** The single most useful label for an option, in plain words. */
function label(plan: Plan) {
  if (plan.tags.includes("Recommended")) return { text: "Best choice", tone: "bg-gold text-forest" };
  if (plan.tags.includes("Send now")) return { text: "Send now", tone: "bg-mint-100 text-green-700" };
  if (plan.far && plan.missing.length === 0) return { text: "Complete order", tone: "bg-gold/30 text-forest" };
  if (plan.tags.includes("Lowest total")) return { text: "Cheapest", tone: "bg-mint-100 text-green-700" };
  if (plan.tags.includes("Fastest")) return { text: "Fastest", tone: "bg-mint-100 text-green-700" };
  return null;
}

/** The trade-off against the top option, in plain words: "₹22 more · 6 min faster". */
function versus(plan: Plan, base: Plan) {
  const cost = plan.total - base.total;
  const time = base.eta - plan.eta;
  const parts = [cost ? `${inr(Math.abs(cost))} ${cost > 0 ? "more" : "less"}` : "Same price", time ? `${Math.abs(time)} min ${time > 0 ? "faster" : "slower"}` : "same time"];
  return { text: parts.join(" · "), tone: "bg-gold-50 text-gold-ink" };
}

/**
 * One fulfilment option as a compact row: who, how fast, delivery charge, what's in stock, and the total.
 * With `base`, the top option in the list, the tag states the trade-off against it.
 */
/** `compact` (checkout, options not chosen): one row with name, time, delivery and total, plus a short line only if items are missing.
 *  The chosen option always shows every detail. */
export function PlanCard({ plan, basket, active, onSelect, base, cheapest, compact = false }: { plan: Plan; basket: number; active?: boolean; onSelect: () => void; base?: Plan; cheapest?: boolean; compact?: boolean }) {
  const full = plan.missing.length === 0;
  const tag = base ? (plan.id === base.id ? { text: cheapest ? "Lowest price" : "Best choice", tone: "bg-gold text-forest" } : full ? versus(plan, base) : { text: plan.tags.includes("Send now") ? "Send now" : "Part order", tone: "bg-gold-50 text-gold-ink" }) : label(plan);
  const best = plan.tags.includes("Recommended");
  const brief = compact && !active;
  return (
    <button type="button" onClick={onSelect} aria-pressed={!!active} className={`press flex w-full flex-col gap-2 rounded-2xl bg-surface text-left ${brief ? "px-3 py-2.5" : "p-3"} ${active || (best && !base) ? "border-[1.5px] border-green" : "border border-mint-200"}`}>
      <span className="flex w-full items-center gap-3">
        <span className="flex shrink-0">
          <span className={`t-btn-s flex size-10 items-center justify-center rounded-xl ${active || (best && !base) ? "bg-forest text-gold" : "bg-mint-100 text-forest"}`}>{plan.ph.initials}</span>
          {plan.stops.slice(1).map((x) => <span key={x.id} className="t-btn-s -ml-2 flex size-10 items-center justify-center rounded-xl border-2 border-surface bg-gold text-forest">{x.initials}</span>)}
        </span>
        <span className="min-w-0 flex-1">
          {tag && <span className={`t-tag mb-0.5 inline-block rounded-md px-1.5 ${tag.tone}`}>{tag.text}</span>}
          <span className="t-title block truncate">{plan.stops.length > 3 ? `${plan.stops.length} pharmacies` : plan.stops.length > 1 ? plan.stops.map((x) => x.name.split(" ")[0]).join(" + ") : plan.ph.name}</span>
          <span className="t-caption flex flex-wrap items-center gap-x-1 whitespace-nowrap text-ink-2">
            <Icon name="scooter" size={12} className="text-green-700" /><b className="text-ink">{etaLabel(plan.eta)}</b>
            {plan.stops.length === 1 && <><span className="text-faint">·</span><span>{plan.ph.km} km</span></>}
            <span className="text-faint">·</span>
            <span className={plan.delivery ? "" : "font-bold text-green-700"}>{plan.delivery ? `${inr(plan.delivery)} delivery${plan.far ? " incl. far fee" : ""}${plan.parcels ? " · 2 partners" : ""}` : "No delivery fee"}</span>
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="t-total block text-forest">{inr(plan.total)}</span>
          <span className="t-micro text-muted">to pay</span>
        </span>
        <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] ${active ? "border-green bg-green text-white" : "border-line-2"}`}>{active && <Icon name="check" size={12} />}</span>
      </span>
      {brief ? (!full && <span className="t-caption w-full truncate text-red">{plan.count} of {basket} in stock · missing {plan.missing.map((m) => m.product.name).join(", ")}</span>) : <>
      {plan.parcels && (
        <span className="t-caption flex w-full flex-col gap-0.5 rounded-lg bg-gold-50 px-2 py-1 text-gold-ink">
          {plan.parcels.map((g, i) => <span key={i} className="flex gap-2"><span className="min-w-0 flex-1">Parcel {i + 1} · {g.stops.map((x) => x.name.split(" ")[0]).join(" + ")}</span><span className="shrink-0">{etaLabel(g.eta)}</span></span>)}
        </span>
      )}
      {plan.stops.length > 1 && !plan.parcels && (
        <span className="t-caption flex w-full flex-wrap gap-1">
          {plan.stops.map((x) => {
            const n = plan.lines.filter((l) => l.ph.id === x.id).reduce((q, l) => q + l.qty, 0);
            return <span key={x.id} className="rounded-md border border-line bg-mint-50 px-1.5 text-ink-2">{x.name.split(" ")[0]} · {x.km} km · {plural(n, "item")}</span>;
          })}
          <span className="rounded-md border border-line bg-mint-50 px-1.5 text-ink-2">+{inr(SECOND_PICKUP_FEE * (plan.stops.length - 1))} pickup{plan.stops.length > 2 ? "s" : ""}</span>
        </span>
      )}
      {plan.offers && (plan.offers.medmate > 0 || plan.offers.shops.length > 0) && <span className="t-caption w-full text-green-700">Includes {[...plan.offers.shops.map((x) => `${inr(x.amount)} ${x.name} offers`), ...(plan.offers.medmate ? [`${inr(plan.offers.medmate)} MedMate offers`] : [])].join(" and ")}</span>}
      <span className={`t-caption flex w-full items-start gap-1.5 rounded-lg px-2 py-1 ${full ? "bg-mint-50 text-green-700" : "bg-red-bg text-red"}`}>
        <Icon name={full ? "check" : "info"} size={14} className="mt-px shrink-0" />
        <span className="min-w-0 flex-1">{full ? (plan.parcels ? `${basket === 1 ? "Your item" : `All ${basket} items`} · arrives in 2 parcels` : plan.stops.length > 1 ? `${basket === 1 ? "Your item" : `All ${basket} items`} · one rider collects from ${plan.stops.length === 2 ? "both" : "all three"} shops` : basket === 1 ? "In stock" : `All ${basket} items in stock`) : `${plan.count} of ${basket} in stock · missing ${plan.missing.map((m) => m.product.name).join(", ")} · stays in your basket`}</span>
      </span>
      {plan.far && <span className="t-caption flex w-full items-start gap-1.5 rounded-lg bg-gold/20 px-2 py-1 text-forest"><Icon name="clock" size={14} className="mt-px shrink-0" /><span className="min-w-0 flex-1">Far pharmacy, {Math.max(...plan.stops.map((x) => x.km))} km away. Slower delivery, Express not available.</span></span>}
      </>}
    </button>
  );
}
