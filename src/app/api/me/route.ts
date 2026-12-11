import { currentUser } from "@/lib/server/auth";
import { handler, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const GET = handler(async () => json({ user: await currentUser() }));
