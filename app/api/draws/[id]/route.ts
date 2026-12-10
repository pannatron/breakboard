import { handle, idParam } from "@/lib/api";
import { fillDraw, updateDrawResolution } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const body = await req.json();
    const id = await idParam(params);
    // { slotNo, number } = key in a pending (bought earlier) SP; otherwise change the player's choice.
    if (body.number != null) return { ok: true, ...(await fillDraw(id, { slotNo: Number(body.slotNo), number: Number(body.number), resolution: body.resolution })) };
    await updateDrawResolution(id, body.resolution, body.sellbackPct);
    return { ok: true };
  });
}
