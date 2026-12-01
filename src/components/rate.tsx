"use client";

import { useState } from "react";
import { Icon } from "@/components/ui";
import { useApp, type Order } from "@/lib/store";

const GOOD = ["On time", "Well packed", "Polite rider", "Right items"];
const BAD = ["Late", "Item missing", "Damaged pack", "Rude rider"];
const WORDS = ["", "Very poor", "Poor", "Okay", "Good", "Great"];

/** One-tap rating after delivery. Real ratings only: kept on the order for MedMate and the pharmacy to improve,
 *  never shown to other customers as a store score. */
export function RateOrder({ o }: { o: Order }) {
  const app = useApp();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (o.rating) {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="check" /></span>
        <p className="t-body-s min-w-0 flex-1 text-ink-2">Thanks for rating this order <b className="text-ink">{o.rating.stars}/5</b>. It goes to MedMate and the pharmacy, not to a public score.</p>
      </div>
    );
  }
  const opts = stars >= 4 ? GOOD : stars > 0 ? BAD : [];
  const toggle = (t: string) => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  // Saved on the server (so MedMate and the pharmacy see it), then shown here straight away.
  const send = async () => {
    const rating = { stars: stars as 1 | 2 | 3 | 4 | 5, tags: tags.filter((t) => opts.includes(t)), at: Date.now() };
    setBusy(true);
    const r = await fetch("/api/orders/rate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: o.id, stars: rating.stars, tags: rating.tags }) }).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) { const e = r ? ((await r.json().catch(() => ({}))) as { error?: string }).error : null; return app.notify(e ?? "Could not send your rating. Check your connection and try again.", undefined, "warn"); }
    await app.reload();
    app.notify("Thanks, your rating was sent");
  };
  return (
    <section className="anim-rise flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" aria-label="Rate this order">
      <div>
        <p className="t-title">How was this order?</p>
        <p className="t-caption text-muted">Your rating helps the pharmacy and MedMate get better. It is not shown publicly.</p>
      </div>
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}, ${WORDS[n]}`} onClick={() => { setStars(n); setTags([]); }} className="press flex size-11 items-center justify-center">
            <span key={stars >= n ? `on${stars}` : "off"} className={`flex ${stars >= n ? "anim-pop text-gold" : "text-line-2"}`}><Icon name="star" size={30} fill={stars >= n} /></span>
          </button>
        ))}
        {stars > 0 && <span className="t-btn-s ml-1 text-ink-2">{WORDS[stars]}</span>}
      </div>
      {opts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {opts.map((t) => <button key={t} type="button" aria-pressed={tags.includes(t)} onClick={() => toggle(t)} className={`press t-caption h-9 rounded-full px-3 ${tags.includes(t) ? "bg-forest text-white" : "border border-line-2 text-ink-2"}`}>{t}</button>)}
        </div>
      )}
      {stars > 0 && <button type="button" onClick={send} disabled={busy} className="press t-btn-s h-11 rounded-xl bg-green text-white disabled:opacity-60">{busy ? "Sending…" : "Send rating"}</button>}
    </section>
  );
}
