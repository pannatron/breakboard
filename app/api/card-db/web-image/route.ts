// Fetch one picture the shop picked from a web image search, so it can be resized and saved.
// Any public https host is allowed; lib/safe-fetch.ts refuses private addresses and non-images.
import { safeFetchImage } from "@/lib/safe-fetch";

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get("u") || "";
  const r = await safeFetchImage(u);
  if (!r.ok) return new Response(r.error, { status: r.status });
  return new Response(r.buf, { headers: { "content-type": r.type, "cache-control": "private, max-age=86400" } });
}
