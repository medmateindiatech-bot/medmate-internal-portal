import { handle, HttpError, requirePhone } from "@/server/http";
import { loadUser } from "@/server/user";

/** A downloadable copy of everything stored for the signed-in customer. */
export const GET = handle(async () => {
  const phone = await requirePhone();
  const u = await loadUser(phone);
  if (!u) throw new HttpError(401, "Account not found");
  return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), phone: u.phone, createdAt: new Date(u.createdAt).toISOString(), data: u.data }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="medmate-my-data.json"', "Cache-Control": "no-store" },
  });
});
