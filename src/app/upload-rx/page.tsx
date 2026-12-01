"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { readNext } from "@/app/location/next";
import { ActionBar, BrandHeader, Btn, Guard, Icon, ProductArt, Steps } from "@/components/ui";
import { useAsk } from "@/components/permission";
import { api } from "@/lib/api";
import { product } from "@/lib/data";
import { RX_STATUS, useApp, useCart } from "@/lib/store";

const VALID: [string, string][] = [
  ["user", "Doctor’s name, qualification and registration number"],
  ["id", "Patient’s name and age"],
  ["clock", "Date the prescription was written"],
  ["pill", "Medicine name, strength, dose and duration"],
  ["edit", "Doctor’s signature or clinic stamp"],
];
const TIPS = ["Lay it flat in good light, without flash glare", "Fit the whole page in, all four corners", "Several pages? Send them as one PDF", "Don’t crop out the doctor’s details or the date"];
/**
 * What we can send: uploads travel as base64 inside a JSON request, and the server function accepts about 6 MB per
 * request, so a file must be 4 MB or less. Photos are shrunk on the phone first (longest side 2000 px, JPEG), which
 * keeps them sharp enough to read and usually well under 1 MB. PDFs are sent as they are.
 */
const MAX_MB = 4;
const MAX_BYTES = MAX_MB * 1048576;
/** A photo larger than this is refused before we even try to shrink it. */
const MAX_PHOTO_MB = 30;
const LONG_SIDE = 2000;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];
const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

const readAsDataUrl = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

/** Loads a photo the browser can decode. HEIC only decodes on Apple browsers; elsewhere this rejects. */
const loadImage = (f: File) => new Promise<HTMLImageElement>((res, rej) => {
  const u = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(u); res(img); };
  img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("decode")); };
  img.src = u;
});

/** Shrinks a photo to at most LONG_SIDE px on its longest side and re-encodes it as JPEG, on the device. Returns null if it cannot be decoded. */
async function shrinkPhoto(f: File): Promise<File | null> {
  let img: HTMLImageElement;
  try { img = await loadImage(f); } catch { return null; }
  const scale = Math.min(1, LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // White under transparent PNGs, so the page does not turn black as a JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  for (const q of [0.8, 0.65, 0.5]) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
    if (blob && blob.size <= MAX_BYTES) return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  }
  return null;
}

