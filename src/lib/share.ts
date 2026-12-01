/** Shares a link with the system share sheet, or copies it. Says what actually happened. */
export async function shareLink(title: string, url: string, notify: (msg: string) => void) {
  if (navigator.share) {
    try { await navigator.share({ title, url }); return; } catch { /* dismissed or unsupported for this content: fall through to copy */ }
  }
  try { await navigator.clipboard.writeText(url); notify("Link copied"); }
  catch { notify("Could not copy the link. Copy it from the address bar."); }
}
