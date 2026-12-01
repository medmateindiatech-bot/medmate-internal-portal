"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui";

type Mode = "system" | "light" | "dark";
const KEY = "medmate-theme";
const OPTS: [Mode, string, string][] = [["system", "Phone", "phone2"], ["light", "Light", "sun"], ["dark", "Dark", "moon"]];

/** Appearance picker (Account → Settings). "Phone" follows the phone's light or dark setting. */
export function AppearanceRow() {
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    try { const v = localStorage.getItem(KEY); if (v === "light" || v === "dark") setMode(v); } catch { /* storage blocked */ }
  }, []);
  const pick = (m: Mode) => {
    setMode(m);
    try { localStorage.setItem(KEY, m); } catch { /* storage blocked: applies for this visit only */ }
    const w = window as unknown as { __mmTheme?: () => void };
    if (w.__mmTheme) w.__mmTheme();
    else document.documentElement.dataset.theme = m === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : m;
  };
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="moon" /></span>
        <span className="min-w-0 flex-1"><span className="t-title block">Appearance</span><span className="t-caption block text-muted">{mode === "system" ? "Follows your phone’s light or dark setting" : mode === "dark" ? "Dark, easier on the eyes at night" : "Light"}</span></span>
      </div>
      <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-3 p-1">
        {OPTS.map(([m, label, ic]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => pick(m)} className={`press t-btn-s flex h-10 items-center justify-center gap-1.5 rounded-lg ${mode === m ? "bg-surface text-ink shadow-sh1" : "text-muted"}`}>
            <Icon name={ic} size={16} />{label}
          </button>
        ))}
      </div>
    </div>
  );
}
