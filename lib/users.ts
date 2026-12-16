// Staff accounts kept in the database, managed by the owner on the "บัญชีผู้ใช้" page.
// Passwords are hashed with PBKDF2 (Web Crypto) and can't be read back: the owner resets one
// and sees the new password once. The owner (admin) still signs in with ADMIN_PASSWORD.
// Used by proxy.ts too, so it only depends on the database helper.
import { q, q1 } from "./db";

export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type UserRow = { name: string; active: boolean; note: string | null; created_at: string; pw_changed_at: string; last_login_at: string | null };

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
export function seedFromEnv() {
  g.__bbUsersSeeded ||= (async () => {
    for (const [name, pass] of envAccounts()) {
      if (!NAME_RE.test(name) || !pass || name === "admin") continue;
      const has = await q1(`SELECT 1 FROM users WHERE name=$1`, [name]);
      if (!has) await q(`INSERT INTO users(name, pass_hash, note, pw_changed_at) VALUES ($1,$2,'จาก STAFF_ACCOUNTS',$3) ON CONFLICT (name) DO NOTHING`, [name, await hashPassword(pass), new Date().toISOString()]);
    }
  })().catch((e) => {
    g.__bbUsersSeeded = undefined;
    throw e;
  });
  return g.__bbUsersSeeded;
}

/* ---------- Sessions: is this staff account still allowed in? ---------- */

const CACHE_MS = 15_000;

function forget(name?: string) {
  if (!g.__bbUserCache) return;
  if (name) g.__bbUserCache.delete(name);
  else g.__bbUserCache.clear();
}

/**
 * A staff session signed at `signedAt` is valid while the account is active and its password
 * hasn't changed since. Looked up at most every 15 seconds per account (proxy.ts asks on every page).
 */
export async function staffSessionOk(name: string, signedAt: number) {
  g.__bbUserCache ||= new Map();
  let c = g.__bbUserCache.get(name);
  if (!c || Date.now() - c.at > CACHE_MS) {
    await seedFromEnv();
    const r = await q1<{ active: boolean; changed: string }>(`SELECT active, pw_changed_at AS changed FROM users WHERE name=$1`, [name]);
    c = { active: !!r?.active, changed: r ? new Date(r.changed).getTime() : Infinity, at: Date.now() };
    g.__bbUserCache.set(name, c);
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

export async function listUsers(): Promise<UserRow[]> {
  await seedFromEnv();
  return q<UserRow>(`SELECT name, active, note, created_at, pw_changed_at, last_login_at FROM users ORDER BY active DESC, name`);
}

export async function userNames(): Promise<string[]> {
  await seedFromEnv();
  return (await q<{ name: string }>(`SELECT name FROM users ORDER BY name`)).map((r) => r.name);
}

/** New account. Without a password one is made up; it is returned so the owner can pass it on. */
export async function createUser(rawName: string, password?: string, note?: string) {
  await seedFromEnv();
  const name = checkName(rawName);
  const pass = password ? checkPassword(password) : randomPassword();
  if (await q1(`SELECT 1 FROM users WHERE name=$1`, [name])) throw new UserError(`มีบัญชี "${name}" อยู่แล้ว`);
  await q(`INSERT INTO users(name, pass_hash, note, pw_changed_at) VALUES ($1,$2,$3,$4)`, [name, await hashPassword(pass), note?.trim() || null, new Date().toISOString()]);
  forget(name);
  return { name, password: pass };
}

/** Set a new password (the owner's reset, or the user's own change). Old sessions are logged out. */
export async function setPassword(name: string, password?: string) {
  const pass = password ? checkPassword(password) : randomPassword();
  // The app server's clock (not the database's): sessions are signed with the same clock.
  const r = await q(`UPDATE users SET pass_hash=$1, pw_changed_at=$3 WHERE name=$2 RETURNING name`, [await hashPassword(pass), name, new Date().toISOString()]);
  if (!r.length) throw new UserError("ไม่พบบัญชีนี้", 404);
  forget(name);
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
  forget(name);
}

export async function setNote(name: string, note: string) {
  await q(`UPDATE users SET note=$1 WHERE name=$2`, [String(note || "").trim().slice(0, 200) || null, name]);
}
