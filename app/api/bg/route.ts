import { bgImageData } from "@/lib/settings";

// Public: one of the shop's background photos (also shown on customer links). ?id=<photo id>
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "legacy";
  if (!/^[a-z0-9]+$/.test(id)) return new Response("bad id", { status: 400 });
  const data = await bgImageData(id);
  if (!data) return new Response("not found", { status: 404 });
  const m = data.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) return new Response("bad image", { status: 500 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "public, max-age=31536000, immutable" },
  });
}
