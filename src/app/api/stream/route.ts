import { sql } from "@/server/pg";
import { currentStoreUser } from "@/server/store/auth";
import { currentStaff } from "@/server/tower/staff";

/**
 * Instant updates for staff screens (spec item 10): a server-sent event stream that says "change" within about a
 * second of any order, rider or tower record changing, so the screen reloads at once instead of every few seconds.
 * Each connection lasts under 10 seconds (Netlify's function limit) and the browser reconnects by itself after 1 s.
 * Signed-in control tower staff and pharmacy dashboard users only.
 */
const seq = async () => Number((await sql<{ v: string }>("select last_value as v from change_seq"))[0]?.v ?? 0);

export async function GET(req: Request) {
  if (!(await currentStaff()) && !(await currentStoreUser())) return Response.json({ error: "Sign in first" }, { status: 401 });
  const enc = new TextEncoder();
  let last = await seq();
  const stream = new ReadableStream({
    async start(ctrl) {
      ctrl.enqueue(enc.encode(`retry: 1000\nevent: hello\ndata: ${last}\n\n`));
      const end = Date.now() + 8500;
      try {
        while (Date.now() < end && !req.signal.aborted) {
          await new Promise((r) => setTimeout(r, 800));
          const v = await seq();
          if (v !== last) { last = v; ctrl.enqueue(enc.encode(`event: change\ndata: ${v}\n\n`)); }
        }
      } catch { /* connection dropped */ }
      try { ctrl.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
