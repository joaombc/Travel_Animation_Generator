import { requireUser } from "@/lib/server/auth";
import { deletePreset } from "@/lib/server/journeys";
import { handler, json } from "@/lib/server/http";

export const DELETE = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  await deletePreset(user.id, (await ctx.params).id);
  return json({ ok: true });
});
