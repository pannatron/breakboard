import { getSetting } from "@/lib/settings";

// Public: the shop's background photo (also shown on customer links).
export async function GET() {
  const data = await getSetting("bg_image");
  if (!data) return new Response("not found", { status: 404 });
  const m = data.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) return new Response("bad image", { status: 500 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "public, max-age=31536000, immutable" },
  });
}
