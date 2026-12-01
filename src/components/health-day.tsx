"use client";

import Link from "next/link";
import { Icon } from "@/components/ui";

/**
 * Health awareness days with fixed dates (month, day). Days whose date moves each year, such as World Kidney Day,
 * are left out so the date shown is always right. `href` only where MedMate has a matching store.
 */
const DAYS: { m: number; d: number; name: string; href?: string }[] = [
  { m: 2, d: 4, name: "World Cancer Day" }, { m: 3, d: 3, name: "World Hearing Day" }, { m: 3, d: 4, name: "World Obesity Day" },
  { m: 3, d: 20, name: "World Oral Health Day", href: "/category/oral" }, { m: 3, d: 24, name: "World TB Day" },
  { m: 4, d: 7, name: "World Health Day" }, { m: 4, d: 25, name: "World Malaria Day" }, { m: 5, d: 5, name: "World Hand Hygiene Day", href: "/category/firstaid" },
  { m: 5, d: 17, name: "World Hypertension Day", href: "/care/heart" }, { m: 5, d: 31, name: "World No Tobacco Day" },
  { m: 6, d: 14, name: "World Blood Donor Day" }, { m: 6, d: 21, name: "International Day of Yoga" }, { m: 7, d: 1, name: "National Doctors’ Day" },
  { m: 7, d: 28, name: "World Hepatitis Day" }, { m: 9, d: 21, name: "World Alzheimer’s Day", href: "/care/elderly" },
  { m: 9, d: 29, name: "World Heart Day", href: "/care/heart" }, { m: 10, d: 10, name: "World Mental Health Day" },
  { m: 10, d: 12, name: "World Arthritis Day", href: "/care/ortho" }, { m: 10, d: 20, name: "World Osteoporosis Day", href: "/care/ortho" },
  { m: 10, d: 24, name: "World Polio Day" }, { m: 10, d: 29, name: "World Stroke Day" }, { m: 11, d: 12, name: "World Pneumonia Day" },
  { m: 11, d: 14, name: "World Diabetes Day", href: "/care/diabetes" }, { m: 12, d: 1, name: "World AIDS Day" },
];

/** The next awareness day within a week, today included. */
export function nextHealthDay(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i <= 7; i++) {
    const t = new Date(start);
    t.setDate(start.getDate() + i);
    const day = DAYS.find((x) => x.m === t.getMonth() + 1 && x.d === t.getDate());
    if (day) return { ...day, inDays: i, date: t };
  }
  return null;
}

/** A small line naming the day, linked to a matching store where there is one. No health claims. */
export function HealthDayChip({ dark = false }: { dark?: boolean }) {
  const day = nextHealthDay();
  if (!day) return null;
  const when = day.inDays === 0 ? "Today" : day.inDays === 1 ? "Tomorrow" : day.date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const body = <><Icon name="heart" size={14} className={`shrink-0 ${dark ? "text-gold" : "text-red"}`} /><span className="truncate"><b className={dark ? "text-white" : "text-ink"}>{when}</b> · {day.name}</span>{day.href && <Icon name="chev-r" size={14} className={`shrink-0 ${dark ? "text-mint-200" : "text-faint"}`} />}</>;
  const cls = `t-caption flex w-fit max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 backdrop-blur-sm ${dark ? "bg-white/10 text-mint-200 ring-1 ring-white/15" : "border border-mint-200 bg-surface/80 text-ink-2"}`;
  return day.href ? <Link href={day.href} className={cls}>{body}</Link> : <p className={cls}>{body}</p>;
}

/** Soft medical icons drifting behind the top of Home. Decorative only; still for anyone who prefers reduced motion. */
const FLOAT: [string, string, string, number, number][] = [
  ["pill", "4%", "10%", 34, 0], ["heart", "80%", "6%", 30, 1.5], ["plus", "66%", "30%", 26, 3], ["steth", "8%", "46%", 40, 2],
  ["shield", "86%", "52%", 32, 4], ["flask", "40%", "3%", 28, 2.5], ["pill", "54%", "66%", 30, 1], ["heart", "22%", "82%", 26, 3.5], ["plus", "90%", "86%", 28, 0.5],
];
export function HealthBackdrop({ brand = false }: { brand?: boolean }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${brand ? "rounded-b-3xl" : ""}`}>
      {brand ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-forest/[0.97] via-forest/[0.93] to-green-700/90" />
          <div className="absolute -right-16 -top-16 size-56 rounded-full bg-gold/10 blur-2xl" />
          <div className="absolute -left-20 bottom-10 size-64 rounded-full bg-mint/10 blur-2xl" />
        </>
      ) : (
        <>
          <div className="absolute -left-16 -top-20 size-64 rounded-full bg-mint-100/70 blur-2xl" />
          <div className="absolute -right-20 top-24 size-56 rounded-full bg-gold-50 blur-2xl" />
        </>
      )}
      {brand && (
        <svg className="absolute right-2 top-[120px] h-9 w-[36%]" viewBox="0 0 400 60" preserveAspectRatio="none" fill="none">
          <path className="hd-ecg" pathLength={1} d="M0 30 H90 L104 30 L114 10 L126 52 L138 4 L150 44 L160 30 H240 L252 30 L260 20 L270 40 L280 30 H400" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {FLOAT.map(([n, x, y, s, d], i) => (
        <span key={i} className={`hd-float absolute ${brand ? (i % 3 === 1 ? "text-gold/35" : "text-white/25") : "text-green-700/25"}`} style={{ left: x, top: y, animationDelay: `-${d}s`, animationDuration: `${5 + (i % 4)}s` }}>
          <Icon name={n} size={s} />
        </span>
      ))}
    </div>
  );
}