function UploadScreen() {
  const router = useRouter();
  const app = useApp();
  const cart = useCart();
  const ask = useAsk();
  const input = useRef<HTMLInputElement>(null);
  // Opened from an order that is waiting for its prescription: /upload-rx?order=NM-...
  const [forOrder, setForOrder] = useState<string | null>(null);
  useEffect(() => { setForOrder(new URLSearchParams(window.location.search).get("order")); }, []);
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  /** Size of the photo as taken, when it was shrunk before sending. */
  const [origSize, setOrigSize] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/") || /heic|heif/i.test(file.type)) { setPreview(null); return; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const order = forOrder ? app.orders.find((x) => x.id === forOrder) ?? null : null;
  const badOrder = !!forOrder && (!order || order.status === "cancelled");
  // The medicines this prescription is for: the waiting order's, or the prescription items in the cart.
  const forMeds = (order ? order.lines.map((l) => product(l.id)) : cart.lines.map((l) => l.product)).filter((p) => p?.rx);

  const choose = async (f: File | undefined) => {
    setErr("");
    if (!f) return;
    const okType = TYPES.includes(f.type) || /\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(f.name);
    if (!okType) return setErr("Please choose a photo (JPG, PNG, WEBP, HEIC) or a PDF.");
    const mb = (f.size / 1048576).toFixed(1);
    if (isPdf(f)) {
      if (f.size > MAX_BYTES) return setErr(`That PDF is ${mb} MB. PDFs can be up to ${MAX_MB} MB. Send fewer pages, compress it, or take a photo of each page instead.`);
      setOrigSize(null);
      return setFile(f);
    }
    if (f.size > MAX_PHOTO_MB * 1048576) return setErr(`That photo is ${mb} MB, too large to prepare on this phone. Please take a new photo.`);
    setPreparing(true);
    const small = await shrinkPhoto(f);
    setPreparing(false);
    if (small) { setOrigSize(small.size < f.size ? f.size : null); return setFile(small.size < f.size ? small : f); }
    // This browser could not open the photo (often HEIC outside Safari). Send it as it is if it is small enough.
    if (f.size <= MAX_BYTES) { setOrigSize(null); return setFile(f); }
    setErr(`We could not prepare that photo (${mb} MB). Please choose a JPG or PNG, or set the camera to “Most Compatible”.`);
  };
  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    setErr("");
    let dataUrl = "";
    try { dataUrl = await readAsDataUrl(file); } catch { setBusy(false); return setErr("We could not read that file. Please choose it again."); }
    const r = await api<{ fileId: string }>("/api/rx/upload", { body: { dataUrl } });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    const live = order && order.status !== "cancelled" ? order : null;
    // Only an order on hold takes the prescription. Any other order keeps going as it is; the prescription is saved to the account.
    const o = live?.rxPending ? live : null;
    const meds = live ? live.lines.map((l) => l.id).filter((id) => product(id)?.rx) : cart.lines.filter((l) => l.product.rx).map((l) => l.product.id);
    const rx = { id: "UP-" + String(Date.now()).slice(-6), kind: "upload" as const, by: "You", meds, at: Date.now(), status: "pending" as const, fileId: r.data.fileId };
    if (o) app.attachRx(o.id, rx); else app.saveRx(rx);
    app.notify(o ? "Prescription sent for checking" : live ? `Saved to My Prescriptions. Order #${live.id} did not need it, so it carries on as it was.` : "Prescription sent for checking. It is saved to My Prescriptions.");
    // Opened from another screen (e.g. a medicine request) with ?next=: go back there; that screen picks up the newest prescription.
    const back = !o && !live ? readNext() : null;
    router.replace(o ? `/track/${o.id}` : live ? "/prescriptions" : back ?? (meds.length ? "/cart" : "/prescriptions"));
  };
  /** Opens the picker inside the tap itself: iPhones ignore a file picker opened after waiting on anything. The camera asks for its own permission. */
  const open = (capture?: boolean) => {
    const el = input.current;
    if (!el) return;
    if (capture) el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.click();
  };
  const pick = (capture?: boolean) => {
    if (app.consent.health) return open(capture);
    // First time: ask for consent, then try to open the picker (most browsers still allow it right after the tap on Allow).
    void ask("health").then((ok) => (ok ? open(capture) : app.notify("We need your consent to handle a prescription")));
  };
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <BrandHeader title="Upload prescription" overlap>
        <p className="t-hero mt-5">Send us <span className="text-gold">your prescription</span></p>
        <p className="t-body-s mt-1 text-mint-200">A registered pharmacist checks it, usually within 30 minutes, 8 AM to 11 PM.</p>
      </BrandHeader>
      <section className="-mt-16 px-4"><div className="rounded-3xl bg-surface py-4 shadow-sh2"><Steps current={0} labels={forOrder ? ["Upload", "Pharmacist checks", "Packed"] : undefined} /></div></section>

      {badOrder && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-gold-ink" role="status"><Icon name="info" size={14} className="mt-px shrink-0" />{order ? `Order #${forOrder} was cancelled, so this prescription will be saved to your account only.` : `We could not find order #${forOrder}. This prescription will be saved to your account.`}</p>}
      {order && !badOrder && !order.rxPending && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl bg-mint-50 p-3 text-green-700" role="status"><Icon name="info" size={14} className="mt-px shrink-0" />Order #{order.id} is not waiting for a prescription, so it carries on as it is. What you send here is saved to My Prescriptions.</p>}
      {app.rx && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-ink-2"><Icon name="rx-doc" size={14} className="mt-px shrink-0 text-green-700" />You have prescription #{app.rx.id} on file ({RX_STATUS[app.rx.status].label.toLowerCase()}). A new one is used from now on; earlier ones stay in My Prescriptions.</p>}

      <section className="art-bg mx-4 flex flex-col items-center gap-2.5 rounded-3xl border-[1.5px] border-dashed border-green/50 px-5 py-7 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-forest text-gold shadow-sh2"><Icon name="rx-up" size={30} /></span>
        <h2 className="t-h2">Add your prescription</h2>
        <p className="t-body-s text-ink-2">A clear photo, or a PDF up to {MAX_MB} MB. Photos are resized on your phone before sending.</p>
        <p className="t-caption text-muted">JPG, PNG, WEBP, HEIC or PDF</p>
        <div className="mt-1.5 flex gap-2.5">
          <Btn icon="camera" onClick={() => pick(true)}>Take photo</Btn>
          <Btn variant="secondary" icon="image" onClick={() => pick()}>Upload file</Btn>
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" hidden onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
        {preparing && <p className="t-caption flex items-center gap-2 text-ink-2" role="status"><span className="spinner !size-4 !border-2" />Preparing your photo…</p>}
      </section>

      {file && (
        <section className="anim-rise mx-4 flex items-center gap-3 rounded-2xl border-[1.5px] border-green bg-surface p-3.5">
          {preview ? <img src={preview} alt="Preview of your prescription" className="size-14 shrink-0 rounded-xl border border-line object-cover" /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name={/pdf/i.test(file.type) || /\.pdf$/i.test(file.name) ? "rx-doc" : "image"} /></span>}
          <div className="min-w-0 flex-1"><p className="t-title truncate">{file.name}</p><p className="t-caption flex items-start gap-1 text-green-700"><Icon name="check" size={12} className="shrink-0 mt-0.5" /><span className="min-w-0">{(file.size / 1048576).toFixed(1)} MB{origSize ? ` (resized from ${(origSize / 1048576).toFixed(1)} MB)` : ""} · ready to send</span></p></div>
          <button type="button" aria-label="Remove file" onClick={() => { setFile(null); setOrigSize(null); }} className="flex size-11 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={16} /></button>
        </section>
      )}
      {err && <p className="t-caption mx-4 rounded-xl bg-red-bg px-3 py-2 font-bold text-red" role="alert">{err}{file ? " Tap Send to try again." : ""}</p>}

      {forMeds.length > 0 && (
        <section className="mx-4 flex flex-col gap-1 rounded-2xl border border-mint-200 bg-surface p-4">
          <h2 className="t-h3">It should <span className="text-green">cover</span></h2>
          <p className="t-caption text-muted">{order ? `The prescription-only items in order #${order.id}` : "The prescription-only items in your cart"}</p>
          <div className="divide-y divide-line">
            {forMeds.map((p) => (
              <div key={p!.id} className="flex items-center gap-3 py-2.5">
                <span className="art-bg flex size-10 shrink-0 overflow-hidden rounded-lg border border-mint-200 p-1"><ProductArt p={p!} scale={0.36} className="size-full" /></span>
                <span className="t-title min-w-0 flex-1 truncate">{p!.name}</span>
                <span className="t-micro rounded bg-red-bg px-1 text-red">Rx</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mx-4 flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">A valid prescription <span className="text-green">shows</span></h2>
        {VALID.map(([ic, v]) => <p key={v} className="t-body-s flex items-start gap-2.5 text-ink-2"><Icon name={ic} size={16} className="mt-px shrink-0 text-green-700" />{v}</p>)}
        <p className="t-caption text-muted">If something cannot be read, the pharmacist tells you why and you can send a clearer copy.</p>
      </section>

      <section className="mx-4 flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-4">
        <h2 className="t-h3">For a clear <span className="text-green">photo</span></h2>
        {TIPS.map((t) => <p key={t} className="t-body-s flex items-start gap-2.5 text-ink-2"><Icon name="camera" size={16} className="mt-px shrink-0 text-green-700" />{t}</p>)}
      </section>
      <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="shield" size={14} className="mt-px shrink-0" />Stored encrypted and shared only with the pharmacist who checks it and the pharmacy that fulfils your order. You can remove it from My Prescriptions.</p>
      {!forOrder && <Link href="/consult" className="t-btn-s mx-4 flex min-h-11 items-center justify-center gap-1 text-green">Need a consultation? Talk to a registered doctor<Icon name="chev-r" size={14} /></Link>}
      <ActionBar>
        <Btn size={52} block chevron disabled={!file || busy || preparing} onClick={send}>{busy ? "Sending…" : forOrder ? "Send for checking" : "Send prescription"}</Btn>
        <p className="t-caption text-center text-muted">{forOrder && !badOrder && order?.rxPending ? "Your order is packed as soon as the pharmacist approves it." : "No prescription? Add the medicine to your cart and place the order. A registered doctor can call you to assess."}</p>
      </ActionBar>
      <div className="h-10" />
    </main>
  );
}

export default function UploadRx() {
  return <Guard><UploadScreen /></Guard>;
}
