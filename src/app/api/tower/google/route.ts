import { handle } from "@/server/http";
import { googleStartUrl } from "@/server/tower/google";

/** Starts "Sign in with Google" for control tower staff. */
export const GET = handle(async (req) => Response.redirect(await googleStartUrl(req), 302));
