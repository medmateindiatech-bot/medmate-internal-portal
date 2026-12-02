"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "./api";
import { LIMITS, PHARMACIES, bill, pharmacy, product, viaList, type Pharmacy, type Speed } from "./data";
import { EMPTY_ASSISTANT, type Assistant } from "./assistant";
import type { RxLine } from "./rx";
import type { MedRequest } from "./requests";
import { EMPTY_PROFILE, FALLBACK_ADDRESS, dateKey, type Address, type DoseStatus, type Med, type Member, type Profile } from "./family";

export type RxStatus = "pending" | "verified" | "rejected";
/**
 * The customer's current prescription. "upload" is a photo or PDF they sent (fileId points at it); "e" is a doctor-call
 * request. Either starts "pending" and only a reviewer (pharmacist or doctor) can mark it verified or rejected.
 */
export type Rx = {
  id: string; kind: "e" | "upload"; by: string; meds: string[]; at: number; lines?: RxLine[];
  status: RxStatus; fileId?: string; consult?: { mode: "video" | "audio" };
  /** Set by the reviewer: who checked it, when, and why it was not accepted. */
  doctor?: { name: string; reg: string }; verifiedAt?: number; note?: string;
};
/** How each prescription state is shown. */
export const RX_STATUS: Record<RxStatus, { label: string; icon: string; cls: string }> = {
  pending: { label: "Under review", icon: "clock", cls: "bg-gold-50 text-gold-ink" },
  verified: { label: "Verified", icon: "check", cls: "bg-mint-100 text-green-700" },
  rejected: { label: "Not accepted", icon: "alert", cls: "bg-red-bg text-red" },
};
export const rxVerified = (rx: Rx | null | undefined): rx is Rx => !!rx && rx.status === "verified";
/** What the customer can do about each prescription state, in a sentence. Used wherever a rejected prescription is shown. */
export const rxNextStep = (rx: Rx) =>
  rx.status === "rejected"
    ? rx.kind === "e"
      ? "The doctor did not issue a prescription. You can upload one you already have, or cancel the order before packing at no charge."
      : "Upload a clearer copy that shows the doctor’s name, registration number, date and signature, or ask for a doctor call."
    : rx.status === "pending"
      ? rx.kind === "e" ? "A registered doctor will call you, usually within 15 minutes, 8 AM to 11 PM." : "A registered pharmacist is checking it, usually within 30 minutes, 8 AM to 11 PM."
      : "The pharmacy can dispense the medicines it covers.";

/** Prescription state of one order, from the order and its own prescription. */
export type OrderRx = "none" | "needed" | "pending" | "rejected" | "verified";
export function orderRx(o: Order, rx: Rx | null | undefined): OrderRx {
  if (!o.lines.some((l) => product(l.id)?.rx)) return "none";
  const r = rx && o.rxId && rx.id === o.rxId ? rx : null;
  if (r?.status === "rejected" && o.rxPending) return "rejected";
  if (o.rxPending) return r?.status === "pending" ? "pending" : "needed";
  return "verified";
}
/** How an order's prescription state is shown: one map for orders, tracking and the order-placed screen. */
export const ORDER_RX: Record<Exclude<OrderRx, "none">, { label: string; icon: string; cls: string }> = {
  needed: { label: "Rx needed", icon: "rx-doc", cls: "bg-red-bg text-red" },
  pending: { label: "Rx under review", icon: "clock", cls: "bg-gold-50 text-gold-ink" },
  rejected: { label: "Rx not accepted", icon: "alert", cls: "bg-red-bg text-red" },
  verified: { label: "Rx verified", icon: "check", cls: "bg-mint-100 text-green-700" },
};

