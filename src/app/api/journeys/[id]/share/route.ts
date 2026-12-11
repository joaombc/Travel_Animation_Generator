import { requireUser } from "@/lib/server/auth";
import { setSharing } from "@/lib/server/journeys";
import { fail, handler, json } from "@/lib/server/http";

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { public: isPublic } = await req.json();
  const j = await setSharing(user.id, (await ctx.params).id, !!isPublic);
  return j ? json({ journey: j }) : fail("Journey not found", 404);
});
