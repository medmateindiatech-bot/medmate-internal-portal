import { handle, HttpError } from "@/server/http";
import { requireReviewer } from "@/server/review";
import { loadRxFile } from "@/server/rx";
import { sessionPhone } from "@/server/session";

/** The prescription file itself. Only its owner, or a reviewer, can open it. */
export const GET = handle(async (req) => {
  const id = new URL(req.url).pathname.split("/").pop() ?? "";
  const f = await loadRxFile(id);
  if (!f) throw new HttpError(404, "File not found");
  const owner = await sessionPhone();
  if (owner !== f.phone) await requireReviewer(req);
  return new Response(Buffer.from(f.b64, "base64"), {
    headers: { "Content-Type": f.mime, "Cache-Control": "private, no-store", "Content-Disposition": `inline; filename="prescription.${f.mime === "application/pdf" ? "pdf" : "jpg"}"`, "X-Content-Type-Options": "nosniff" },
  });
});