/** Order stages as shown everywhere: full title, short label (steppers, chips) and what is happening. */
export const STAGES: { title: string; short: string; sub: string; icon: string }[] = [
  { title: "Order placed", short: "Placed", sub: "Waiting for the pharmacy to confirm", icon: "check" },
  { title: "Packing your order", short: "Packing", sub: "Medicines are being checked and packed", icon: "box" },
  { title: "Out for delivery", short: "On the way", sub: "Your rider is on the way", icon: "scooter" },
  { title: "Delivered", short: "Delivered", sub: "Order delivered. Get well soon!", icon: "home" },
];
/** A prescription only covers an order when every prescription-only item in it is on the prescription. */
export const rxCovers = (rx: Rx | null | undefined, productIds: string[]) => rxVerified(rx) && productIds.every((id) => rx.meds.includes(id));
export type OrderParcel = { n: number; stops: string[]; ids: string[]; eta: number; amount: number; wallet: number; rx: boolean; stage: 0 | 1 | 2 | 3; stageAt: number[]; rider?: { name: string; phone: string }; delayed?: boolean; cancelled?: boolean };
export type OrderReturn = {
  id: string; at: number; items: { id: string; qty: number }[]; reason: "wrong" | "damaged" | "missing" | "expired"; note?: string; want: "refund" | "replace";
  status: "reported" | "refunded" | "replacing" | "replaced" | "declined";
  amount?: number; refundTo?: "wallet" | "original"; pickup?: boolean; pickedAt?: number; decidedAt?: number; decision?: string;
};
export type Order = {
  id: string;
  at: number;
  phId: string;
  /** price and ph (the store each line came from) are recorded from task 27 on; older orders lack them */
  lines: { id: string; qty: number; price?: number; ph?: string }[];
  total: number;
  /** Two delivery partners: each parcel moves through the stages by itself, and `stage` follows the one furthest behind. */
  parcels?: OrderParcel[];
  /** A problem the customer has to answer, raised from the review desk until pharmacies have their own app. */
  issue?: { kind: "item" | "pharmacy"; id?: string; ph: string; at: number; /** Same medicine, another brand, offered by the pharmacist. */ sub?: { id: string; price: number; by: string } };
  /** The rider can't complete a single-parcel trip; another is being assigned. */
  delayed?: boolean;
  /** Offers taken off this order, by who gave them */
  shopOffers?: number;
  medmateOffers?: number;
  pay: string;
  speed: Speed;
  rxId?: string;
  /** Placed without a prescription: the pharmacy holds the Rx items until a doctor verifies by call or the customer uploads one */
  rxPending?: boolean;
  /** Instruction for the rider, such as "Leave at the door". */
  note?: string;
  /** MedMate Money spent on this order; refunded if it is cancelled. */
  walletUsed?: number;
  /** Set by the pharmacy or MedMate ops from the review queue: 0 confirmed, 1 packing, 2 out for delivery, 3 delivered. */
  stage?: 0 | 1 | 2 | 3;
  /** When each stage was reached (ms), by stage index. */
  stageAt?: number[];
  rider?: { name: string; phone: string };
  /** Prepaid by UPI or card. `sample` marks the demo flow: no payment partner is connected and no money moved. */
  paid?: { ref: string; at: number; sample: true };
  /** The customer's own rating after delivery: kept for MedMate and the pharmacy, never shown as a public score. */
  rating?: { stars: 1 | 2 | 3 | 4 | 5; tags: string[]; at: number };
  /** 4-digit code the customer reads to the rider; the rider app needs it to mark the order delivered. */
  code?: string;
  /** Cash the rider collected on delivery (cash orders). */
  cash?: { amount: number; at: number; by: { name: string; phone: string } };
  /** Why the rider could not complete the delivery. */
  failNote?: string;
  /** A problem reported after delivery, and what MedMate decided. */
  ret?: OrderReturn;
  /** Set when the customer cancels before packing started. */
  status?: "cancelled";
  cancelledAt?: number;
  /** Extra pickups (comma-separated pharmacy ids) when the order is split across pharmacies */
  via?: string;
  /** Delivery address id and the store's estimate in minutes */
  dest?: string;
  eta?: number;
  /** Bill parts recorded when the order was placed (orders from before this lack them). */
  coupon?: string;
  discount?: number;
  delivery?: number;
  handling?: number;
  /** Optional reason the customer gave when cancelling (or, with cancelledBy "medmate", the reason MedMate staff chose). */
  cancelReason?: string;
  /** Set when MedMate operations cancelled the order from the control tower. */
  cancelledBy?: "medmate";
  /** The latest message from MedMate about this order (a cancellation, a delay reason, a credit), written by the control tower. */
  mmMsg?: { at: number; kind: "cancel" | "parcel" | "credit" | "delay" | "return"; text: string };
};

/** Device permissions the app may ask for. Each is requested only when a feature needs it. */
export type Perm = "location" | "notifications" | "camera" | "microphone" | "contacts";
/** What the customer agreed to and when. Nothing is pre-ticked; optional items default to off. */
export type Consent = {
  at: number | null;
  version: string;
  age: boolean;
  health: boolean;
  analytics: boolean;
  marketing: boolean;
  payment: boolean;
};
export const CONSENT_VERSION = "2026-10";
const NO_CONSENT: Consent = { at: null, version: CONSENT_VERSION, age: false, health: false, analytics: false, marketing: false, payment: false };

type State = {
  authed: boolean;
  phone: string;
  addressId: string | null;
  cart: Record<string, number>;
  /** Pharmacy chosen to fulfil the basket; null while the customer is still shopping product-first */
  cartPh: string | null;
  /** Second pharmacy for items the first one lacks */
  cartVia: string | null;
  /** Delivery partners chosen for a multi-pharmacy order: 1, or 2 for two parcels */
  cartRiders: number;
  /** The prescription in use: the latest one sent, unless the customer took it off the basket. */
  rx: Rx | null;
  /** Every prescription on the account, newest first (includes `rx`). Orders find theirs by `rxId`. */
  rxs: Rx[];
  coupon: string | null;
  speed: Speed;
  pay: "upi" | "card" | "cod";
  orders: Order[];
  /** "Request a medicine": asks for medicines no partner pharmacy nearby has, newest first. Answered by the MedMate team. */
  requests: MedRequest[];
  wallet: number;
  abha: boolean;
  /** Saved on the server for the signed-in account */
  profile: Profile;
  family: Member[];
  meds: Med[];
  /** "medId|YYYY-MM-DD|HH:MM" → taken or skipped */
  medLog: Record<string, DoseStatus>;
  addresses: Address[];
  /** MedMate Assistant: paired devices, per-person reminder settings, emergency contacts */
  assistant: Assistant;
  /** This device only: whose schedule is open, and the demo sign-in code from the server */
  activeMember: string;
  otpDemo: string;
  /** Basket has a prescription item and the customer chose a doctor call after ordering instead of uploading (this device only) */
  rxLater: boolean;
  /** Spend MedMate Money on the next order. */
  useWallet: boolean;
  /** Products and pharmacies the customer saved with the heart. */
  favs: string[];
  perms: Partial<Record<Perm, "granted" | "denied">>;
  consent: Consent;
};

const INITIAL: State = {
  authed: false,
  phone: "",
  addressId: null,
  cart: {},
  cartPh: null,
  cartVia: null,
  cartRiders: 1,
  rx: null,
  rxs: [],
  coupon: null,
  speed: "standard",
  pay: "cod",
  orders: [],
  requests: [],
  wallet: 0,
  abha: false,
  profile: EMPTY_PROFILE,
  family: [],
  meds: [],
  medLog: {},
  addresses: [],
  assistant: EMPTY_ASSISTANT,
  activeMember: "self",
  otpDemo: "",
  rxLater: false,
  useWallet: false,
  favs: [],
  perms: {},
  consent: NO_CONSENT,
};

