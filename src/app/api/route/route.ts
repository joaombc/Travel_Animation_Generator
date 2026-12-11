import { allowClient, roadRoute, type RoadProfile } from "@/lib/server/geo";
import { clientKey, fail, handler, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

function parse(v: string | null): [number, number] | null {
  const m = v?.split(",").map(Number);
  return m && m.length === 2 && m.every(Number.isFinite) && Math.abs(m[1]) <= 90 ? [m[0], m[1]] : null;
}

export const GET = handler(async (req: Request) => {
  if (!allowClient(`route:${clientKey(req)}`, 40)) return fail("Too many routing requests.", 429);
  const sp = new URL(req.url).searchParams;
  const profile = sp.get("profile") as RoadProfile;
  const a = parse(sp.get("from")), b = parse(sp.get("to"));
  if (!["car", "bike", "foot"].includes(profile) || !a || !b) return fail("Invalid route request");
  try {
    const route = await roadRoute(profile, a, b);
    return json({ route });
  } catch {
    return fail("Routing service unavailable", 503);
  }
});
