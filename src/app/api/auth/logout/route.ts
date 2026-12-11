import { logout } from "@/lib/server/auth";
import { handler, json } from "@/lib/server/http";

export const POST = handler(async () => {
  await logout();
  return json({ ok: true });
});
