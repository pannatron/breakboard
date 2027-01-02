import { handle, idParam } from "@/lib/api";
import { q1 } from "@/lib/db";
import { boardLedger, fillDraw, loadBoard, updateDrawResolution } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const body = await req.json();
    const id = await idParam(params);
    // { slotNo, number? } = key in a pending (bought earlier) SP; otherwise change the player's choice.
    if (body.blankMiss === true || body.number != null || body.slotNo != null) {
      const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
      const res = await fillDraw(id, { blankMiss: body.blankMiss === true, slotNo: num(body.slotNo), number: num(body.number), resolution: body.resolution });
      const d = await q1(`SELECT board_id FROM draws WHERE id=$1`, [id]);
      const [board, ledger] = await Promise.all([loadBoard(d!.board_id), boardLedger(d!.board_id)]);
      return { ok: true, ...res, board: { ...board, ledger } };
    }
    await updateDrawResolution(id, body.resolution, body.sellbackPct);
    return { ok: true };
  });
}
