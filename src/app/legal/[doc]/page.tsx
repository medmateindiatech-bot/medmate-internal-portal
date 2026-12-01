"use client";

import { useBack } from "@/components/nav";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useState } from "react";
import { Icon } from "@/components/ui";
import { COMPANY, LEGAL, UPDATED } from "@/lib/legal";
import { GRIEVANCE_EMAIL } from "@/lib/contact";

const OTHERS: [string, string, string][] = [["privacy", "shield", "Privacy Policy"], ["terms", "rx-doc", "Terms and Conditions"], ["payments", "card", "Payments and Refunds"], ["delete-account", "trash", "Delete your account"]];
/** In-app places the policies point to, so "Account → Privacy and permissions" is one tap away. */
const PLACES: [RegExp, string][] = [[/Account → Privacy and permissions/, "/account/privacy"]];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Turns "Label: rest" into a bold label, marks [to be confirmed] gaps, and links in-app paths. */
function Para({ text }: { text: string }) {
  const m = /^([A-Z][^:.]{2,40}): (.+)$/.exec(text);
  const lead = m?.[1];
  const body = m ? m[2] : text;
  const parts = body.split(/(\[[^\]]+\]|Account → Privacy and permissions(?: → [A-Z][a-z]+(?: [a-z]+)*)?)/g);
  return (
    <>
      {lead && <b className="text-ink">{lead}: </b>}
      {parts.map((p, i) => {
        if (/^\[.+\]$/.test(p)) return <span key={i} className="rounded bg-gold-50 px-1 text-gold-ink">{p}</span>;
        const place = PLACES.find(([re]) => re.test(p));
        if (place) return <Link key={i} href={place[1]} className="font-bold text-green underline">{p}</Link>;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

export default function Legal() {
  const { doc } = useParams<{ doc: string }>();
  const d = LEGAL[doc];
  const [toc, setToc] = useState(false);
  // Opened from Login, Consent or Account: go back there; opened directly from a link, land on Home.
  const back = useBack("/home");
  if (!d) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 bg-page p-6 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-surface-3 text-muted"><Icon name="rx-doc" size={28} /></span>
        <h1 className="t-h3">We couldn’t find that page</h1>
        <p className="t-body-s text-muted">These are our policies:</p>
        <div className="flex w-full max-w-[320px] flex-col gap-2">
          {OTHERS.map(([k, , l]) => <Link key={k} href={`/legal/${k}`} className="press t-btn-s flex h-11 items-center justify-between rounded-xl border border-line-2 bg-surface px-4 text-green-700">{l}<Icon name="chev-r" size={16} /></Link>)}
        </div>
      </main>
    );
  }
  const draft = d.sections.some((s) => s.p.some((t) => /\[[^\]]+\]/.test(t)));
  return (
    <main className="flex flex-1 flex-col bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-8 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 min-w-0 flex-1 truncate">{d.title}</h1>
        </div>
        <p className="t-hero mt-5">{d.sub}</p>
        <p className="t-caption mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-mint-200">
          <span className="flex items-center gap-1"><Icon name="clock" size={12} />Last updated {UPDATED}</span>
          <span aria-hidden>·</span><span>{d.sections.length} sections</span>
        </p>
        <p className="t-caption mt-1 text-mint-200">{COMPANY}</p>
      </section>

      {draft && <p className="t-caption mx-4 mt-4 flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-gold-ink"><Icon name="info" size={16} className="mt-px shrink-0" /><span className="min-w-0">Draft for the demo build. Items in <span className="rounded bg-surface px-1">[brackets]</span> are still to be filled and the text reviewed by a lawyer before the app goes to the stores.</span></p>}

      {d.sections.length > 3 && (
        <nav aria-label="On this page" className="mx-4 mt-4 rounded-2xl border border-mint-200 bg-surface">
          <button type="button" aria-expanded={toc} onClick={() => setToc(!toc)} className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left">
            <Icon name="info" size={16} className="text-green-700" />
            <span className="t-title flex-1">On this page</span>
            <Icon name="chev-d" size={16} className={`text-muted transition-transform duration-200 ${toc ? "rotate-180" : ""}`} />
          </button>
          {toc && (
            <ol className="anim-fade flex flex-col border-t border-line px-2 py-1">
              {d.sections.map((s, i) => (
                <li key={s.h}><a href={`#${slug(s.h)}`} onClick={() => setToc(false)} className="t-body flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-ink-2"><span className="t-micro w-5 text-muted">{i + 1}</span>{s.h}</a></li>
              ))}
            </ol>
          )}
        </nav>
      )}

      <div className="mx-4 mt-4 flex flex-col gap-3">
        {d.sections.map((s, i) => (
          <section key={s.h} id={slug(s.h)} aria-labelledby={`h-${slug(s.h)}`} className="scroll-mt-4 rounded-2xl border border-mint-200 bg-surface p-4">
            <h2 id={`h-${slug(s.h)}`} className="t-h3 mb-2 flex items-baseline gap-2"><span className="t-micro text-green-700">{String(i + 1).padStart(2, "0")}</span>{s.h}</h2>
            {s.p.length > 2 ? (
              <ul className="flex flex-col gap-2">
                {s.p.map((t) => <li key={t} className="t-body-s flex gap-2 text-ink-2"><span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-green" aria-hidden /><span><Para text={t} /></span></li>)}
              </ul>
            ) : (
              <div className="flex flex-col gap-2">{s.p.map((t) => <p key={t} className="t-body-s text-ink-2"><Para text={t} /></p>)}</div>
            )}
          </section>
        ))}
      </div>

      <section className="mx-4 mt-4 flex flex-col gap-1 rounded-2xl bg-forest p-4 text-white" aria-label="Questions">
        <p className="t-title">Questions about this policy?</p>
        <p className="t-caption text-mint-200">{GRIEVANCE_EMAIL ? "Write to us. We acknowledge every message within 24 hours." : "See Help and support for the ways to reach us."}</p>
        {GRIEVANCE_EMAIL
          ? <a href={`mailto:${GRIEVANCE_EMAIL}?subject=${encodeURIComponent(d.title)}`} className="t-btn-s flex min-h-11 items-center gap-1.5 break-all text-gold"><Icon name="chat" size={16} />{GRIEVANCE_EMAIL}</a>
          : <Link href="/help" className="t-btn-s flex min-h-11 items-center gap-1 text-gold">Help and support<Icon name="chev-r" size={14} /></Link>}
      </section>

      <nav aria-label="Other policies" className="mx-4 mt-5 flex flex-col gap-2">
        <p className="t-eyebrow px-1 text-green-700">Other policies</p>
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-mint-200 bg-surface">
          {OTHERS.filter(([k]) => k !== doc).map(([k, ic, l]) => (
            <Link key={k} href={`/legal/${k}`} className="press flex min-h-11 items-center gap-3 px-4 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name={ic} size={16} /></span>
              <span className="t-title flex-1">{l}</span><Icon name="chev-r" size={16} className="text-faint" />
            </Link>
          ))}
        </div>
      </nav>
      <a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="t-btn-s mx-auto mt-4 flex min-h-11 items-center gap-1 text-green">Back to top</a>
    </main>
  );
}
