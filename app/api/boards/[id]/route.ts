import { handle, idParam } from "@/lib/api";
import { boardLedger, deleteBoard, loadBoard, updateBoardSettings } from "@/lib/data";

const full = async (id: number) => ({ ...(await loadBoard(id)), ledger: await boardLedger(id) });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => full(await idParam(params)));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = await idParam(params);
    await updateBoardSettings(id, await req.json());
    return full(id);
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await deleteBoard(await idParam(params));
    return { ok: true };
  });
}
