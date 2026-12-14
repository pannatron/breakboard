// Database access: Neon Postgres when DATABASE_URL is set (Vercel),
// otherwise an embedded PGlite database stored in .data/pglite (local dev).
import { SCHEMA_SQL } from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

type Driver = {
  query: (text: string, params?: unknown[]) => Promise<Row[]>;
  exec: (text: string) => Promise<void>;
  kind: "neon" | "pglite";
};

const g = globalThis as unknown as { __bbDb?: Promise<Driver>; __bbSchema?: string };

function splitSql(sql: string): string[] {
  // Drop comment lines first: a statement that follows a comment must still run.
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function init(): Promise<Driver> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let driver: Driver;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    driver = {
      kind: "neon",
      query: async (text, params = []) => (await sql.query(text, params)) as Row[],
      exec: async (text) => {
        for (const stmt of splitSql(text)) await sql.query(stmt);
      },
    };
  } else {
    if (process.env.VERCEL) {
      throw new Error(
        "ยังไม่ได้ตั้งค่า DATABASE_URL บน Vercel: เพิ่ม Neon จาก Vercel Marketplace (Storage → Neon) แล้ว redeploy"
      );
    }
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.PGLITE_DIR || "./.data/pglite";
    const { mkdirSync } = await import("node:fs");
    mkdirSync(dir, { recursive: true });
    const pg = new PGlite(dir);
    driver = {
      kind: "pglite",
      query: async (text, params = []) => (await pg.query(text, params)).rows as Row[],
      exec: async (text) => {
        await pg.exec(text);
      },
    };
  }
  await driver.exec(SCHEMA_SQL);
  g.__bbSchema = SCHEMA_SQL;
  return driver;
}

function db(): Promise<Driver> {
  if (!g.__bbDb) {
    g.__bbDb = init().catch((e) => {
      g.__bbDb = undefined;
      throw e;
    });
  }
  return g.__bbDb;
}

export async function q<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const d = await db();
  if (g.__bbSchema !== SCHEMA_SQL) {
    // Code was hot-reloaded with a newer schema (dev): apply the additions once.
    g.__bbSchema = SCHEMA_SQL;
    await d.exec(SCHEMA_SQL);
  }
  return (await d.query(text, params)) as T[];
}

export async function q1<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}
