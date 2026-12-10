import { handle, idParam } from "@/lib/api";
import { boardLedger, createTurn, loadBoard, playerSummary } from "@/lib/data";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const boardId = await idParam(params);
    const body = await req.json();
    const result = await createTurn({ ...body, boardId });
    const [board, ledger, onBoard] = await Promise.all([
      loadBoard(boardId),
      boardLedger(boardId),
      playerSummary(result.playerId, { boardId }),
    ]);
    return { ...result, board: { ...board, ledger }, playerOnBoard: onBoard };
  });
}
