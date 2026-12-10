import { handle, idParam } from "@/lib/api";
import { voidPayment } from "@/lib/data";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await voidPayment(await idParam(params));
    return { ok: true };
  });
}
