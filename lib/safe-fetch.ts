// Download one picture from any public https site, safely: private and local addresses are
// refused, at most 3 redirects (each checked), only image types (no SVG), and at most 8 MB.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX = 8 * 1024 * 1024;

function privateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
    return false;
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function safe(u: URL) {
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  return addrs.length > 0 && addrs.every((a) => !privateIp(a.address));
}

export type Fetched = { ok: true; buf: ArrayBuffer; type: string } | { ok: false; status: number; error: string };

export async function safeFetchImage(raw: string, timeoutMs = 15000): Promise<Fetched> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, status: 400, error: "bad url" };
  }
  for (let hop = 0; hop < 4; hop++) {
    if (!(await safe(u))) return { ok: false, status: 400, error: "address not allowed" };
    const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { accept: "image/*" } }).catch(() => null);
    if (!r) return { ok: false, status: 404, error: "not found" };
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      u = new URL(r.headers.get("location")!, u);
      continue;
    }
    if (!r.ok) return { ok: false, status: 404, error: "not found" };
    const type = r.headers.get("content-type") || "";
    if (!type.startsWith("image/") || type.includes("svg")) return { ok: false, status: 415, error: "not an image" };
    if (Number(r.headers.get("content-length") || 0) > MAX) return { ok: false, status: 413, error: "too large" };
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX) return { ok: false, status: 413, error: "too large" };
    return { ok: true, buf, type };
  }
  return { ok: false, status: 400, error: "too many redirects" };
}
