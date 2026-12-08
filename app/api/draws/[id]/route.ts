import { handle, idParam } from "@/lib/api";
import { updateDrawResolution } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { resolution, sellbackPct } = await req.json();
    await updateDrawResolution(await idParam(params), resolution, sellbackPct);
    return { ok: true };
  });
}
