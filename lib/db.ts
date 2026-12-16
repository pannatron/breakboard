// Database access: Neon Postgres when DATABASE_URL is set (Vercel),
// otherwise an embedded PGlite database stored in .data/pglite (local dev).
import { PLATFORM_SQL, SCHEMA_SQL } from "./schema";
import { currentShop, schemaOf } from "./shop";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

type Driver = {
  query: (text: string, params?: unknown[]) => Promise<Row[]>;
  exec: (text: string) => Promise<void>;
  /** The same, inside another shop's schema (one transaction that sets search_path first). */
  queryIn: (schema: string, text: string, params?: unknown[]) => Promise<Row[]>;
  /** Create the schema if needed and run the table SQL in it. */
  execIn: (schema: string, text: string) => Promise<void>;
  kind: "neon" | "pglite";
};

const g = globalThis as unknown as { __bbDb?: Promise<Driver>; __bbSchema?: string; __bbShopReady?: Map<number, Promise<void>> };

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
      queryIn: async (schema, text, params = []) => {
        const r = await sql.transaction([sql.query(`SELECT set_config('search_path', $1, true)`, [schema]), sql.query(text, params)]);
        return r[1] as Row[];
      },
      execIn: async (schema, text) => {
        await sql.transaction([
          sql.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`),
          sql.query(`SELECT set_config('search_path', $1, true)`, [schema]),
          ...splitSql(text).map((stmt) => sql.query(stmt)),
        ]);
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
      queryIn: (schema, text, params = []) =>
        pg.transaction(async (tx) => {
          await tx.query(`SELECT set_config('search_path', $1, true)`, [schema]);
          return (await tx.query(text, params)).rows as Row[];
        }),
      execIn: async (schema, text) => {
        await pg.transaction(async (tx) => {
          await tx.exec(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
          await tx.query(`SELECT set_config('search_path', $1, true)`, [schema]);
          await tx.exec(text);
        });
      },
    };
  }
  await driver.exec(SCHEMA_SQL);
  await driver.exec(PLATFORM_SQL);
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
    g.__bbShopReady = undefined;
    await d.exec(SCHEMA_SQL);
    await d.exec(PLATFORM_SQL);
  }
  const shop = await currentShop();
  if (shop === 1) return (await d.query(text, params)) as T[];
  const schema = schemaOf(shop);
  // Each shop's tables are created (or brought up to date) the first time this server uses them.
  g.__bbShopReady ||= new Map();
  let ready = g.__bbShopReady.get(shop);
  if (!ready) {
    ready = d.execIn(schema, SCHEMA_SQL).catch((e) => {
      g.__bbShopReady?.delete(shop);
      throw e;
    });
    g.__bbShopReady.set(shop, ready);
  }
  await ready;
  return (await d.queryIn(schema, text, params)) as T[];
}

export async function q1<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}