export type ToastTone = "ok" | "warn";
type Toast = { msg: string; action?: { label: string; run: () => void }; tone?: ToastTone } | null;
/** Most units of one item per order. Prescription medicines are capped lower. */
export const MAX_QTY = 10;
export const MAX_QTY_RX = 5;
/** Most packs of one item per order: Schedule H1 and other prescription caps come from compliance.json ("limits"). */
export const maxQty = (id: string) => { const p = product(id); return p?.sched === "H1" ? LIMITS.h1PerItem : p?.rx ? Math.min(MAX_QTY_RX, LIMITS.rxPerItem) : MAX_QTY; };

/** The parts of the state the server keeps for the account. Everything else stays on this device. */
const SYNC = ["profile", "family", "meds", "medLog", "addresses", "orders", "requests", "rx", "consent", "wallet", "abha", "addressId", "assistant", "favs"] as const;
const RX_KEEP = 30;
/** The server keeps at most this many requests per account (schema.ts). */
const REQUEST_KEEP = 50;
const byNewest = (a: Rx, b: Rx) => (b.at ?? 0) - (a.at ?? 0);
/** Adds or replaces a prescription in the list, newest first. */
const upsertRx = (list: Rx[], rx: Rx) => [rx, ...list.filter((r) => r.id !== rx.id)].sort(byNewest).slice(0, RX_KEEP);
/**
 * The server stores one `rx` object per account (its review queue reads that one). The whole list rides inside it:
 * the top level is the oldest prescription still waiting for review (so reviewers take them in turn), or else the one
 * in use; `history` holds the others and `current` says which one is in use. Older accounts have a bare `rx`.
 */
function encodeRx(cur: Rx | null, list: Rx[]): Record<string, unknown> | null {
  const all = cur && !list.some((r) => r.id === cur.id) ? upsertRx(list, cur) : list;
  if (!all.length) return null;
  const waiting = all.filter((r) => r.status === "pending").sort((a, b) => a.at - b.at)[0];
  const top = waiting ?? (cur && all.find((r) => r.id === cur.id)) ?? all[0];
  return { ...top, history: all.filter((r) => r.id !== top.id), current: cur?.id ?? null };
}
const isRx = (x: unknown): x is Partial<Rx> & { id: string } => !!x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" && !!(x as { id: string }).id;
// Prescriptions saved before review existed were never checked, so they wait for one.
const asRx = (x: Partial<Rx> & { id: string }): Rx => {
  const { history: _h, current: _c, ...r } = x as Partial<Rx> & { id: string; history?: unknown; current?: unknown };
  void _h; void _c;
  return { status: "pending", kind: "upload", by: "You", meds: [], at: 0, ...r } as Rx;
};
function decodeRx(raw: unknown): { rx: Rx | null; rxs: Rx[] } {
  if (!isRx(raw)) return { rx: null, rxs: [] };
  const top = asRx(raw);
  const h = (raw as { history?: unknown }).history;
  const hist = Array.isArray(h) ? h.filter(isRx).map(asRx) : [];
  const rxs = hist.reduce(upsertRx, [top]);
  const cur = (raw as { current?: unknown }).current;
  const rx = "current" in raw ? (typeof cur === "string" ? rxs.find((r) => r.id === cur) ?? null : null) : top;
  return { rx, rxs };
}
const pickSync = (x: State) => Object.fromEntries(SYNC.map((k) => [k, k === "rx" ? encodeRx(x.rx, x.rxs) : x[k]]));
type Authed = { ok: true } | { ok: false; error: string };

type Ctx = State & {
  ready: boolean;
  set: (patch: Partial<State>) => void;
  /** phId is passed when adding from a storefront. Returns "conflict" when the basket is already with a different pharmacy. */
  add: (id: string, phId?: string) => "ok" | "conflict" | "limit";
  dec: (id: string) => void;
  remove: (id: string) => void;
  /** Move the basket to another pharmacy (items are kept) and add this item. */
  switchTo: (id: string, phId: string) => void;
  choose: (phId: string | null, via?: string | string[] | null, riders?: number) => void;
  /** Pharmacy action: move an order to its next stage now (accept, packed, handed to rider). */
  placeOrder: (note?: string, paidRef?: string) => Order;
  /** Free until the pharmacy starts packing. Refunds any MedMate Money used and takes back the order reward. */
  cancelOrder: (orderId: string, reason?: string) => boolean;
  /** Applies a change the customer approved on a placed order; MedMate Money follows any change in what it paid for. */
  patchOrder: (orderId: string, patch: Partial<Order>) => void;
  toggleFav: (id: string) => void;
  /** Sends a "Request a medicine" ask to the MedMate team. Returns the saved request (status "submitted"). */
  addRequest: (r: Omit<MedRequest, "id" | "at" | "status" | "times">) => MedRequest;
  /** Customer side of a request: "confirmed" only from "available"; "cancelled" any time before it is answered "unavailable" or delivered. Returns whether it changed. */
  setRequestStatus: (id: string, status: "confirmed" | "cancelled") => boolean;
  /** Attach a prescription (from rxs) to an open medicine request. */
  attachRequestRx: (id: string, rxId: string) => void;
  /** `all` also signs out every other phone or browser using this account. */
  logout: (all?: boolean) => Promise<void>;
  /** Sends a sign-in code to the number. In demo mode the server returns the code so it can be shown. */
  requestCode: (phone: string) => Promise<Authed>;
  /** Checks the code, signs in and loads the account's saved data. */
  verify: (code: string) => Promise<(Authed & { isNew?: boolean }) | { ok: false; error: string }>;
  saveProfile: (p: Profile) => void;
  upsertMember: (m: Member) => void;
  removeMember: (id: string) => void;
  upsertMed: (m: Med) => void;
  removeMed: (id: string) => void;
  /** status null clears the mark. Marking a dose taken uses up stock; clearing it puts the stock back. */
  logDose: (medId: string, date: string, time: string, status: DoseStatus | null) => void;
  upsertAddress: (a: Address) => void;
  removeAddress: (id: string) => void;
  /** Send anything waiting, then fetch the account again. Used after the server changed it (pairing a device, a dose taken at home). */
  reload: () => Promise<void>;
  setPerm: (k: Perm, v: "granted" | "denied") => void;
  setConsent: (patch: Partial<Consent>) => void;
  /** A prescription arrived for an order that was waiting for one: attach it and let the order move on. Orders not on hold are left alone; the prescription is still saved. */
  attachRx: (orderId: string, rx: Rx) => void;
  /** Saves a prescription to the account and makes it the one in use. */
  saveRx: (rx: Rx) => void;
  /** Removes one prescription from the account. */
  removeRx: (id: string) => void;
  /** The prescription with this id, if the account has it. */
  rxOf: (id?: string | null) => Rx | null;
  /** Erases everything held for this customer on this device and signs out. */
  deleteAccount: () => Promise<boolean>;
  toast: Toast;
  notify: (msg: string, action?: { label: string; run: () => void }, tone?: ToastTone) => void;
};

