import { handle, idParam } from "@/lib/api";
import { boardLedger, loadBoard, setDiscount } from "@/lib/data";

// Set a player's extra discount on this board: { playerId, amount } (0 removes it).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const boardId = await idParam(params);
    const b = await req.json();
    await setDiscount(boardId, Number(b.playerId), Number(b.amount));
    const [board, ledger] = await Promise.all([loadBoard(boardId), boardLedger(boardId)]);
    return { board: { ...board, ledger } };
  });
}
