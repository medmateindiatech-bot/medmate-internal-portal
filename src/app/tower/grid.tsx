"use client";

import { useMemo, useState } from "react";
import { field } from "./kit";

/**
 * The tower's shared table and filter kit, so every screen sorts, searches, filters and downloads the same way:
 * - DataTable: click a column heading to sort (again to reverse), "Show more" past 100 rows, Download CSV of what is shown.
 * - Pills: one choice from a few, each with its count. Sel: a dropdown filter. Search: a text box.
 * - textMatch: does a row match a search (every word must appear somewhere).
 */
export type Col<T> = {
  key: string;
  label: string;
  /** Value to sort by; leave out for a column that can't be sorted. null sorts last either way. */
  sort?: (r: T) => string | number | null | undefined;
  render: (r: T) => React.ReactNode;
  /** Value in the CSV; defaults to the sort value. Leave both out to keep the column out of the CSV. */
  csv?: (r: T) => string | number | null | undefined;
  className?: string;
};

export function DataTable<T>({ rows, cols, rowKey, initialSort, empty = "Nothing here.", csvName, rowClass, pageSize = 100, footer, noCsv }: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; initialSort?: [string, "asc" | "desc"]; empty?: string; csvName?: string;
  rowClass?: (r: T) => string; pageSize?: number; footer?: React.ReactNode;
  /** Hide "Download CSV" (for registers whose download must go through the server and be logged). */
  noCsv?: boolean;
}) {
  const [sort, setSort] = useState<[string, "asc" | "desc"] | null>(initialSort ?? null);
  const [limit, setLimit] = useState(pageSize);
  const sorted = useMemo(() => {
    const c = sort && cols.find((x) => x.key === sort[0]);
    if (!c?.sort) return rows;
    const dir = sort![1] === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = c.sort!(a), y = c.sort!(b);
      if (x === y) return 0;
      if (x === null || x === undefined || x === "") return 1;
      if (y === null || y === undefined || y === "") return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-IN", { numeric: true })) * dir;
    });
  }, [rows, cols, sort]);
  const click = (c: Col<T>) => {
    if (!c.sort) return;
    setSort(sort?.[0] === c.key ? [c.key, sort[1] === "asc" ? "desc" : "asc"] : [c.key, "asc"]);
  };
  const download = () => {
    const use = cols.filter((c) => c.csv || c.sort);
    const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const text = [use.map((c) => cell(c.label)).join(","), ...sorted.map((r) => use.map((c) => cell((c.csv ?? c.sort)!(r))).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
    a.download = `${csvName ?? "tower"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-left text-ink-2">
            <tr>{cols.map((c) => {
              const on = sort?.[0] === c.key;
              return (
                <th key={c.key} className={`t-caption whitespace-nowrap px-3 py-2 font-bold ${c.className ?? ""}`} aria-sort={on ? (sort![1] === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sort ? <button type="button" onClick={() => click(c)} className={`inline-flex items-center gap-1 hover:text-ink ${on ? "text-ink" : ""}`} title="Sort by this column">{c.label}<span aria-hidden className="text-[10px]">{on ? (sort![1] === "asc" ? "▲" : "▼") : "↕"}</span></button> : c.label}
                </th>
              );
            })}</tr>
          </thead>
          <tbody>
            {sorted.slice(0, limit).map((r) => (
              <tr key={rowKey(r)} className={`border-t border-line align-top ${rowClass?.(r) ?? ""}`}>
                {cols.map((c) => <td key={c.key} className={`px-3 py-2 ${c.className ?? ""}`}>{c.render(r)}</td>)}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={cols.length} className="t-caption px-3 py-8 text-center text-muted">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="t-caption flex flex-wrap items-center gap-3 border-t border-line px-3 py-2 text-muted">
        <span>{rows.length === 0 ? "0 rows" : `Showing ${Math.min(limit, rows.length)} of ${rows.length}`}</span>
        {rows.length > limit && <button type="button" className="font-semibold text-green-700 underline" onClick={() => setLimit(limit + pageSize)}>Show more</button>}
        {rows.length > 0 && !noCsv && <button type="button" className="font-semibold text-green-700 underline" onClick={download}>Download CSV</button>}
        {footer && <span className="basis-full">{footer}</span>}
      </div>
    </div>
  );
}

export function Pills<K extends string>({ value, set, options, label }: { value: K; set: (k: K) => void; options: [K, string, number?][]; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {options.map(([k, t, n]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => set(k)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${value === k ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2 hover:border-green"}`}>
          {t}{n !== undefined && <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${value === k ? "bg-white/20" : "bg-surface-2"}`}>{n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Sel({ value, set, options, label, all }: { value: string; set: (v: string) => void; options: [string, string, number?][]; label: string; all: string }) {
  return (
    <select className={`${field} h-8 max-w-[14rem]`} value={value} onChange={(e) => set(e.target.value)} aria-label={label}>
      <option value="">{all}</option>
      {options.map(([k, t, n]) => <option key={k} value={k}>{t}{n !== undefined ? ` (${n})` : ""}</option>)}
    </select>
  );
}

export function Search({ value, set, placeholder, width = "w-56" }: { value: string; set: (v: string) => void; placeholder: string; width?: string }) {
  return <input type="search" className={`${field} h-8 ${width}`} placeholder={placeholder} value={value} onChange={(e) => set(e.target.value)} aria-label={placeholder} />;
}

export function Toggle({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => set(!on)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${on ? "bg-gold-100 text-gold-ink ring-1 ring-gold" : "border border-line-2 bg-surface text-ink-2 hover:border-green"}`}>{children}</button>
  );
}

/** Every word of the search must appear in one of the row's texts. */
export function textMatch(q: string, ...texts: (string | number | null | undefined)[]) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = texts.filter((t) => t !== null && t !== undefined).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Counts of each value, for filter options: [[value, label, count], ...] sorted by label. */
export function countBy<T>(rows: T[], key: (r: T) => string | null | undefined, label: (k: string) => string = (k) => k): [string, string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].map(([k, n]) => [k, label(k), n] as [string, string, number]).sort((a, b) => a[1].localeCompare(b[1]));
}

/** A row of filters with a "Clear filters" link when any is set. */
export function FilterBar({ children, active, clear }: { children: React.ReactNode; active: boolean; clear: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {active && <button type="button" className="t-caption font-semibold text-green-700 underline" onClick={clear}>Clear filters</button>}
    </div>
  );
}

/** A row of summary tiles; a tile with warn set is gold. */
export function Tiles({ items, cols = "lg:grid-cols-6" }: { items: [string, React.ReactNode, boolean?][]; cols?: string }) {
  return (
    <dl className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${cols}`}>
      {items.map(([k, v, warn]) => <div key={k} className={`rounded-xl px-3 py-2 ${warn ? "bg-gold-100 ring-1 ring-gold" : "bg-surface ring-1 ring-line"}`}><dt className="t-caption text-muted">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}
    </dl>
  );
}