const AppCtx = createContext<Ctx | null>(null);
const KEY = "medmate-v1";
/** Which server revision this device last matched, and what it looked like, so unsent edits survive a reload. */
const META = "medmate-sync";
const saveMeta = (rev: number, last: string) => { try { localStorage.setItem(META, JSON.stringify({ rev, last })); } catch {} };
const loadMeta = (): { rev: number; last: string } | null => { try { return JSON.parse(localStorage.getItem(META) ?? "null"); } catch { return null; } };
const clearMeta = () => { try { localStorage.removeItem(META); } catch {} };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>(INITIAL);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sRef = useRef(s);
  sRef.current = s;
  /** Sync bookkeeping: the server revision we last saw, what we last sent, and whether a save is under way */
  const sync = useRef({ rev: 0, last: "", on: false, busy: false, timer: null as ReturnType<typeof setTimeout> | null });

  const notify = useCallback<Ctx["notify"]>((msg, action, tone = "ok") => {
    setToast({ msg, action, tone });
    if (timer.current) clearTimeout(timer.current);
    // Long enough to read, and longer still when there is an Undo to reach.
    timer.current = setTimeout(() => setToast(null), action ? 6000 : 4000);
  }, []);

  /** Replace this device's copy of the account with what the server holds. */
  const applyServer = useCallback((data: Record<string, unknown>, rev: number, base: State) => {
    const d = data as Partial<State>;
    const next: State = {
      ...base,
      profile: { ...EMPTY_PROFILE, ...(d.profile ?? {}) },
      family: Array.isArray(d.family) ? d.family : [],
      meds: Array.isArray(d.meds) ? d.meds : [],
      medLog: d.medLog && typeof d.medLog === "object" ? d.medLog : {},
      addresses: Array.isArray(d.addresses) ? d.addresses : [],
      assistant: { ...EMPTY_ASSISTANT, ...(d.assistant ?? {}) },
      orders: Array.isArray(d.orders) ? d.orders : [],
      requests: Array.isArray(d.requests) ? d.requests : [],
      ...decodeRx(d.rx),
      consent: { ...NO_CONSENT, ...(d.consent ?? {}) },
      wallet: typeof d.wallet === "number" ? d.wallet : INITIAL.wallet,
      abha: !!d.abha,
      favs: Array.isArray(d.favs) ? d.favs.filter((x): x is string => typeof x === "string") : [],
      addressId: typeof d.addressId === "string" ? d.addressId : null,
      authed: true,
    };
    sync.current.rev = rev;
    sync.current.last = JSON.stringify(pickSync(next));
    // A reviewer decided the prescription at the top; lift the next one waiting so it reaches the review queue too.
    const raw = (data as { rx?: { id?: unknown } | null }).rx;
    const top = encodeRx(next.rx, next.rxs);
    if ((raw?.id ?? null) !== (top?.id ?? null)) sync.current.last = JSON.stringify({ ...pickSync(next), rx: raw ?? null });
    sync.current.on = true;
    saveMeta(rev, sync.current.last);
    setS(next);
  }, []);

  useEffect(() => {
    let local = INITIAL;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        delete saved.doses;
        // Left over from the parked pharmacy dashboard demo.
        delete saved.storeId; delete saved.storeEdits; delete saved.stock;
        local = { ...INITIAL, ...saved };
        // Saved before the list existed: the one prescription becomes the list.
        if (!Array.isArray(saved.rxs)) local.rxs = isRx(saved.rx) ? [asRx(saved.rx)] : [];
        setS(local);
      }
    } catch {}
    // Read once, before any request: a second run of this effect must not see what the first run saves.
    const meta = loadMeta();
    (async () => {
      if (local.authed) {
        const r = await api<{ phone?: string; rev: number; data: Record<string, unknown> }>("/api/me");
        // The signed-in number always comes from the server, never from an older copy saved on this device.
        if (r.ok && typeof r.data.phone === "string") local = { ...local, phone: r.data.phone };
        if (r.ok && meta && meta.rev === r.data.rev && JSON.stringify(pickSync(local)) !== meta.last) {
          // Nobody else has saved since this device last did, and it has edits that never got sent. Keep them and send them now.
          const base = { ...local };
          applyServer(r.data.data, r.data.rev, base);
          setS(local);
          sync.current.last = meta.last;
          scheduleRef.current();
        } else if (r.ok) applyServer(r.data.data, r.data.rev, local);
        else if (r.status === 401) { clearMeta(); setS(signedOut(local)); notify("You were signed out. Log in again to continue.", undefined, "warn"); }
      } else {
        // No local copy (new browser, cleared storage) but maybe a valid session cookie: pick the account up again.
        const r = await api<{ phone: string; rev: number; data: Record<string, unknown> }>("/api/me");
        if (r.ok) { clearMeta(); applyServer(r.data.data, r.data.rev, { ...local, phone: r.data.phone }); }
      }
      setReady(true);
    })();
  }, [applyServer, notify]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {}
  }, [s, ready]);

  const scheduleRef = useRef<() => void>(() => {});
  const push = useCallback(async (hidden = false) => {
    const y = sync.current;
    if (!y.on || y.busy) return;
    const snap = pickSync(sRef.current);
    const str = JSON.stringify(snap);
    if (str === y.last) return;
    y.busy = true;
    const r = await api<{ rev: number; data?: Record<string, unknown> }>("/api/me", { method: "PUT", body: { baseRev: y.rev, data: snap }, keepalive: hidden && str.length < 60_000 });
    y.busy = false;
    if (r.ok) {
      y.rev = r.data.rev;
      y.last = str;
      saveMeta(y.rev, y.last);
      if (JSON.stringify(pickSync(sRef.current)) !== y.last) scheduleRef.current();
    } else if (r.status === 409 && r.data?.data) {
      applyServer(r.data.data, r.data.rev, sRef.current);
      notify("Updated with changes made on another device");
    } else if (r.status === 401) {
      y.on = false;
      clearMeta();
      setS(signedOut);
      notify("You were signed out. Log in again to continue.", undefined, "warn");
    }
  }, [applyServer, notify]);
  const schedule = useCallback(() => {
    const y = sync.current;
    if (y.timer) clearTimeout(y.timer);
    y.timer = setTimeout(() => void push(), 500);
  }, [push]);
  scheduleRef.current = schedule;

  // Save to the server a moment after anything account-related changes, and again when the app is hidden.
  useEffect(() => {
    if (ready && s.authed && sync.current.on && JSON.stringify(pickSync(s)) !== sync.current.last) schedule();
  }, [s, ready, schedule]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void push(true); };
    const gone = () => void push(true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", gone);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", gone); };
  }, [push]);

  // The home device and other phones change the account too (a dose marked taken, a device paired). Look for that every so often,
  // but only when this phone has nothing waiting to be sent, so nobody’s edit is overwritten.
  useEffect(() => {
    if (!ready || !s.authed) return;
    const t = setInterval(async () => {
      const y = sync.current;
      if (document.visibilityState !== "visible" || !y.on || y.busy || JSON.stringify(pickSync(sRef.current)) !== y.last) return;
      const r = await api<{ rev: number; data: Record<string, unknown> }>("/api/me");
      if (r.ok && r.data.rev !== y.rev && !y.busy && JSON.stringify(pickSync(sRef.current)) === y.last) applyServer(r.data.data, r.data.rev, sRef.current);
    }, 15000);
    return () => clearInterval(t);
  }, [ready, s.authed, applyServer]);

  // A prescription set directly (older screens do `set({ rx })`) also joins the list; `rx: null` only stops using it.
  const set = useCallback((patch: Partial<State>) => setS((x) => ({ ...x, ...patch, ...(patch.rx && !patch.rxs ? { rxs: upsertRx(x.rxs, patch.rx) } : {}) })), []);

  const value = useMemo<Ctx>(() => {
    const add: Ctx["add"] = (id, phId) => {
      const hasItems = Object.keys(s.cart).length > 0;
      if (phId && hasItems && s.cartPh && phId !== s.cartPh) return "conflict";
      if ((s.cart[id] ?? 0) >= maxQty(id)) {
        notify(`You can order up to ${maxQty(id)} of this item at a time`, undefined, "warn");
        return "limit";
      }
      setS((x) => {
        const empty = Object.keys(x.cart).length === 0;
        return {
          ...x,
          cartPh: phId ?? (empty ? null : x.cartPh),
          cartVia: empty ? null : x.cartVia,
          cart: { ...x.cart, [id]: (x.cart[id] ?? 0) + 1 },
        };
      });
      return "ok";
    };
    const cleared = (x: State, cart: Record<string, number>): State =>
      Object.keys(cart).length ? { ...x, cart } : { ...x, cart, cartPh: null, cartVia: null, cartRiders: 1, coupon: null };
    /** Taking a line out of the basket can be undone: the quantity, pharmacy and coupon come back. */
    const offerUndo = (id: string) => {
      const before = { cart: s.cart, cartPh: s.cartPh, cartVia: s.cartVia, coupon: s.coupon };
      const name = product(id)?.name ?? "Item";
      notify(`${name} removed`, { label: "Undo", run: () => { setS((x) => ({ ...x, ...before, cart: { ...x.cart, [id]: before.cart[id] } })); setToast(null); } });
    };
    const dec: Ctx["dec"] = (id) => {
      if ((s.cart[id] ?? 0) <= 1 && s.cart[id]) offerUndo(id);
      setS((x) => {
        const cart = { ...x.cart };
        if ((cart[id] ?? 0) <= 1) delete cart[id];
        else cart[id] -= 1;
        return cleared(x, cart);
      });
    };
    const remove: Ctx["remove"] = (id) => {
      if (s.cart[id]) offerUndo(id);
      setS((x) => {
        const cart = { ...x.cart };
        delete cart[id];
        return cleared(x, cart);
      });
    };
    const switchTo: Ctx["switchTo"] = (id, phId) =>
      setS((x) => ({ ...x, cart: { ...x.cart, [id]: (x.cart[id] ?? 0) + 1 }, cartPh: phId, cartVia: null, cartRiders: 1 }));
    const choose: Ctx["choose"] = (phId, via = null, riders = 1) => setS((x) => ({ ...x, cartPh: phId, cartRiders: phId && via ? riders : 1, cartVia: phId && via ? ([] as string[]).concat(via).join(",") || null : null }));
    const placeOrder: Ctx["placeOrder"] = (note, paidRef) => {
      const ph = s.cartPh ? pharmacy(s.cartPh) : PHARMACIES[0];
      const b = bill(s.cart, s.coupon, s.speed, ph, viaList(s.cartVia), { firstOrder: s.orders.length === 0, walletAvail: s.wallet, useWallet: s.useWallet, riders: s.cartRiders });
      const order: Order = {
        // Time-based so two phones on one account cannot mint the same number.
        id: "NM-" + Date.now().toString(36).toUpperCase().slice(-6),
        note: note || undefined,
        stage: 0,
        stageAt: [Date.now()],
        walletUsed: b.walletUsed || undefined,
        at: Date.now(),
        phId: ph.id,
        via: b.plan && b.plan.stops.length > 1 ? b.plan.stops.slice(1).map((x) => x.id).join(",") : undefined,
        lines: b.lines.map((l) => ({ id: l.product.id, qty: l.qty, price: l.price, ph: l.ph?.id })),
        total: b.toPay,
        // UPI and card are a sample flow (no payment partner yet): they count only with a sample payment reference.
        pay: paidRef && (s.pay === "upi" || s.pay === "card") ? s.pay : "cod",
        paid: paidRef && (s.pay === "upi" || s.pay === "card") ? { ref: paidRef, at: Date.now(), sample: true } : undefined,
        code: String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000)),
        speed: s.speed,
        rxId: b.needsRx && s.rx && b.lines.filter((l) => l.product.rx).every((l) => s.rx!.meds.includes(l.product.id)) ? s.rx.id : undefined,
        rxPending: b.needsRx && !rxCovers(s.rx, b.lines.filter((l) => l.product.rx).map((l) => l.product.id)) ? true : undefined,
        dest: s.addressId ?? "home",
        eta: b.eta,
        coupon: b.discount && s.coupon ? s.coupon : undefined,
        discount: b.discount || undefined,
        parcels: b.parcels ? b.parcels.map((x) => ({ ...x, stage: 0 as const, stageAt: [Date.now()] })) : undefined,
        shopOffers: b.offers.shopTotal || undefined,
        medmateOffers: b.offers.medmateTotal || undefined,
        delivery: b.delivery,
        handling: b.handling,
      };
      // Items the chosen pharmacy could not supply stay in the basket for a follow-up order.
      const left: Record<string, number> = {};
      b.missing.forEach((l) => (left[l.product.id] = l.qty));
      setS((x) => ({ ...x, orders: [order, ...x.orders], cart: left, cartPh: null, cartVia: null, cartRiders: 1, coupon: null, rxLater: false, useWallet: false, wallet: Math.max(0, x.wallet - b.walletUsed) + ORDER_REWARD }));
      return order;
    };
    const patchOrder: Ctx["patchOrder"] = (orderId, patch) => setS((x) => {
      const o = x.orders.find((y) => y.id === orderId);
      if (!o) return x;
      const back = "walletUsed" in patch ? (o.walletUsed ?? 0) - (patch.walletUsed ?? 0) : 0;
      return { ...x, wallet: Math.max(0, x.wallet + back), orders: x.orders.map((y) => (y.id === orderId ? { ...y, ...patch } : y)) };
    });
    const cancelOrder: Ctx["cancelOrder"] = (orderId, reason) => {
      const o = s.orders.find((x) => x.id === orderId);
      // With two parcels, one already moving means the whole order can no longer be cancelled; a delayed parcel has its own cancel.
      if (!o || o.status === "cancelled" || orderStage(o, Date.now()) >= 1 || o.parcels?.some((x) => !x.cancelled && x.stage >= 1)) return false;
      setS((x) => ({
        ...x,
        wallet: Math.max(0, x.wallet + (o.walletUsed ?? 0) - ORDER_REWARD),
        orders: x.orders.map((y) => (y.id === orderId ? { ...y, status: "cancelled", cancelledAt: Date.now(), rxPending: undefined, cancelReason: reason?.slice(0, 200) || undefined } : y)),
      }));
      return true;
    };
    const addRequest: Ctx["addRequest"] = (r) => {
      const A = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
      const rnd = new Uint32Array(6);
      crypto.getRandomValues(rnd);
      const now = Date.now();
      const req: MedRequest = { ...r, id: "RQ-" + Array.from(rnd, (n) => A[n % A.length]).join(""), at: now, status: "submitted", times: { submitted: now } };
      setS((x) => ({ ...x, requests: [req, ...x.requests].slice(0, REQUEST_KEEP) }));
      return req;
    };
    const setRequestStatus: Ctx["setRequestStatus"] = (id, status) => {
      const from = status === "confirmed" ? ["available"] : ["submitted", "checking", "available", "confirmed"];
      const r = s.requests.find((x) => x.id === id);
      if (!r || !from.includes(r.status)) return false;
      const now = Date.now();
      setS((x) => ({ ...x, requests: x.requests.map((y) => (y.id === id && from.includes(y.status) ? { ...y, status, times: { ...y.times, [status]: now } } : y)) }));
      return true;
    };
    const attachRequestRx: Ctx["attachRequestRx"] = (id, rxId) =>
      setS((x) => ({ ...x, requests: x.requests.map((y) => (y.id === id && !["unavailable", "delivered", "cancelled"].includes(y.status) ? { ...y, rxId } : y)) }));
    const toggleFav: Ctx["toggleFav"] = (id) => setS((x) => ({ ...x, favs: x.favs.includes(id) ? x.favs.filter((f) => f !== id) : [...x.favs, id] }));
    const reset = (x: State): State => ({ ...INITIAL, perms: x.perms });
    const logout: Ctx["logout"] = async (all = false) => {
      await push();
      await api("/api/auth/logout", { method: "POST", body: { all } });
      sync.current.on = false;
      clearMeta();
      setS(reset);
    };
    const requestCode: Ctx["requestCode"] = async (phone) => {
      const r = await api<{ demoCode?: string }>("/api/auth/otp", { body: { phone } });
      if (!r.ok) return { ok: false, error: r.error };
      setS((x) => ({ ...x, phone, otpDemo: r.data.demoCode ?? "" }));
      return { ok: true };
    };
    const verify: Ctx["verify"] = async (code) => {
      const r = await api<{ isNew: boolean; rev: number; data: Record<string, unknown> }>("/api/auth/verify", { body: { phone: sRef.current.phone, code } });
      if (!r.ok) return { ok: false, error: r.error };
      applyServer(r.data.data, r.data.rev, { ...sRef.current, otpDemo: "" });
      return { ok: true, isNew: r.data.isNew };
    };
    const saveProfile: Ctx["saveProfile"] = (profile) => setS((x) => ({ ...x, profile }));
    const upsert = <T extends { id: string }>(list: T[], item: T) => (list.some((i) => i.id === item.id) ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item]);
    const upsertMember: Ctx["upsertMember"] = (m) => setS((x) => ({ ...x, family: upsert(x.family, m) }));
    const removeMember: Ctx["removeMember"] = (id) =>
      setS((x) => {
        const gone = new Set(x.meds.filter((m) => m.memberId === id).map((m) => m.id));
        return {
          ...x,
          family: x.family.filter((m) => m.id !== id),
          meds: x.meds.filter((m) => m.memberId !== id),
          medLog: Object.fromEntries(Object.entries(x.medLog).filter(([k]) => !gone.has(k.split("|")[0]))),
          activeMember: x.activeMember === id ? "self" : x.activeMember,
        };
      });
    const upsertMed: Ctx["upsertMed"] = (m) => setS((x) => ({ ...x, meds: upsert(x.meds, m) }));
    const removeMed: Ctx["removeMed"] = (id) =>
      setS((x) => ({ ...x, meds: x.meds.filter((m) => m.id !== id), medLog: Object.fromEntries(Object.entries(x.medLog).filter(([k]) => k.split("|")[0] !== id)) }));
    const logDose: Ctx["logDose"] = (medId, date, time, status) =>
      setS((x) => {
        const key = `${medId}|${date}|${time}`;
        const before = x.medLog[key];
        if (before === status || (before === undefined && status === null)) return x;
        const medLog = { ...x.medLog };
        if (status) medLog[key] = status;
        else delete medLog[key];
        const used = (status === "taken" ? 1 : 0) - (before === "taken" ? 1 : 0);
        const meds = used ? x.meds.map((m) => (m.id === medId ? { ...m, left: Math.max(0, m.left - used * m.perDose) } : m)) : x.meds;
        return { ...x, medLog, meds };
      });
    const upsertAddress: Ctx["upsertAddress"] = (a) => setS((x) => ({ ...x, addresses: upsert(x.addresses, a), addressId: x.addressId ?? a.id }));
    const removeAddress: Ctx["removeAddress"] = (id) =>
      setS((x) => {
        const addresses = x.addresses.filter((a) => a.id !== id);
        return { ...x, addresses, addressId: x.addressId === id ? (addresses[0]?.id ?? null) : x.addressId };
      });
    const setPerm: Ctx["setPerm"] = (k, v) => setS((x) => ({ ...x, perms: { ...x.perms, [k]: v } }));
    const attachRx: Ctx["attachRx"] = (orderId, rx) =>
      setS((x) => ({
        ...x,
        rx,
        rxs: upsertRx(x.rxs, rx),
        // Only an order on hold takes the prescription. It waits until a reviewer verifies it; the server clears rxPending and restarts the clock then.
        orders: x.orders.map((o) => (o.id === orderId && o.rxPending && o.status !== "cancelled" ? { ...o, rxId: rx.id, rxPending: rx.status !== "verified", at: rx.status === "verified" ? Date.now() : o.at } : o)),
      }));
    const saveRx: Ctx["saveRx"] = (rx) => setS((x) => ({ ...x, rx, rxs: upsertRx(x.rxs, rx) }));
    const removeRx: Ctx["removeRx"] = (id) => setS((x) => ({ ...x, rx: x.rx?.id === id ? null : x.rx, rxs: x.rxs.filter((r) => r.id !== id) }));
    const rxOf: Ctx["rxOf"] = (id) => (id ? s.rxs.find((r) => r.id === id) ?? (s.rx?.id === id ? s.rx : null) : null);
    const reload = async () => {
      await push();
      const r = await api<{ rev: number; data: Record<string, unknown> }>("/api/me");
      if (r.ok) applyServer(r.data.data, r.data.rev, sRef.current);
    };
    const setConsent: Ctx["setConsent"] = (patch) => setS((x) => ({ ...x, consent: { ...x.consent, ...patch } }));
    const deleteAccount = async () => {
      const r = await api("/api/me", { method: "DELETE", body: {} });
      if (!r.ok && r.status !== 401) { notify(r.error); return false; }
      sync.current.on = false;
      clearMeta();
      try { localStorage.removeItem(KEY); } catch {}
      setS(INITIAL);
      return true;
    };
    return { ...s, ready, set, add, dec, remove, switchTo, choose, placeOrder, cancelOrder, patchOrder, addRequest, setRequestStatus, attachRequestRx, toggleFav, logout, requestCode, verify, saveProfile, upsertMember, removeMember, upsertMed, removeMed, logDose, upsertAddress, removeAddress, reload, setPerm, setConsent, attachRx, saveRx, removeRx, rxOf, deleteAccount, toast, notify };
  }, [s, ready, set, toast, notify, push, applyServer]);

  return <AppCtx.Provider value={value}><NavDepth />{children}</AppCtx.Provider>;
}

