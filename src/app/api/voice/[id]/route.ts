import { dbDel, dbGet } from "@/server/db";
import { assistantGate, handle, HttpError, json, readJson } from "@/server/http";
import { deviceFromToken } from "@/server/assistant";
import { sessionPhone } from "@/server/session";

type Clip = { phone: string; mime: string; b64: string };
async function owner(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (token) return (await deviceFromToken(token))?.phone ?? null;
  return sessionPhone();
}

/** The clip’s audio, for the family’s app (to preview it) or the paired device (to play it). */
export const GET = handle(async (req) => {
  assistantGate();
  const id = new URL(req.url).pathname.split("/").pop() ?? "";
  const phone = await owner(req);
  const clip = await dbGet<Clip>("clips", id);
  if (!phone || !clip || clip.phone !== phone) throw new HttpError(404, "Not found");
  return new Response(Buffer.from(clip.b64, "base64"), { headers: { "Content-Type": clip.mime, "Cache-Control": "private, max-age=3600" } });
});

export const DELETE = handle(async (req) => {
  assistantGate();
  await readJson(req).catch(() => null);
  const id = new URL(req.url).pathname.split("/").pop() ?? "";
  const phone = await sessionPhone();
  const clip = await dbGet<Clip>("clips", id);
  if (!phone || !clip || clip.phone !== phone) throw new HttpError(404, "Not found");
  await dbDel("clips", id);
  return json({ ok: true });
});
