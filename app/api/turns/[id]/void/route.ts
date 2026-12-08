import { handle, idParam } from "@/lib/api";
import { voidTurn } from "@/lib/data";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { reason } = await req.json().catch(() => ({}));
    await voidTurn(await idParam(params), reason);
    return { ok: true };
  });
}
