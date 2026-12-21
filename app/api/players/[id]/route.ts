import { handle, idParam } from "@/lib/api";
import { AppError, assertOwnPlayer, playerSummary, renamePlayer } from "@/lib/data";
import { q } from "@/lib/db";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const boardId = sp.get("board") ? Number(sp.get("board")) : null;
    return playerSummary(await idParam(params), { month: sp.get("month"), boardId });
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = await idParam(params);
    await assertOwnPlayer(id);
    const { name, contact, note, merge, confirmAllBoards } = await req.json();
    if (name) {
      if (confirmAllBoards !== true) throw new AppError("กรุณารีเฟรชหน้าเว็บก่อนเปลี่ยนชื่อทุกกระดาน", 409);
      const r = await renamePlayer(id, name, { merge: !!merge });
      if ("conflict" in r || contact === undefined && note === undefined) return r;
    }
    await q(`UPDATE players SET name=COALESCE($1,name), contact=COALESCE($2,contact), note=COALESCE($3,note) WHERE id=$4`, [
      null,
      contact ?? null,
      note ?? null,
      id,
    ]);
    return { ok: true };
  });
}
