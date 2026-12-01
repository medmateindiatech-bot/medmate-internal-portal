"use client";

import { useState } from "react";
import { Icon, IconTile, Note } from "@/components/ui";
import type { Details } from "@/lib/data";

const SAFETY = [["alcohol", "Alcohol", "flask"], ["pregnancy", "Pregnancy", "heart"], ["lactation", "Breastfeeding", "user"], ["driving", "Driving", "scooter"], ["kidney", "Kidney", "shield"], ["liver", "Liver", "shield"]];

function tone(v: string) {
  const s = v.toUpperCase();
  if (s.startsWith("SAFE")) return "bg-mint-100 text-green-700";
  if (s.includes("UNSAFE")) return "bg-red-bg text-red";
  if (s.includes("CAUTION")) return "bg-gold-50 text-gold-ink border border-gold-100";
  return "bg-surface-2 text-ink-2";
}
const label = (v: string) => v.charAt(0) + v.slice(1).toLowerCase();

function Block({ title, icon, id, children }: { title: string; icon: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-28 flex-col gap-2.5 bg-surface p-4">
      <h2 className="t-h3 flex items-center gap-2.5"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-mint-100 text-green-700"><Icon name={icon} size={16} /></span>{title}</h2>
      {children}
    </section>
  );
}

function Text({ children }: { children?: string }) {
  const [open, setOpen] = useState(false);
  if (!children) return null;
  const long = children.length > 260;
  return (
    <p className="t-body-s text-ink-2">
      {long && !open ? children.slice(0, 240).trimEnd() + "… " : children + " "}
      {long && <button type="button" className="t-btn-s text-green" onClick={() => setOpen(!open)}>{open ? "Show less" : "Read more"}</button>}
    </p>
  );
}

function Chips({ items, red = false }: { items: string[]; red?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x) => <span key={x} className={`t-caption rounded-full px-2.5 py-1 ${red ? "bg-surface-2 text-ink-2" : "bg-mint-100 text-green-700"}`}>{x}</span>)}
    </div>
  );
}

function Faq({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState(-1);
  return (
    <div className="divide-y divide-line">
      {items.map(([q, a], i) => (
        <div key={q} className="py-3">
          <button type="button" onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-start gap-2 text-left">
            <span className="t-title flex-1">{q}</span>
            <Icon name="chev-d" size={18} className={`mt-0.5 text-muted transition-transform duration-200 ${open === i ? "rotate-180" : ""}`} />
          </button>
          {open === i && <p className="t-body-s anim-fade mt-2 text-ink-2">{a}</p>}
        </div>
      ))}
    </div>
  );
}

/** Medicine information sections built from the medicine master sheet. */
export function Monograph({ d, name }: { d: Details; name: string }) {
  const [note, setNote] = useState<string | null>(null);
  const safety = SAFETY.filter(([k]) => d.safety?.[k]);
  const facts = Object.entries(d.facts ?? {});
  return (
    <>
      {d.highlights && d.highlights.length > 0 && (
        <Block title="Highlights" icon="star" id="about">
          <ul className="flex flex-col gap-1.5">
            {d.highlights.map((h) => <li key={h} className="t-body-s flex gap-2 text-ink-2"><Icon name="check" size={16} className="mt-0.5 text-green" />{h}</li>)}
          </ul>
        </Block>
      )}
      {d.intro && <Block title={`About ${name}`} icon="info" id={d.highlights?.length ? undefined : "about"}><Text>{d.intro}</Text></Block>}
      {d.uses && d.uses.length > 0 && <Block title="Used for" icon="check"><Chips items={d.uses} /></Block>}
      {d.ingredients && <Block title="Key ingredients" icon="flask"><Text>{d.ingredients}</Text></Block>}
      {d.benefits && <Block title="Benefits" icon="heart"><Text>{d.benefits}</Text></Block>}
      {d.howToUse && <Block title={d.kind === "drug" ? "How to use" : "Directions for use"} icon="pill" id="usage"><Text>{d.howToUse}</Text></Block>}
      {d.howItWorks && <Block title="How it works" icon="bolt"><Text>{d.howItWorks}</Text></Block>}
      {d.sideEffects && d.sideEffects.length > 0 && (
        <Block title="Common side effects" icon="info">
          <Chips items={d.sideEffects} red />
          <p className="t-caption text-muted">Most side effects do not need medical attention and ease as your body adjusts. Consult your doctor if they persist.</p>
        </Block>
      )}
      {safety.length > 0 && (
        <Block title="Safety advice" icon="shield" id="safety">
          <div className="divide-y divide-line">
            {safety.map(([k, l, ic]) => (
              <button key={k} type="button" onClick={() => setNote(note === k ? null : k)} className="flex w-full flex-col gap-2 py-2.5 text-left">
                <span className="flex w-full items-center gap-3">
                  <IconTile name={ic} size={36} />
                  <span className="t-title flex-1">{l}</span>
                  <span className={`t-micro rounded-md px-2 py-0.5 ${tone(d.safety![k])}`}>{label(d.safety![k])}</span>
                </span>
                {note === k && d.safetyNotes?.[k] && <span className="t-body-s anim-fade text-ink-2">{d.safetyNotes[k]}</span>}
              </button>
            ))}
          </div>
          <p className="t-caption text-muted">Tap a row for the explanation.</p>
        </Block>
      )}
      {d.safetyInfo && <Block title="Safety information" icon="shield" id="safety"><Text>{d.safetyInfo}</Text></Block>}
      {d.ifMiss && <Block title="If you miss a dose" icon="clock"><Text>{d.ifMiss}</Text></Block>}
      {d.interactions && d.interactions.length > 0 && (
        <Block title="Interactions with other medicines" icon="refill">
          <ul className="flex flex-col gap-2">
            {[...new Set(d.interactions)].map((x) => {
              const [head, ...rest] = x.split(": ");
              return <li key={x} className="t-body-s text-ink-2"><b className="text-ink">{head}</b>{rest.length ? ": " + rest.join(": ") : ""}</li>;
            })}
          </ul>
          <Note>Tell your doctor about every medicine you take.</Note>
        </Block>
      )}
      {(facts.length > 0 || d.storage || d.origin || d.marketer) && (
        <Block title="Fact box" icon="rx-doc">
          <dl className="divide-y divide-line">
            {[...facts, ["Storage", d.storage ?? ""], ["Country of origin", d.origin ?? ""], ["Marketer", d.marketer ?? ""]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex gap-4 py-2.5"><dt className="w-28 shrink-0 text-muted">{k}</dt><dd className="flex-1 text-right">{v}</dd></div>
            ))}
          </dl>
        </Block>
      )}
      {d.faq && d.faq.length > 0 && <Block title="Questions and answers" icon="help" id="faq"><Faq items={d.faq} /></Block>}
    </>
  );
}
