"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui";
import { useApp, type Perm } from "@/lib/store";

/** Device permissions plus the consents that get their own pop-up. */
export type AskKey = Perm | "health" | "analytics" | "marketing" | "payment";
type ConsentKey = "health" | "analytics" | "marketing" | "payment";
const isConsent = (k: AskKey): k is ConsentKey => k === "health" || k === "analytics" || k === "marketing" || k === "payment";

type Copy = { icon: string; title: string; text: string; where: string; allow?: string; deny?: string };

/** Short on purpose: one question, one line of why. The full detail lives in the Privacy Policy. */
const COPY: Record<AskKey, Copy> = {
  location: { icon: "pin", where: "Location", title: "Allow MedMate to use your location?", text: "To find pharmacies near you and fill in your address. Only while you use the app.", allow: "Allow while using" },
  notifications: { icon: "bell", where: "Notifications", title: "Allow notifications?", text: "Alerts for the medicine reminders you set and your order updates, while MedMate is open on this phone." },
  camera: { icon: "camera", where: "Camera", title: "Allow camera access?", text: "To photograph a prescription or video call a doctor. Nothing is recorded." },
  microphone: { icon: "phone", where: "Microphone", title: "Allow microphone access?", text: "So the doctor can hear you during a consult. Calls are not recorded." },
  contacts: { icon: "user", where: "Contacts", title: "Allow access to contacts?", text: "You pick who to invite. Your address book is never uploaded." },
  health: { icon: "rx-doc", where: "Health information", title: "Allow MedMate to use your health information?", text: "Prescriptions and medicine names, used only to fill your orders. Never for ads." },
  analytics: { icon: "star", where: "Usage and activity", title: "Help us improve MedMate?", text: "Share which screens you open and what you search. Never used for ads or sold." },
  marketing: { icon: "gift", where: "Offers and reminders", title: "Allow offers and reminders?", text: "Deals and refill nudges by notification or SMS. Order updates come either way." },
  payment: { icon: "card", where: "Secure payments", title: "Pay securely", text: "An RBI-authorised partner handles your payment. MedMate never sees your card number, CVV or UPI PIN.", allow: "Continue", deny: "Cancel" },
};

/** Last position the device gave us. Kept in memory only, never saved or sent. */
export let lastFix: { lat: number; lng: number } | null = null;

type Outcome = "granted" | "denied" | "dismissed";

/** Triggers the device's own prompt where the browser has one. Where it has none, the customer's yes in our pop-up stands. */
async function requestDevice(key: AskKey): Promise<Outcome> {
  try {
    if (key === "location") {
      if (!navigator.geolocation) return "granted";
      return await new Promise<Outcome>((res) =>
        navigator.geolocation.getCurrentPosition(
          (p) => { lastFix = { lat: p.coords.latitude, lng: p.coords.longitude }; res("granted"); },
          (e) => res(e.code === 1 ? "denied" : "granted"),
          { timeout: 8000, maximumAge: 60000 },
        ),
      );
    }
    if (key === "notifications") {
      if (typeof Notification === "undefined") return "granted";
      const r = await Notification.requestPermission();
      return r === "denied" ? "denied" : r === "default" ? "dismissed" : "granted";
    }
    if (key === "camera" || key === "microphone") {
      if (!navigator.mediaDevices?.getUserMedia) return "granted";
      try {
        const st = await navigator.mediaDevices.getUserMedia(key === "camera" ? { video: true } : { audio: true });
        st.getTracks().forEach((t) => t.stop());
      } catch (e) {
        const n = (e as DOMException).name;
        if (n === "NotAllowedError" || n === "SecurityError") return "denied";
      }
      return "granted";
    }
  } catch {}
  return "granted";
}

/** True where the browser can open the address book (Android Chrome). Elsewhere the contacts option is hidden. */
export const contactsSupported = () => typeof navigator !== "undefined" && typeof (navigator as unknown as { contacts?: { select?: unknown } }).contacts?.select === "function";

/** `why` replaces the pop-up's line of explanation when a screen has a more specific reason. */
type Ask = (key: AskKey, why?: string) => Promise<boolean>;
const AskCtx = createContext<{ ask: Ask; manage: Ask }>({ ask: async () => false, manage: async () => false });
/** `const ask = useAsk(); if (await ask("camera")) openCamera();` Shows the pop-up only when the answer is not already yes. */
export const useAsk = () => useContext(AskCtx).ask;
/** Same pop-up, but always shown, so a setting can be changed either way. */
export const useManage = () => useContext(AskCtx).manage;

