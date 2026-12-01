"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, EmptyState, Guard, Header } from "@/components/ui";
import { useApp, useBack } from "@/lib/store";

/** The photo or PDF the customer sent for one prescription, shown inside the app (no new tab). */
function RxFileScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const back = useBack("/prescriptions");
  const rx = app.rxOf(id);
  const fileId = rx?.fileId;
  const [file, setFile] = useState<{ url: string; pdf: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!fileId) return;
    let url = "";
    let gone = false;
    (async () => {
      try {
        const r = await fetch(`/api/rx/file/${fileId}`, { credentials: "same-origin" });
        if (!r.ok) throw new Error(String(r.status));
        const b = await r.blob();
        if (gone) return;
        url = URL.createObjectURL(b);
        setFile({ url, pdf: b.type === "application/pdf" });
      } catch { if (!gone) setFailed(true); }
    })();
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [fileId]);

  return (
    <main className="flex flex-1 flex-col bg-page">
      <Header title="Your prescription file" sub={rx ? `#${rx.id}` : undefined} onBack={back} />
      {!rx || !fileId ? (
        <EmptyState icon="rx-doc" title="No file to show" text="This prescription has no file on this account, or it was removed.">
          <Btn variant="secondary" href="/prescriptions">My prescriptions</Btn>
        </EmptyState>
      ) : failed ? (
        <EmptyState icon="alert" tone="gold" title="Could not open the file" text="Check your connection and try again. Files can only be opened by the account that sent them.">
          <Btn variant="secondary" onClick={() => { setFailed(false); setFile(null); window.location.reload(); }}>Try again</Btn>
        </EmptyState>
      ) : !file ? (
        <div className="flex flex-1 items-center justify-center" role="status"><span className="spinner" /><span className="sr-only">Loading your file</span></div>
      ) : file.pdf ? (
        <div className="flex flex-1 flex-col gap-3 p-4">
          <iframe src={file.url} title={`Prescription ${rx.id}`} className="min-h-[70dvh] w-full flex-1 rounded-2xl border border-line bg-surface" />
          <a href={file.url} download={`prescription-${rx.id}.pdf`} className="t-btn-s flex min-h-11 items-center justify-center rounded-xl border border-line-2 bg-surface text-green">Save a copy of the PDF</a>
        </div>
      ) : (
        <div className="flex flex-1 items-start justify-center p-4">
          <img src={file.url} alt={`Prescription ${rx.id} as you sent it`} className="max-h-[80dvh] w-full rounded-2xl border border-line bg-surface object-contain" />
        </div>
      )}
    </main>
  );
}

export default function RxFile() {
  return <Guard><RxFileScreen /></Guard>;
}
