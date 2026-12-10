import { handle } from "@/lib/api";
import { addPayment } from "@/lib/data";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await req.json();
    const id = await addPayment({ playerId: Number(b.playerId), boardId: b.boardId ? Number(b.boardId) : null, amount: Number(b.amount), method: b.method, note: b.note });
    return { id };
  });
}