export function PermissionHost({ children }: { children: React.ReactNode }) {
  const app = useApp();
  const ref = useRef(app);
  useEffect(() => { ref.current = app; });
  const [open, setOpen] = useState<{ key: AskKey; why?: string; resolve: (ok: boolean) => void } | null>(null);
  const [busy, setBusy] = useState(false);
  /** The phone or browser itself refused, so only its own settings can turn this on. */
  const [hard, setHard] = useState(false);

  const status = (k: AskKey) => {
    const a = ref.current;
    return isConsent(k) ? (a.consent[k] ? "granted" : undefined) : a.perms[k];
  };
  const show = (key: AskKey, why?: string) => new Promise<boolean>((resolve) => { setHard(false); setOpen({ key, why, resolve }); });
  const ask = useCallback<Ask>((key, why) => (status(key) === "granted" ? Promise.resolve(true) : show(key, why)), []);
  const manage = useCallback<Ask>((key, why) => show(key, why), []);
  const value = useMemo(() => ({ ask, manage }), [ask, manage]);

  const close = (ok: boolean) => { open?.resolve(ok); setOpen(null); setHard(false); };
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; };
  }, [open]);

  const allow = async () => {
    if (!open) return;
    const { key } = open;
    setBusy(true);
    const r = await requestDevice(key);
    setBusy(false);
    if (r === "dismissed") return close(false);
    if (r === "denied") {
      if (!isConsent(key)) app.setPerm(key, "denied");
      return setHard(true);
    }
    if (isConsent(key)) app.setConsent({ [key]: true });
    else app.setPerm(key, "granted");
    close(true);
  };
  const deny = () => {
    if (!open) return;
    const { key } = open;
    if (key === "payment") return close(false);
    if (isConsent(key)) app.setConsent({ [key]: false });
    else app.setPerm(key, "denied");
    close(false);
  };

  const key = open?.key;
  const c = key ? COPY[key] : null;
  return (
    <AskCtx.Provider value={value}>
      {children}
      {open && c && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center px-10" role="alertdialog" aria-modal="true" aria-labelledby="perm-title">
          <button type="button" aria-label="Close" className="anim-fade absolute inset-0 bg-ink/55" onClick={() => close(false)} />
          <div className="anim-rise relative flex w-full max-w-[300px] flex-col items-center overflow-hidden rounded-3xl bg-surface text-center shadow-sh3">
            <div className="flex flex-col items-center gap-2 px-5 pb-4 pt-5">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-forest text-gold"><Icon name={c.icon} size={24} /></span>
              <h2 id="perm-title" className="t-h3">{hard ? `${c.where} is turned off for MedMate` : c.title}</h2>
              {hard ? (
                <ol className="t-body-s flex list-decimal flex-col gap-1 pl-5 text-left text-muted">
                  <li>Tap the lock or <b className="text-ink">aA</b> icon next to the web address.</li>
                  <li>Open <b className="text-ink">Site settings</b> (or Website settings).</li>
                  <li>Set <b className="text-ink">{c.where}</b> to Allow, then try again.</li>
                  <li className="list-none -ml-5 pt-1">Using MedMate from your home screen? Open your phone’s <b className="text-ink">Settings</b>, find the browser you installed it from, and allow {c.where.toLowerCase()} there.</li>
                </ol>
              ) : <p className="t-body-s text-muted">{open.why ?? c.text}</p>}
            </div>
            {hard ? (
              <div className="flex w-full border-t border-line">
                <button type="button" onClick={() => close(false)} className="t-btn h-12 flex-1 text-green active:bg-mint-50">OK</button>
              </div>
            ) : (
              <div className="flex w-full border-t border-line">
                <button type="button" disabled={busy} onClick={deny} className="t-btn h-12 flex-1 border-r border-line text-ink-2 active:bg-surface-2">{c.deny ?? "Don’t allow"}</button>
                <button type="button" disabled={busy} onClick={allow} className="t-btn h-12 flex-1 text-green active:bg-mint-50">{busy ? "Waiting…" : (c.allow ?? "Allow")}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </AskCtx.Provider>
  );
}
