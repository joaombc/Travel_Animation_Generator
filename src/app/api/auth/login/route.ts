import { login } from "@/lib/server/auth";
import { handler, json } from "@/lib/server/http";

export const POST = handler(async (req: Request) => {
  const { email, password } = await req.json();
  return json({ user: await login(String(email ?? ""), String(password ?? "")) });
});
