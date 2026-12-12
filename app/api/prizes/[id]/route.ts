import { handle, idParam } from "@/lib/api";
import { deletePrize, updatePrize } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await updatePrize(await idParam(params), await req.json());
    return { ok: true };
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await deletePrize(await idParam(params));
    return { ok: true };
  });
}
