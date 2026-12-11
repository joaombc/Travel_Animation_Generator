import { register } from "@/lib/server/auth";
import { handler, json } from "@/lib/server/http";

export const POST = handler(async (req: Request) => {
  const { email, password, name } = await req.json();
  return json({ user: await register(String(email ?? ""), String(password ?? ""), name ? String(name).slice(0, 80) : undefined) });
});
