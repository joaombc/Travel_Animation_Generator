import { requireUser } from "@/lib/server/auth";
import { createJourney, listJourneys } from "@/lib/server/journeys";
import { handler, json } from "@/lib/server/http";
import { sampleJourneys } from "@/lib/sample";

export const dynamic = "force-dynamic";

export const GET = handler(async () => {
  const user = await requireUser();
  return json({ journeys: await listJourneys(user.id) });
});

export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  if (body?.samples) {
    const created = [];
    for (const s of sampleJourneys()) created.push(await createJourney(user.id, s));
    return json({ journeys: created }, 201);
  }
  return json({ journey: await createJourney(user.id, body ?? {}) }, 201);
});