/** Screens opened inside the app this session, so Back can go back only when there is somewhere in the app to go. */
let navDepth = 0;
let navLast = "";
function NavDepth() {
  const path = usePathname();
  useEffect(() => { if (path !== navLast) { navLast = path; navDepth += 1; } }, [path]);
  return null;
}
/** Back button behaviour: the previous in-app screen when there is one, otherwise `fallback`. */
export function useBack(fallback = "/home") {
  const router = useRouter();
  return () => {
    if (navDepth > 1) { navDepth -= 2; router.back(); } else router.push(fallback);
  };
}

/** Signed out by the server (session ended elsewhere): keep the basket so nothing is lost after signing in again. */
const signedOut = (x: State): State => ({ ...INITIAL, perms: x.perms, cart: x.cart, cartPh: x.cartPh, cartVia: x.cartVia, coupon: x.coupon });

/** The delivery address in use, or a placeholder if none is saved yet. */
export function useAddress(id?: string | null) {
  const { addresses, addressId } = useApp();
  const want = id ?? addressId;
  return addresses.find((a) => a.id === want) ?? addresses[0] ?? FALLBACK_ADDRESS;
}

export const today = () => dateKey();

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be inside AppProvider");
  return c;
}

/** Basket with its bill. `chosen` is false while no pharmacy is picked; `ph` then falls back to the nearest open store for display. */
export function useCart() {
  const app = useApp();
  const chosenPh: Pharmacy | null = app.cartPh ? pharmacy(app.cartPh) : null;
  const b = bill(app.cart, app.coupon, app.speed, chosenPh, chosenPh ? viaList(app.cartVia) : null, { firstOrder: app.orders.length === 0, walletAvail: app.wallet, useWallet: app.useWallet, riders: app.cartRiders });
  return { ...b, chosen: !!chosenPh, ph: chosenPh ?? PHARMACIES[0], via: b.plan?.via ?? null, stops: b.plan?.stops ?? [], far: !!b.plan?.far, rxOk: true };
}

