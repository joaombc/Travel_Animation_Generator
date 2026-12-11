import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Object storage for photos and music. Local disk implementation; swap for an
 * S3-compatible client in production by keeping the same put/read contract.
 */
const DIR = path.resolve(process.env.STORAGE_DIR || "./storage/uploads");

export const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

/** True when the bytes really are the image type the client claimed. */
export function matchesImageType(bytes: Uint8Array, mime: string): boolean {
  const b = (i: number) => bytes[i];
  const ascii = (from: number, text: string) => [...text].every((c, i) => bytes[from + i] === c.charCodeAt(0));
  switch (mime) {
    case "image/jpeg": return b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff;
    case "image/png": return b(0) === 0x89 && ascii(1, "PNG");
    case "image/webp": return ascii(0, "RIFF") && ascii(8, "WEBP");
    case "image/gif": return ascii(0, "GIF8");
    default: return true;
  }
}

export async function putFile(bytes: Uint8Array, mime: string): Promise<string> {
  const ext = ALLOWED[mime];
  if (!ext) throw new Error("Unsupported file type");
  await fs.mkdir(DIR, { recursive: true });
  const name = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(DIR, name), bytes);
  return name;
}

export async function readFile(name: string): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!/^[\w-]+\.(\w+)$/.test(name)) return null;
  const ext = name.split(".").pop()!;
  const mime = Object.entries(ALLOWED).find(([, e]) => e === ext)?.[0];
  if (!mime) return null;
  try {
    return { bytes: await fs.readFile(path.join(DIR, name)), mime };
  } catch {
    return null;
  }
}
