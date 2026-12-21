import { handle, idParam } from "@/lib/api";
import { reassignDraw } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => reassignDraw(await idParam(params), await req.json()));
}
