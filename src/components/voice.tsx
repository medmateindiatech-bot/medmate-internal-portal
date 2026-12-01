"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui";

type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
type RecCtor = new () => Rec;

/** Mic button for search. Uses the phone's own speech recognition (Indian English) and fills the box as you speak.
 *  Hidden where the browser has no speech recognition. Nothing is recorded or sent to MedMate. */
export function VoiceSearch({ onText, onDone }: { onText: (t: string) => void; onDone: (t: string) => void }) {
  const [Ctor, setCtor] = useState<RecCtor | null>(null);
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
    setCtor(() => w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null);
    return () => rec.current?.abort();
  }, []);
  if (!Ctor) return null;
  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new Ctor();
    r.lang = "en-IN"; r.interimResults = true; r.maxAlternatives = 1;
    let last = "";
    r.onresult = (e) => { last = Array.from(e.results).map((x) => x[0].transcript).join(" ").trim(); onText(last); };
    r.onend = () => { setOn(false); if (last) onDone(last); };
    r.onerror = () => setOn(false);
    rec.current = r;
    setOn(true);
    r.start();
  };
  return (
    <button type="button" onClick={toggle} aria-pressed={on} aria-label={on ? "Stop listening" : "Search by voice"} className={`-mr-2 relative flex size-11 shrink-0 items-center justify-center rounded-full ${on ? "bg-red-bg text-red" : "text-green-700"}`}>
      {on && <span aria-hidden className="absolute inset-1.5 animate-ping rounded-full bg-red/25" />}
      <Icon name="mic" size={18} className="relative" />
      <span className="sr-only" role="status">{on ? "Listening" : ""}</span>
    </button>
  );
}
