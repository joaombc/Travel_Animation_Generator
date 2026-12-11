import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Minimal SQL layer with two drivers:
 *  - SQLite via Node's built-in `node:sqlite` (default, zero setup)
 *  - PostgreSQL via `pg` when DATABASE_URL starts with postgres://
 * Queries use `?` placeholders; they are rewritten to $1..$n for Postgres.
 */
export interface Db {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<void>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    name TEXT,
    password_hash TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS journeys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER NOT NULL,
    data TEXT NOT NULL,
    share_id TEXT UNIQUE,
    is_public INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS journeys_user ON journeys(user_id, year)`,
  `CREATE TABLE IF NOT EXISTS presets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    settings TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    file TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS geo_cache (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

export const STORAGE_ROOT = path.resolve(process.cwd(), "storage");

function sqliteDb(): Db {
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  // getBuiltinModule keeps bundlers from trying to resolve node:sqlite.
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
  const db = new DatabaseSync(path.join(STORAGE_ROOT, "app.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  for (const s of SCHEMA) db.exec(s);
  type P = import("node:sqlite").SQLInputValue;
  const norm = (params: unknown[]) => params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p)) as P[];
  return {
    async all<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...norm(params)) as T[];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).get(...norm(params)) as T | undefined;
    },
    async run(sql: string, params: unknown[] = []) {
      db.prepare(sql).run(...norm(params));
    },
  };
}

function pgDb(url: string): Db {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pool } = require("pg") as typeof import("pg");
  const pool = new Pool({ connectionString: url, max: 5 });
  const ready = (async () => {
    for (const s of SCHEMA) await pool.query(s);
  })();
  const conv = (sql: string) => {
    let i = 0;
    return sql.replace(/\?/g, () => `$${++i}`);
  };
  const norm = (params: unknown[]) => params.map((p) => (typeof p === "boolean" ? (p ? 1 : 0) : p ?? null));
  return {
    async all<T>(sql: string, params: unknown[] = []) {
      await ready;
      return (await pool.query(conv(sql), norm(params))).rows as T[];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      await ready;
      return (await pool.query(conv(sql), norm(params))).rows[0] as T | undefined;
    },
    async run(sql: string, params: unknown[] = []) {
      await ready;
      await pool.query(conv(sql), norm(params));
    },
  };
}

const g = globalThis as unknown as { __tagDb?: Db };

export function db(): Db {
  if (!g.__tagDb) {
    const url = process.env.DATABASE_URL;
    g.__tagDb = url && /^postgres(ql)?:\/\//.test(url) ? pgDb(url) : sqliteDb();
  }
  return g.__tagDb;
}

export function nowIso() {
  return new Date().toISOString();
}
