// Signed tokens with Web Crypto (works in proxy.ts and route handlers).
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
export type Session = { role: Role; name: string };

/**
 * Staff accounts from the STAFF_ACCOUNTS setting, "name:password,name:password" (set on the server only).
 * Staff can run boards (sell, record draws, players, reports) but not the poster tools.
 */
export function staffAccounts(): Map<string, string> {
  const m = new Map<string, string>();
  for (const part of (process.env.STAFF_ACCOUNTS || "").split(",")) {
    const i = part.indexOf(":");
    if (i > 0) m.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
  }
  return m;
}

export async function sessionToken(who: Session = { role: "admin", name: "admin" }): Promise<string> {
  return who.role === "admin" ? sign(`admin:${Date.now()}`) : sign(`staff:${who.name}:${Date.now()}`);
}

const MAX_AGE = 1000 * 60 * 60 * 24 * 30; // 30 days

/** Who the session cookie belongs to, or null when it is missing, forged or expired. */
export async function readSession(token: string | undefined): Promise<Session | null> {
  const v = await verify(token);
  if (!v) return null;
  let m = v.match(/^admin:(\d+)$/);
  if (m) return Date.now() - Number(m[1]) < MAX_AGE ? { role: "admin", name: "admin" } : null;
  m = v.match(/^staff:([a-z0-9_.-]+):(\d+)$/);
  // A staff member removed from STAFF_ACCOUNTS is logged out at once.
  if (m && Date.now() - Number(m[2]) < MAX_AGE && staffAccounts().has(m[1])) return { role: "staff", name: m[1] };
  return null;
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  return (await readSession(token)) !== null;
}

/** Paths only the owner (admin) may use: the poster tools and what feeds them. */
export const ADMIN_ONLY = [/^\/boards\/[^/]+\/poster/, /^\/api\/card-db\//, /^\/api\/boards\/[^/]+\/renumber/];

/** Read-only report link for a player: payload "p:<id>:<month|all>" */
export async function playerReportToken(playerId: number, month: string): Promise<string> {
  return sign(`p:${playerId}:${month}`);
}

export async function readPlayerReportToken(token: string): Promise<{ playerId: number; month: string } | null> {
  const v = await verify(token);
  if (!v) return null;
  const m = v.match(/^p:(\d+):(all|\d{4}-\d{2})$/);
  if (!m) return null;
  return { playerId: Number(m[1]), month: m[2] };
}
