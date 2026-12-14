// Fetch one picture the shop picked from a web image search, so it can be resized and saved.
// Any public https host is allowed here, so the server refuses private and local addresses,
// follows at most 3 redirects (checking each), and only returns images up to 8 MB.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX = 8 * 1024 * 1024;

function privateIp(ip: string) {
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

export async function GET(req: Request) {
  let u: URL;
  try {
    u = new URL(new URL(req.url).searchParams.get("u") || "");
  } catch {
    return new Response("bad url", { status: 400 });
  }
  for (let hop = 0; hop < 4; hop++) {
    if (!(await safe(u))) return new Response("address not allowed", { status: 400 });
    const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { accept: "image/*" } }).catch(() => null);
    if (!r) return new Response("not found", { status: 404 });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      u = new URL(r.headers.get("location")!, u);
      continue;
    }
    if (!r.ok) return new Response("not found", { status: 404 });
    const type = r.headers.get("content-type") || "";
    if (!type.startsWith("image/") || type.includes("svg")) return new Response("not an image", { status: 415 });
    const len = Number(r.headers.get("content-length") || 0);
    if (len > MAX) return new Response("too large", { status: 413 });
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX) return new Response("too large", { status: 413 });
    return new Response(buf, { headers: { "content-type": type, "cache-control": "private, max-age=86400" } });
  }
  return new Response("too many redirects", { status: 400 });
}
