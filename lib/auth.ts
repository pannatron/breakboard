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

export async function sessionToken(): Promise<string> {
  return sign(`admin:${Date.now()}`);
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  const v = await verify(token);
  if (!v || !v.startsWith("admin:")) return false;
  const ts = Number(v.slice(6));
  return Date.now() - ts < 1000 * 60 * 60 * 24 * 30; // 30 days
}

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
