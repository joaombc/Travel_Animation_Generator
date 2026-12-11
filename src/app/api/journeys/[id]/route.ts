import { requireUser } from "@/lib/server/auth";
import { deleteJourney, getJourney, updateJourney } from "@/lib/server/journeys";
import { fail, handler, json } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const j = await getJourney(user.id, (await ctx.params).id);
  return j ? json({ journey: j }) : fail("Journey not found", 404);
});

export const PUT = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const j = await updateJourney(user.id, (await ctx.params).id, await req.json());
  return j ? json({ journey: j }) : fail("Journey not found", 404);
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  await deleteJourney(user.id, (await ctx.params).id);
  return json({ ok: true });
});
