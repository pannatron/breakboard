// Signed tokens with Web Crypto (works in proxy.ts and route handlers).
import { staffSessionOk } from "./users";
import { shopInfo } from "./platform";
import { withShop } from "./shop";
import type { PlanId } from "./plans";

export const SESSION_COOKIE = "bb_session";

function secret(): string {
  return process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "breakboard-dev-secret";
}

export function authEnabled(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD);
}

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): string {
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}

export async function sign(payload: string): Promise<string> {
  const body = b64url(new TextEncoder().encode(payload));
  return `${body}.${await hmac(body)}`;
}

export async function verify(token: string | undefined | null): Promise<string | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = await hmac(body);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    return fromB64url(body);
  } catch {
    return null;
  }
}

export type Role = "admin" | "staff";
/** Who is signed in: the owner ("admin") or a staff account of a shop (see lib/shop.ts). */
export type Session = { role: Role; name: string; shop: number };
export type SessionInfo = Session & { plan: PlanId; shopName: string };

/**
 * Cookie payloads: shop 1 keeps the original "admin:<time>" and "staff:<name>:<time>" (so nobody
 * is signed out by this change); other shops use "own:<shop>:<time>" and "stf:<shop>:<name>:<time>".
 */
export async function sessionToken(who: Session = { role: "admin", name: "admin", shop: 1 }): Promise<string> {
  const now = Date.now();
  if (who.shop === 1) return who.role === "admin" ? sign(`admin:${now}`) : sign(`staff:${who.name}:${now}`);
  return who.role === "admin" ? sign(`own:${who.shop}:${now}`) : sign(`stf:${who.shop}:${who.name}:${now}`);
}

const MAX_AGE = 1000 * 60 * 60 * 24 * 30; // 30 days

function parse(v: string): (Session & { at: number }) | null {
  let m = v.match(/^admin:(\d+)$/);
  if (m) return { role: "admin", name: "admin", shop: 1, at: Number(m[1]) };
  m = v.match(/^staff:([a-z0-9_.-]+):(\d+)$/);
  if (m) return { role: "staff", name: m[1], shop: 1, at: Number(m[2]) };
  m = v.match(/^own:(\d+):(\d+)$/);
  if (m) return { role: "admin", name: "admin", shop: Number(m[1]), at: Number(m[2]) };
  m = v.match(/^stf:(\d+):([a-z0-9_.-]+):(\d+)$/);
  if (m) return { role: "staff", name: m[2], shop: Number(m[1]), at: Number(m[3]) };
  return null;
}

/** Who the session cookie belongs to, or null when it is missing, forged, expired, or its shop is suspended. */
export async function readSession(token: string | undefined): Promise<SessionInfo | null> {
  const v = await verify(token);
  if (!v) return null;
  const s = parse(v);
  if (!s || Date.now() - s.at >= MAX_AGE) return null;
  const shop = await shopInfo(s.shop).catch(() => null);
  if (!shop || shop.status !== "active") return null;
  // A staff account that was closed, or whose password was changed since, is logged out (see lib/users.ts).
  if (s.role === "staff" && !(await withShop(s.shop, () => staffSessionOk(s.name, s.at)).catch(() => false))) return null;
  return { role: s.role, name: s.name, shop: s.shop, plan: shop.plan.id, shopName: shop.name };
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  return (await readSession(token)) !== null;
}

/** The platform owner: whoever runs shop 1 (signs in with ADMIN_PASSWORD). */
export const isPlatformAdmin = (who: Session | null) => !!who && who.role === "admin" && who.shop === 1;

/** Paths only the owner (admin) may use: the poster tools and what feeds them. */
export const ADMIN_ONLY = [/^\/boards\/[^/]+\/poster/, /^\/api\/card-db\//, /^\/api\/boards\/[^/]+\/renumber/, /^\/users/, /^\/api\/users/, /^\/platform/, /^\/api\/platform/];

/** Read-only report link for a player: payload "p:<id>:<month|all>" (shop 1) or "p:<shop>:<id>:<month|all>". */
export async function playerReportToken(playerId: number, month: string, shop = 1): Promise<string> {
  return sign(shop === 1 ? `p:${playerId}:${month}` : `p:${shop}:${playerId}:${month}`);
}

export async function readPlayerReportToken(token: string): Promise<{ shop: number; playerId: number; month: string } | null> {
  const v = await verify(token);
  if (!v) return null;
  let m = v.match(/^p:(\d+):(all|\d{4}-\d{2})$/);
  if (m) return { shop: 1, playerId: Number(m[1]), month: m[2] };
  m = v.match(/^p:(\d+):(\d+):(all|\d{4}-\d{2})$/);
  if (m) return { shop: Number(m[1]), playerId: Number(m[2]), month: m[3] };
  return null;
}
