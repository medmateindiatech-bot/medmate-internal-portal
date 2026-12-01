import { HttpError } from "@/server/http";
import { googleFinish, siteUrl } from "@/server/tower/google";
import { logAction } from "@/server/tower/service";
import { staffByEmail, startStaffSession } from "@/server/tower/staff";

/** Google sends the person back here. A known staff email starts a tower session; anything else goes back with a message. */
export async function GET(req: Request) {
  const back = (err?: string) => Response.redirect(`${siteUrl(req)}/tower${err ? `?err=${encodeURIComponent(err)}` : ""}`, 302);
  try {
    const email = await googleFinish(req);
    const s = staffByEmail(email);
    if (!s) return back(`${email} isn't a control tower account. Ask the administrator to add it.`);
    await startStaffSession(s);
    await logAction(s, { action: "sign_in", detail: "Signed in with Google" });
    return back();
  } catch (e) {
    return back(e instanceof HttpError ? e.message : "Google sign-in failed. Try again.");
  }
}
