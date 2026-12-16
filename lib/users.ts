// Staff accounts kept in the database, managed by the owner on the "บัญชีผู้ใช้" page.
// Login checks a PBKDF2 hash. The owner also wanted to see each password, so a copy is kept
// encrypted (AES-GCM, key from SESSION_SECRET) and shown only on the owner's page. The owner (admin) still signs in with ADMIN_PASSWORD.
// Used by proxy.ts too, so it only depends on the database helper.
import { q, q1 } from "./db";
import { currentShop } from "./shop";
import { shopInfo } from "./platform";

export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type UserRow = { name: string; active: boolean; note: string | null; created_at: string; pw_changed_at: string; last_login_at: string | null; password: string | null; boards: number; players: number };

const NAME_RE = /^[a-z0-9_.-]{2,32}$/;
const ITER = 120_000;

function hex(b: ArrayBuffer | Uint8Array) {
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function unhex(s: string) {
  return Uint8Array.from(s.match(/../g) || [], (h) => parseInt(h, 16));
}

async function derive(password: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256));
}

/* ---------- The readable copy for the owner ---------- */

let aesKey: Promise<CryptoKey> | null = null;
function key() {
  // Same secret as the session cookies. If it changes, old copies can't be read (the page shows "—" until a reset).
  const secret = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "breakboard-dev-secret";
  aesKey ||= crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(`breakboard-user-passwords:${secret}`))
    .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));
  return aesKey;
}
async function seal(password: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(password));
  return `aes$${hex(iv)}$${hex(ct)}`;
}
async function unseal(stored: string | null): Promise<string | null> {
  const [kind, iv, ct] = String(stored || "").split("$");
  if (kind !== "aes" || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unhex(iv) as BufferSource }, await key(), unhex(ct) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

/** "pbkdf2$iterations$salt$hash" */
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${hex(salt)}$${await derive(password, salt, ITER)}`;
}

async function checkHash(password: string, stored: string) {
  const [kind, iter, salt, hash] = stored.split("$");
  if (kind !== "pbkdf2" || !hash) return false;
  const got = await derive(password, unhex(salt), Number(iter));
  let diff = got.length ^ hash.length;
  for (let i = 0; i < Math.min(got.length, hash.length); i++) diff |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

/** A password that is easy to read out and type: no 0/O, 1/l/I. */
export function randomPassword(len = 10) {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint8Array(len));
  return [...r].map((x) => abc[x % abc.length]).join("");
}

export function checkName(raw: string) {
  const name = String(raw || "").trim().toLowerCase();
  if (!NAME_RE.test(name)) throw new UserError("ชื่อผู้ใช้ใช้ได้แค่ a-z 0-9 . _ - ยาว 2-32 ตัว");
  if (name === "admin" || name === "all") throw new UserError(`ใช้ชื่อ "${name}" ไม่ได้`);
  return name;
}

export function checkPassword(p: string) {
  if (String(p || "").length < 6) throw new UserError("รหัสผ่านต้องยาวอย่างน้อย 6 ตัว");
  return String(p);
}

/* ---------- STAFF_ACCOUNTS (the old way): copied into the database once ---------- */

const g = globalThis as unknown as { __bbUsersSeeded?: Promise<void>; __bbUserCache?: Map<string, { active: boolean; changed: number; at: number }> };

function envAccounts(): [string, string][] {
  const out: [string, string][] = [];
  for (const part of (process.env.STAFF_ACCOUNTS || "").split(",")) {
    const i = part.indexOf(":");
    if (i > 0) out.push([part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim()]);
  }
  return out;
}

/** Accounts still listed in STAFF_ACCOUNTS but not in the database yet are added (with that password). */
/** Accounts the owner deleted: never copied back in from STAFF_ACCOUNTS (kept in the settings table). */
const DELETED_KEY = "users.deleted";
async function deletedNames(): Promise<string[]> {
  const r = await q1<{ value: string }>(`SELECT value FROM settings WHERE key=$1`, [DELETED_KEY]);
  try {
    return r ? (JSON.parse(r.value) as string[]) : [];
  } catch {
    return [];
  }
}
async function setDeleted(name: string, deleted: boolean) {
  const list = new Set(await deletedNames());
  if (deleted) list.add(name);
  else list.delete(name);
  await q(`INSERT INTO settings(key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()`, [DELETED_KEY, JSON.stringify([...list])]);
}

export async function seedFromEnv() {
  if ((await currentShop()) !== 1) return; // STAFF_ACCOUNTS was only ever for the original shop
  g.__bbUsersSeeded ||= (async () => {
    const gone = new Set(await deletedNames());
    for (const [name, pass] of envAccounts()) {
      if (!NAME_RE.test(name) || !pass || name === "admin" || gone.has(name)) continue;
      const has = await q1<{ pass_hash: string; pass_enc: string | null }>(`SELECT pass_hash, pass_enc FROM users WHERE name=$1`, [name]);
      // Copied in before passwords could be shown: add the readable copy if the password is still this one.
      if (has && !has.pass_enc && (await checkHash(pass, has.pass_hash))) await q(`UPDATE users SET pass_enc=$1 WHERE name=$2`, [await seal(pass), name]);
      if (!has) await q(`INSERT INTO users(name, pass_hash, pass_enc, note, pw_changed_at) VALUES ($1,$2,$3,'จาก STAFF_ACCOUNTS',$4) ON CONFLICT (name) DO NOTHING`, [name, await hashPassword(pass), await seal(pass), new Date().toISOString()]);
    }
  })().catch((e) => {
    g.__bbUsersSeeded = undefined;
    throw e;
  });
  return g.__bbUsersSeeded;
}

/* ---------- Sessions: is this staff account still allowed in? ---------- */

const CACHE_MS = 15_000;

async function forget(name?: string) {
  if (!g.__bbUserCache) return;
  if (name) g.__bbUserCache.delete(`${await currentShop()}:${name}`);
  else g.__bbUserCache.clear();
}

/**
 * A staff session signed at `signedAt` is valid while the account is active and its password
 * hasn't changed since. Looked up at most every 15 seconds per account (proxy.ts asks on every page).
 */
export async function staffSessionOk(name: string, signedAt: number) {
  g.__bbUserCache ||= new Map();
  const ck = `${await currentShop()}:${name}`;
  let c = g.__bbUserCache.get(ck);
  if (!c || Date.now() - c.at > CACHE_MS) {
    await seedFromEnv();
    const r = await q1<{ active: boolean; changed: string }>(`SELECT active, pw_changed_at AS changed FROM users WHERE name=$1`, [name]);
    c = { active: !!r?.active, changed: r ? new Date(r.changed).getTime() : Infinity, at: Date.now() };
    g.__bbUserCache.set(ck, c);
  }
  return c.active && signedAt >= c.changed;
}

/* ---------- Login and management ---------- */

export async function checkLogin(rawName: string, password: string) {
  await seedFromEnv();
  const name = String(rawName || "").trim().toLowerCase();
  if (!name || !password) return null;
  const u = await q1<{ name: string; pass_hash: string; active: boolean }>(`SELECT name, pass_hash, active FROM users WHERE name=$1`, [name]);
  if (!u || !u.active || !(await checkHash(password, u.pass_hash))) return null;
  await q(`UPDATE users SET last_login_at=now() WHERE name=$1`, [name]);
  return u.name;
}

/** For the owner's page only (/api/users is admin only): includes each readable password. */
export async function listUsers(): Promise<UserRow[]> {
  await seedFromEnv();
  const rows = await q<Omit<UserRow, "password"> & { pass_enc: string | null }>(
    `SELECT u.name, u.active, u.note, u.created_at, u.pw_changed_at, u.last_login_at, u.pass_enc,
       (SELECT count(*)::int FROM boards b WHERE b.owner=u.name) AS boards,
       (SELECT count(*)::int FROM players p WHERE p.owner=u.name) AS players
     FROM users u ORDER BY u.active DESC, u.name`,
  );
  return Promise.all(rows.map(async ({ pass_enc, ...r }) => ({ ...r, password: await unseal(pass_enc) })));
}

/** Accounts the owner can look at: every account, plus deleted ones that still have boards or players. */
export async function userNames(): Promise<string[]> {
  await seedFromEnv();
  const rows = await q<{ name: string }>(
    `SELECT name FROM users UNION SELECT owner FROM boards WHERE owner<>'admin' UNION SELECT owner FROM players WHERE owner<>'admin' ORDER BY name`,
  );
  return rows.map((r) => r.name);
}

/** New account. Without a password one is made up; it is returned so the owner can pass it on. */
export async function createUser(rawName: string, password?: string, note?: string) {
  await seedFromEnv();
  const name = checkName(rawName);
  const pass = password ? checkPassword(password) : randomPassword();
  if (await q1(`SELECT 1 FROM users WHERE name=$1`, [name])) throw new UserError(`มีบัญชี "${name}" อยู่แล้ว`);
  const plan = (await shopInfo(await currentShop()))?.plan;
  if (plan && Number.isFinite(plan.staff)) {
    const r = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM users`);
    if ((r?.n ?? 0) >= plan.staff) throw new UserError(`แพ็กเกจ ${plan.name} มีบัญชีสต๊าฟได้ ${plan.staff} บัญชี อัปเกรดแพ็กเกจเพื่อเพิ่ม`, 403);
  }
  await setDeleted(name, false);
  await q(`INSERT INTO users(name, pass_hash, pass_enc, note, pw_changed_at) VALUES ($1,$2,$3,$4,$5)`, [name, await hashPassword(pass), await seal(pass), note?.trim() || null, new Date().toISOString()]);
  await forget(name);
  return { name, password: pass };
}

