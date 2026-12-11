import { requireUser } from "@/lib/server/auth";
import { createPreset, listPresets } from "@/lib/server/journeys";
import { handler, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handler(async () => {
  const user = await requireUser();
  return json({ presets: await listPresets(user.id) });
});

export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  const { name, settings } = await req.json();
  return json({ preset: await createPreset(user.id, String(name ?? ""), settings) }, 201);
});
