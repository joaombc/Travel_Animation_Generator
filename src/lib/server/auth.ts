import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { db, nowIso, STORAGE_ROOT } from "./db.ts";
import type { UserInfo } from "../types.ts";

const COOKIE = "tag_session";
const MAX_AGE = 60 * 60 * 24 * 365;

let secretKey: Uint8Array | null = null;
function secret(): Uint8Array {
  if (secretKey) return secretKey;
  let s = process.env.AUTH_SECRET;
  if (!s || s === "change-me") {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET must be set in production");
    // Dev convenience: persist a random secret so sessions survive restarts.
    const file = path.join(STORAGE_ROOT, ".auth-secret");
    fs.mkdirSync(STORAGE_ROOT, { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
    s = fs.readFileSync(file, "utf8").trim();
  }
  secretKey = new TextEncoder().encode(s);
  return secretKey;
}

interface UserRow {
  id: string;
  email: string | null;
  name: string | null;
  password_hash: string | null;
}

function toInfo(u: UserRow): UserInfo {
  return { id: u.id, email: u.email, name: u.name, isGuest: !u.email };
}

async function setSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

async function readSession(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function currentUser(): Promise<UserInfo | null> {
  const id = await readSession();
  if (!id) return null;
  const row = await db().get<UserRow>("SELECT id, email, name, password_hash FROM users WHERE id = ?", [id]);
  return row ? toInfo(row) : null;
}

/**
 * Every visitor gets a guest account on first write so they can start
 * creating immediately; registering later upgrades the same account.
 */
export async function requireUser(): Promise<UserInfo> {
  const u = await currentUser();
  if (u) return u;
  const id = crypto.randomUUID();
  await db().run("INSERT INTO users (id, created_at) VALUES (?, ?)", [id, nowIso()]);
  await setSession(id);
  return { id, email: null, name: null, isGuest: true };
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function validate(email: string, password: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthError("Enter a valid email address.");
  if (password.length < 8) throw new AuthError("Password must be at least 8 characters.");
}

export async function register(emailIn: string, password: string, name?: string): Promise<UserInfo> {
  const email = emailIn.trim().toLowerCase();
  validate(email, password);
  const exists = await db().get("SELECT id FROM users WHERE email = ?", [email]);
  if (exists) throw new AuthError("An account with this email already exists.", 409);
  const hash = await bcrypt.hash(password, 11);
  const current = await currentUser();
  if (current?.isGuest) {
    await db().run("UPDATE users SET email = ?, name = ?, password_hash = ? WHERE id = ?", [email, name ?? null, hash, current.id]);
    return { ...current, email, name: name ?? null, isGuest: false };
  }
  const id = crypto.randomUUID();
  await db().run("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [id, email, name ?? null, hash, nowIso()]);
  await setSession(id);
  return { id, email, name: name ?? null, isGuest: false };
}

export async function login(emailIn: string, password: string): Promise<UserInfo> {
  const email = emailIn.trim().toLowerCase();
  const row = await db().get<UserRow>("SELECT id, email, name, password_hash FROM users WHERE email = ?", [email]);
  if (!row?.password_hash || !(await bcrypt.compare(password, row.password_hash))) {
    throw new AuthError("Incorrect email or password.", 401);
  }
  // Bring along anything created as a guest in this browser.
  const guest = await currentUser();
  if (guest?.isGuest && guest.id !== row.id) {
    await db().run("UPDATE journeys SET user_id = ? WHERE user_id = ?", [row.id, guest.id]);
    await db().run("UPDATE presets SET user_id = ? WHERE user_id = ?", [row.id, guest.id]);
    await db().run("UPDATE uploads SET user_id = ? WHERE user_id = ?", [row.id, guest.id]);
    await db().run("DELETE FROM users WHERE id = ?", [guest.id]);
  }
  await setSession(row.id);
  return toInfo(row);
}

export async function logout() {
  (await cookies()).delete(COOKIE);
}
