import { cardPhotoData } from "@/lib/data";

// One card photo as an image. Photos never change once added, so browsers can keep them.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("bad id", { status: 400 });
  const data = await cardPhotoData(id);
  const m = data?.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) return new Response("not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "private, max-age=31536000, immutable" },
  });
}
