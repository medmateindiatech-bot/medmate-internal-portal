import { ASSISTANT_ENABLED } from "@/lib/assistant";
import { sameOrigin, sessionPhone } from "./session";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function readJson(req: Request): Promise<unknown> {
  if (!sameOrigin(req)) throw new HttpError(403, "Cross-site request blocked");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new HttpError(415, "Send JSON");
  try { return await req.json(); } catch { throw new HttpError(400, "Invalid JSON"); }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Wraps a handler so thrown HttpErrors become clean JSON errors and nothing internal leaks. */
export const handle = (fn: (req: Request) => Promise<Response>) => async (req: Request) => {
  try { return await fn(req); }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Something went wrong" }, 500);
  }
};

/** The home device API is parked with the feature flag: until it is on, these routes do not exist. */
export function assistantGate() {
  if (!ASSISTANT_ENABLED) throw new HttpError(404, "Not found");
}

export async function requirePhone() {
  const p = await sessionPhone();
  if (!p) throw new HttpError(401, "Not signed in");
  return p;
}

/** A MedMate Assistant signs in with the token it was given at pairing. */
export async function requireDevice(req: Request) {
  const { deviceFromToken } = await import("./assistant");
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const d = await deviceFromToken(token);
  if (!d) throw new HttpError(401, "Unknown device");
  return d;
}
