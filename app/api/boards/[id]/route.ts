import { handle, idParam } from "@/lib/api";
import { loadBoard, updateBoardSettings } from "@/lib/data";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => loadBoard(await idParam(params)));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = await idParam(params);
    await updateBoardSettings(id, await req.json());
    return loadBoard(id);
  });
}
