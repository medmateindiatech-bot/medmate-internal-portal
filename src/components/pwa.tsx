"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const DISMISS_KEY = "medmate-install-dismissed";
let deferred: BIP | null = null;
const listeners = new Set<() => void>();

/** Registers the service worker once, and keeps the browser's install offer for when we show our own card. */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onBip = (e: Event) => { e.preventDefault(); deferred = e as BIP; listeners.forEach((f) => f()); };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);
  return null;
}

const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** "Add MedMate to your home screen", offered after an order is placed (never on first visit).
 *  Android/Chrome: one tap opens the browser's install dialog. iPhone: shows the Share → Add to Home Screen steps. */
export function InstallCard() {
  const [mode, setMode] = useState<"none" | "prompt" | "ios">("none");
  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(DISMISS_KEY) === "1"; } catch { /* storage blocked */ }
    if (dismissed || standalone()) return;
    const pick = () => setMode(deferred ? "prompt" : isIOS() ? "ios" : "none");
    pick();
    listeners.add(pick);
    return () => { listeners.delete(pick); };
  }, []);
  if (mode === "none") return null;
  const close = () => { setMode("none"); try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* storage blocked */ } };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    if (outcome === "accepted") close(); else setMode("none");
  };
  return (
    <section className="anim-rise mx-4 flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5" aria-label="Add MedMate to your home screen">
      <img src="/icons/any-192.png" alt="" width={44} height={44} className="size-11 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="t-title">Add MedMate to your home screen</p>
        {mode === "prompt" ? (
          <p className="t-caption text-muted">Opens like an app, one tap from your home screen. No app store needed.</p>
        ) : (
          <p className="t-caption text-muted">Tap <Icon name="share" size={14} className="inline-block align-[-2px] text-green-700" /> Share in Safari, then <b className="text-ink">Add to Home Screen</b>.</p>
        )}
        {mode === "prompt" && <button type="button" onClick={install} className="press t-btn-s mt-2 h-9 rounded-lg bg-green px-3.5 text-white">Add to home screen</button>}
      </div>
      <button type="button" onClick={close} aria-label="Not now" className="-mr-1.5 -mt-1.5 flex size-11 shrink-0 items-center justify-center text-muted"><Icon name="x" size={18} /></button>
    </section>
  );
}
