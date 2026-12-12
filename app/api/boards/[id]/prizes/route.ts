import { handle, idParam } from "@/lib/api";
import { addPrize } from "@/lib/data";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await addPrize(await idParam(params), await req.json());
    return { ok: true };
  });
}
