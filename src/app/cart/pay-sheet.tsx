"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, Icon, Sheet } from "@/components/ui";
import { inr } from "@/lib/data";

type Step = "choose" | "processing" | "done" | "failed";

/**
 * SAMPLE payment screen for UPI and card. No payment partner is connected: nothing is charged, no card number or
 * UPI ID is asked for, and every screen says so. It walks the real-life steps (approve → processing → paid, or a
 * failed payment) so the flow can be tested end to end. Swap this for the partner's checkout when an account exists.
 */
export function PaySheet({ method, amount, onPaid, onCash, onClose }: { method: "upi" | "card"; amount: number; onPaid: (ref: string) => void; onCash: () => void; onClose: () => void }) {
  const [step, setStep] = useState<Step>("choose");
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  const start = (fail = false) => {
    setStep("processing");
    later(1600, () => {
      if (fail) return setStep("failed");
      setStep("done");
      later(900, () => onPaid(`SAMPLE-${method.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`));
    });
  };
  const busy = step === "processing" || step === "done";
  const label = method === "upi" ? "UPI" : "card";
  return (
    <Sheet onClose={() => { if (!busy) onClose(); }}>
      <div className="flex items-center gap-2">
        <h3 className="t-h3 flex-1">{method === "upi" ? "Pay by UPI" : "Pay by card"}</h3>
        <span className="t-micro rounded-md bg-gold-50 px-2 py-0.5 text-gold-ink">Sample · no money is charged</span>
        {!busy && <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 flex size-11 items-center justify-center"><Icon name="x" /></button>}
      </div>

      <div className="flex items-center justify-between rounded-2xl bg-mint-50 px-4 py-3">
        <span className="t-body text-ink-2">Amount</span>
        <span className="t-amount text-ink">{inr(amount)}</span>
      </div>

      {step === "choose" && (
        <>
          {method === "upi" ? (
            <div className="flex items-center gap-3 rounded-2xl border-[1.5px] border-green bg-surface p-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="upi" size={24} /></span>
              <span className="min-w-0 flex-1"><span className="t-title block">Any UPI app</span><span className="t-caption block text-muted">In the live app, your UPI app opens to approve. Here it is simulated.</span></span>
              <span className="flex size-6 items-center justify-center rounded-full bg-green text-white"><Icon name="check" size={14} /></span>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border-[1.5px] border-green bg-surface p-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="card" size={24} /></span>
              <span className="min-w-0 flex-1"><span className="t-title block">Sample card •••• 1111</span><span className="t-caption block text-muted">A test card. No real card details are used or stored.</span></span>
              <span className="flex size-6 items-center justify-center rounded-full bg-green text-white"><Icon name="check" size={14} /></span>
            </div>
          )}
          <Btn block size={52} onClick={() => start()}>{`Pay ${inr(amount)}`}</Btn>
          <button type="button" onClick={() => start(true)} className="t-btn-s -mt-1 flex min-h-11 items-center justify-center text-muted underline">Test a failed payment</button>
        </>
      )}

      {step === "processing" && (
        <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
          <span className="spinner" />
          <p className="t-title">{method === "upi" ? "Waiting for approval in your UPI app…" : "Confirming with your bank…"}</p>
          <p className="t-caption text-muted">Please don’t close this screen.</p>
        </div>
      )}

      {step === "done" && (
        <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
          <span className="anim-ripple flex size-16 items-center justify-center rounded-full bg-gold text-forest"><Icon name="check" size={32} className="anim-check" /></span>
          <p className="t-title">Payment successful</p>
          <p className="t-caption text-muted">Sample payment · placing your order</p>
        </div>
      )}

      {step === "failed" && (
        <div className="flex flex-col gap-3" role="alert">
          <div className="flex items-start gap-3 rounded-2xl bg-red-bg p-3.5">
            <Icon name="alert" size={20} className="mt-0.5 shrink-0 text-red" />
            <p className="t-body-s text-ink-2"><b className="text-ink">The {label} payment didn’t go through.</b> No money was taken and your basket is safe. Try again, or pay in cash when it arrives.</p>
          </div>
          <Btn block size={48} onClick={() => setStep("choose")}>Try again</Btn>
          <Btn block size={48} variant="secondary" onClick={onCash}>Pay by cash on delivery</Btn>
        </div>
      )}
    </Sheet>
  );
}
