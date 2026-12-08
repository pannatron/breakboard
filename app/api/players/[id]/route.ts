import { handle, idParam } from "@/lib/api";
import { playerSummary } from "@/lib/data";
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
    const { name, contact, note } = await req.json();
    await q(`UPDATE players SET name=COALESCE($1,name), contact=COALESCE($2,contact), note=COALESCE($3,note) WHERE id=$4`, [
      name || null,
      contact ?? null,
      note ?? null,
      id,
    ]);
    return { ok: true };
  });
}
