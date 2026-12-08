import { handle, idParam } from "@/lib/api";
import { updatePrize } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await updatePrize(await idParam(params), await req.json());
    return { ok: true };
  });
}
