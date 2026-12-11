import { requireUser } from "@/lib/server/auth";
import { createJourney, getJourney } from "@/lib/server/journeys";
import { fail, handler, json } from "@/lib/server/http";

export const POST = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const j = await getJourney(user.id, (await ctx.params).id);
  if (!j) return fail("Journey not found", 404);
  return json({ journey: await createJourney(user.id, { ...j, title: `${j.title} (copy)` }) }, 201);
});
