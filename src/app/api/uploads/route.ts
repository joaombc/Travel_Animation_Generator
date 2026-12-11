import crypto from "node:crypto";
import { requireUser } from "@/lib/server/auth";
import { db, nowIso } from "@/lib/server/db";
import { ALLOWED, matchesImageType, putFile } from "@/lib/server/storage";
import { fail, handler, json } from "@/lib/server/http";

const MAX = 15 * 1024 * 1024;

export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return fail("No file uploaded");
  if (!ALLOWED[file.type]) return fail("Only JPEG, PNG, WebP, GIF images and MP3/M4A/WAV/OGG audio are supported.", 415);
  if (file.size > MAX) return fail("Files must be under 15 MB.", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.type.startsWith("image/") && !matchesImageType(bytes, file.type)) return fail("That file isn’t a valid image.", 415);
  const name = await putFile(bytes, file.type);
  await db().run("INSERT INTO uploads (id, user_id, file, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    crypto.randomUUID(), user.id, name, file.type, file.size, nowIso(),
  ]);
  return json({ url: `/api/files/${name}`, name: file.name }, 201);
});