/** Set a new password (the owner's reset, or the user's own change). Old sessions are logged out. */
export async function setPassword(name: string, password?: string) {
  const pass = password ? checkPassword(password) : randomPassword();
  // The app server's clock (not the database's): sessions are signed with the same clock.
  const r = await q(`UPDATE users SET pass_hash=$1, pass_enc=$4, pw_changed_at=$3 WHERE name=$2 RETURNING name`, [await hashPassword(pass), name, new Date().toISOString(), await seal(pass)]);
  if (!r.length) throw new UserError("ไม่พบบัญชีนี้", 404);
  await forget(name);
  return { name, password: pass };
}

export async function changeOwnPassword(name: string, current: string, next: string) {
  const u = await q1<{ pass_hash: string }>(`SELECT pass_hash FROM users WHERE name=$1`, [name]);
  if (!u) throw new UserError("ไม่พบบัญชีนี้", 404);
  if (!(await checkHash(String(current || ""), u.pass_hash))) throw new UserError("รหัสผ่านเดิมไม่ถูกต้อง");
  return setPassword(name, checkPassword(next));
}

export async function setActive(name: string, active: boolean) {
  const r = await q(`UPDATE users SET active=$1 WHERE name=$2 RETURNING name`, [active, name]);
  if (!r.length) throw new UserError("ไม่พบบัญชีนี้", 404);
  await forget(name);
}

/**
 * Delete an account: it can't sign in any more (its open sessions end within seconds). Its boards,
 * players, payments and log stay, under the same name, for the owner to look at ("ข้อมูล: <name>").
 * Making an account with the same name later gives that data back to it.
 */
export async function deleteUser(name: string) {
  const r = await q(`DELETE FROM users WHERE name=$1 RETURNING name`, [name]);
  if (!r.length) throw new UserError("ไม่พบบัญชีนี้", 404);
  await setDeleted(name, true);
  await forget(name);
}

export async function setNote(name: string, note: string) {
  await q(`UPDATE users SET note=$1 WHERE name=$2`, [String(note || "").trim().slice(0, 200) || null, name]);
}
