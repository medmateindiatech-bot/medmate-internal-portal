import { NextResponse, type NextRequest } from "next/server";

/**
 * Staff-only deployments. With PORTAL_ONLY set (for example "tower,review"), the site serves only those sections and
 * everything else (the customer app, the pharmacy dashboard, the rider app) answers "not found". "/" goes to the first
 * section. Without PORTAL_ONLY (local work, the live customer site) nothing changes.
 *   tower   the Order Control Tower (/tower) and its API and live updates
 *   review  the prescription desk (/review) and prescription files
 *   store   the pharmacy dashboard (/store)
 *   rider   the rider app (/rider)
 */
const SECTIONS: Record<string, string[]> = {
  tower: ["/tower", "/api/tower", "/api/stream"],
  review: ["/review", "/api/review", "/api/rx/file"],
  store: ["/store", "/api/store", "/api/stores", "/api/stream"],
  rider: ["/rider", "/api/rider"],
};

export function proxy(req: NextRequest) {
  const only = (process.env.PORTAL_ONLY ?? "").split(",").map((s) => s.trim()).filter((s) => s in SECTIONS);
  if (!only.length) return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (only.flatMap((s) => SECTIONS[s]).some((p) => path === p || path.startsWith(p + "/"))) return NextResponse.next();
  if (path === "/") return NextResponse.redirect(new URL(`/${only[0]}`, req.url));
  return new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

export const config = {
  // Everything except build assets and static files (styles, scripts, fonts, images, icons).
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|woff2?|css|js|map|webmanifest|txt)$).*)"],
};
