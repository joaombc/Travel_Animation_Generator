import { allowClient, geocode } from "@/lib/server/geo";
import { clientKey, fail, handler, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  if (!allowClient(`geo:${clientKey(req)}`, 90)) return fail("Too many searches. Wait a moment and try again.", 429);
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return json(await geocode(q), { headers: { "Cache-Control": "private, max-age=3600" } });
});
