// Fetches a card picture from a trusted card-image host, for pictures the browser can't load
// across sites itself (and so saved PNGs can include them). Only the hosts below are allowed.
const HOSTS = new Set(["assets.tcgdex.net", "limitlesstcg.nyc3.cdn.digitaloceanspaces.com", "images.pokemontcg.io", "www.pokemon-card.com"]);
const MAX = 6 * 1024 * 1024;

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("u") || "";
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (u.protocol !== "https:" || !HOSTS.has(u.hostname)) return new Response("host not allowed", { status: 400 });
  const r = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r || !r.ok) return new Response("not found", { status: 404 });
  const type = r.headers.get("content-type") || "";
  if (!type.startsWith("image/")) return new Response("not an image", { status: 415 });
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX) return new Response("too large", { status: 413 });
  return new Response(buf, { headers: { "content-type": type, "cache-control": "private, max-age=604800" } });
}
