"use client";

import { Children, Fragment, isValidElement, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { field } from "./kit";

/**
 * The tower's shared table and filter kit, so every screen sorts, searches, filters and downloads the same way:
 * - DataTable: click a column heading to sort (again to reverse), "Show more" past 100 rows, Download CSV of what is shown.
 * - Pills: one choice from a few, each with its count. Sel: a dropdown filter. Search: a text box.
 * - textMatch: does a row match a search (every word must appear somewhere).
 */
/** Address parameters the shell owns; a screen's filters never use these names. */
const RESERVED = new Set(["tab", "order"]);
/** Fired whenever a screen's filters change the address, so the saved-views bar can tell what is on screen. */
export const URL_EVENT = "tower-url";
const enc = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
function readParam<T>(name: string, init: T): T {
  if (!name || typeof window === "undefined") return init;
  const raw = new URLSearchParams(window.location.search).get(name);
  if (raw === null) return init;
  if (typeof init === "string") return raw as T;
  try {
    const v = JSON.parse(raw);
    // An object filter keeps every key it starts with, so an old link with fewer keys still works.
    if (init && typeof init === "object" && !Array.isArray(init) && v && typeof v === "object") return { ...init, ...v };
    return typeof v === typeof init ? v : init;
  } catch { return init; }
}
function writeParam(name: string, v: unknown, init: unknown, remove = false) {
  const u = new URL(window.location.href);
  if (remove || enc(v) === enc(init)) u.searchParams.delete(name); else u.searchParams.set(name, enc(v));
  if (u.href === window.location.href) return;
  window.history.replaceState(window.history.state, "", u);
  window.dispatchEvent(new Event(URL_EVENT));
}

/**
 * useState that also lives in the address bar (?zone=z1&late=true), so a filtered screen can be shared as a link,
 * saved as a view and restored with Back. Only values that differ from the starting value are written. Pass "" as
 * the name to keep a value out of the address.
 */
export function useUrlState<T>(name: string, init: T): [T, Dispatch<SetStateAction<T>>] {
  if (RESERVED.has(name)) throw new Error(`"${name}" is reserved`);
  const [v, setV] = useState<T>(() => readParam(name, init));
  const start = useRef(init);
  useEffect(() => { if (name) writeParam(name, v, start.current); }, [name, v]);
  useEffect(() => () => { if (name) writeParam(name, null, start.current, true); }, [name]);
  return [v, setV];
}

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
              <tr key={rowKey(r)} className={`border-t border-line align-top transition-colors hover:bg-surface-2/60 ${rowClass?.(r) ?? ""}`}>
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

/** A segmented switch for how to look at the same thing (cards, table, history): smaller and quieter than filter pills. */
export function Seg<K extends string>({ value, set, options, label }: { value: K; set: (k: K) => void; options: [K, string, number?][]; label: string }) {
  return (
    <div className="inline-flex rounded-lg bg-surface-2 p-0.5 ring-1 ring-line" role="group" aria-label={label}>
      {options.map(([k, t, n]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => set(k)} className={`h-7 rounded-md px-3 text-[13px] font-semibold ${value === k ? "bg-surface text-ink shadow-sh1" : "text-ink-2 hover:text-ink"}`}>
          {t}{n !== undefined && <span className="ml-1 text-[11px] text-muted">{n}</span>}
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

type El = React.ReactElement<{ on?: boolean; children?: React.ReactNode }>;
const flat = (n: React.ReactNode): React.ReactNode[] => Children.toArray(n).flatMap((c) => (isValidElement(c) && c.type === Fragment ? flat((c as El).props.children) : [c]));
const isToggle = (c: React.ReactNode): c is El => isValidElement(c) && c.type === Toggle;

/**
 * A row of filters with "Clear filters" when any is set. Where a screen has many quick on/off filters, those that are
 * off fold behind "More filters" (the ones that are on always show), so one row of filters leads straight to the
 * list. On a phone every filter folds behind one "Filters" button (showing whether any is on).
 */
export function FilterBar({ children, active, clear }: { children: React.ReactNode; active: boolean; clear: () => void }) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const items = flat(children);
  const toggles = items.filter(isToggle);
  const fold = toggles.length > 3;
  const extra = fold ? toggles.filter((c) => !c.props.on) : [];
  const inline = fold ? items.filter((c) => !(isToggle(c) && !c.props.on)) : items;
  const onCount = toggles.length - extra.length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`h-8 rounded-full px-3 text-[13px] font-semibold sm:hidden ${active ? "bg-gold-100 text-gold-ink ring-1 ring-gold" : "border border-line-2 bg-surface text-ink-2"}`}>
        {open ? "Hide filters" : active ? "Filters · on" : "Filters"}
      </button>
      <div className={`${open ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 sm:contents`}>
        {inline}
        {fold && <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="hidden h-8 items-center gap-1 rounded-full border border-dashed border-line-2 px-3 text-[13px] font-semibold text-ink-2 hover:border-green hover:text-ink sm:inline-flex">
          {more ? "Fewer filters" : `More filters${onCount ? "" : ` (${extra.length})`}`}<span aria-hidden className="text-[10px]">{more ? "▴" : "▾"}</span>
        </button>}
        {fold && <div className={`${more ? "sm:flex" : "sm:hidden"} flex w-full flex-wrap items-center gap-2 sm:rounded-xl sm:bg-surface-2 sm:p-2`}>{extra}</div>}
      </div>
      {active && <button type="button" className="t-caption font-semibold text-green-700 underline" onClick={clear}>Clear filters</button>}
    </div>
  );
}

/**
 * One summary tile: [label, value, warn?] or, for more, an object. A tile with onClick is a filter: clicking it shows
 * only those rows, and it stays outlined while that filter is on (click again to clear).
 */
export type Tile = [string, React.ReactNode, boolean?] | {
  label: string; value: React.ReactNode; warn?: boolean; bad?: boolean; hint?: string; sub?: React.ReactNode;
  onClick?: () => void; active?: boolean;
};

const isZero = (v: React.ReactNode) => v === 0 || (typeof v === "string" && /^(₹\s?)?0(\.0+)?%?$|^–$|^-$/.test(v.trim()));
const TILES_KEY = "tower-tiles-all";

/**
 * A row of summary tiles; a warn tile is gold, a bad tile red. One row shows by default, with "More numbers" for the
 * rest (remembered on this browser); a gold or red tile that needs attention always shows, and a plain tile at zero is
 * dimmed so the numbers that matter stand out. On a phone they become one row to swipe, so the list stays near the top.
 */
export function Tiles({ items, cols = "lg:grid-cols-6" }: { items: Tile[]; cols?: string }) {
  const [all, setAllState] = useState(false);
  // On a phone the tiles are one row to swipe, so all of them show and there is nothing to fold.
  const [wide, setWide] = useState(true);
  useEffect(() => {
    try { setAllState(localStorage.getItem(TILES_KEY) === "1"); } catch { /* private mode */ }
    const m = window.matchMedia("(min-width: 640px)");
    const on = () => setWide(m.matches);
    on(); m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const setAll = (v: boolean) => { setAllState(v); try { localStorage.setItem(TILES_KEY, v ? "1" : "0"); } catch { /* private mode */ } };
  const list = items.map((it) => (Array.isArray(it) ? { label: it[0], value: it[1], warn: it[2] } as Exclude<Tile, unknown[]> : it));
  const perRow = Number(cols.match(/grid-cols-(\d+)/)?.[1] ?? 6);
  const fold = wide && list.length > perRow;
  // One row: tiles that need attention (gold or red, not zero, or the filter that is on) first, then the earliest of
  // the rest; the chosen ones keep their usual order.
  const urgent = (t: (typeof list)[number]) => !!t.active || ((!!t.bad || !!t.warn) && !isZero(t.value));
  const pick = new Set(list.filter(urgent).slice(0, perRow));
  for (const t of list) { if (pick.size >= perRow) break; pick.add(t); }
  const shown = !fold || all ? list : list.filter((t) => pick.has(t));
  const hidden = list.length - shown.length;
  return (
    <div className="sm:flex sm:items-stretch sm:gap-2">
    <dl className={`-mx-3 flex snap-x sm:flex-1 scroll-px-3 gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0 ${cols}`}>
      {shown.map((t) => {
        const zero = !t.bad && !t.warn && isZero(t.value);
        const tone = t.bad ? "bg-red-bg ring-1 ring-red/40" : t.warn ? "bg-gold-100 ring-1 ring-gold" : "bg-surface ring-1 ring-line";
        const body = <><dt className="t-caption truncate text-muted">{t.label}</dt><dd className={`text-lg font-bold leading-snug tabular-nums ${t.bad ? "text-red" : zero ? "text-muted" : ""}`}>{t.value}</dd>{t.sub && <dd className="t-caption text-muted">{t.sub}</dd>}</>;
        return t.onClick
          ? <div key={t.label} title={t.hint ?? t.label} className="min-w-[9.5rem] shrink-0 snap-start sm:min-w-0"><button type="button" onClick={t.onClick} aria-pressed={!!t.active} className={`h-full w-full rounded-xl px-3 py-1.5 text-left transition hover:ring-2 hover:ring-green ${tone} ${t.active ? "ring-2 !ring-forest" : ""}`}>{body}</button></div>
          : <div key={t.label} title={t.hint ?? t.label} className={`min-w-[9.5rem] shrink-0 snap-start rounded-xl px-3 py-1.5 sm:min-w-0 ${tone}`}>{body}</div>;
      })}
    </dl>
      {fold && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} title={all ? "Show one row of numbers" : "Show every number"} className="mt-2 flex h-9 w-full shrink-0 items-center justify-center gap-1 rounded-xl border border-dashed border-line-2 px-2 text-[13px] font-semibold text-ink-2 hover:border-green hover:text-ink sm:mt-0 sm:h-auto sm:w-24 sm:flex-col sm:gap-0">
          {all ? "Fewer" : `+${hidden} more`}<span aria-hidden className="text-[10px]">{all ? "▴" : "▾"}</span>
        </button>
      )}
    </div>
  );
}
