import { getShared } from "@/lib/server/journeys";
import { fail, handler, json } from "@/lib/server/http";

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ shareId: string }> }) => {
  const j = await getShared((await ctx.params).shareId);
  return j ? json({ journey: j }) : fail("This journey is private or no longer exists.", 404);
});