/** MedMate Money earned on every order; taken back if the order is cancelled. */
export const ORDER_REWARD = 15;

/**
 * Order progress: 0 confirmed, 1 packing, 2 out for delivery, 3 delivered. Set by the pharmacy or ops, never by a timer.
 * Orders from before status existed have no `stage`; those older than a day are treated as delivered.
 */
export function orderStage(o: Order, now: number): 0 | 1 | 2 | 3 {
  if (o.stage !== undefined) return o.rxPending && o.stage === 0 ? 0 : o.stage;
  // Older orders held for a prescription were never dispensed, so time alone must not mark them delivered.
  if (o.rxPending) return 0;
  return now - o.at > 864e5 ? 3 : 0;
}
/** The latest time the quoted window allows, in ms, or null for scheduled slots. */
export function etaDeadline(o: Order): number | null {
  if (o.speed === "scheduled") return null;
  const eta = o.eta ?? pharmacy(o.phId).eta;
  return o.at + (o.speed === "express" ? eta : eta + 35) * 60000;
}
/** Waiting to confirm for over 10 minutes, or past the end of the quoted delivery window. Never while held for a prescription. */
export function orderLate(o: Order, now: number) {
  if (o.status === "cancelled" || o.rxPending) return false;
  const st = orderStage(o, now);
  if (st >= 3) return false;
  if (st === 0 && o.speed !== "scheduled" && now - (stageTime(o, 0) ?? o.at) > 10 * 60000) return true;
  const end = etaDeadline(o);
  return end !== null && now > end;
}
/** When a stage was reached, or null if it has not been. */
export const stageTime = (o: Order, i: number): number | null => (i === 0 ? (o.stageAt?.[0] ?? o.at) : (o.stageAt?.[i] ?? null));
/** How far along the ride the rider is, 0 to 1, from the time since pickup against the quoted ETA. */
export function rideProgress(o: Order, now: number) {
  const st = orderStage(o, now);
  if (st < 2) return 0;
  if (st === 3) return 1;
  const since = (now - (o.stageAt?.[2] ?? now)) / 60000;
  return Math.min(0.95, Math.max(0, since / Math.max(5, o.eta ?? 20)));
}

export const orderItems = (o: Order) => o.lines.reduce((a, l) => a + l.qty, 0);
export const orderNames = (o: Order) => o.lines.map((l) => product(l.id)?.name).filter(Boolean).join(" · ");
