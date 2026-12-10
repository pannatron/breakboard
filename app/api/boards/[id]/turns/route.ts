import { handle, idParam } from "@/lib/api";
import { boardLedger, createTurn, loadBoard } from "@/lib/data";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const boardId = await idParam(params);
    const body = await req.json();
    const result = await createTurn({ ...body, boardId });
    const [board, ledger] = await Promise.all([loadBoard(boardId), boardLedger(boardId)]);
    return { ...result, board: { ...board, ledger } };
  });
}
