"use client";

import { Icon } from "@/components/ui";

export const inputCls = "t-body h-12 w-full rounded-xl border border-line-2 bg-surface px-3.5 outline-none placeholder:text-muted focus:border-green focus:ring-[3px] focus:ring-mint-200";

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="t-caption text-ink-2">{label}</span>
      {children}
      {(error || hint) && <span className={`t-caption ${error ? "text-red" : "text-muted"}`}>{error || hint}</span>}
    </label>
  );
}

/** One-of-many (or many-of-many) pill choices. */
export function Chips({ options, value, onChange, multi = false, small = false }: { options: [string, string][]; value: string | string[]; onChange: (v: string) => void; multi?: boolean; small?: boolean }) {
  const on = (k: string) => (Array.isArray(value) ? value.includes(k) : value === k);
  return (
    <div className="flex flex-wrap gap-2" role={multi ? "group" : "radiogroup"}>
      {options.map(([k, l]) => (
        <button key={k} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on(k)} onClick={() => onChange(k)} className={`press t-btn-s flex items-center gap-1 rounded-full border-[1.5px] ${small ? "h-9 px-3" : "h-10 px-3.5"} ${on(k) ? "border-green bg-forest text-white" : "border-line-2 bg-surface text-ink-2"}`}>
          {on(k) && <Icon name="check" size={12} className="text-gold" />}{l}
        </button>
      ))}
    </div>
  );
}

export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mx-4 flex flex-col gap-3.5 rounded-2xl border border-mint-200 bg-surface p-4">
      {title && <h2 className="t-h3">{title}</h2>}
      {children}
    </section>
  );
}
