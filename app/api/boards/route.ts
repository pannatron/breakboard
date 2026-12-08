import { handle } from "@/lib/api";
import { createBoard, listBoards, type BoardInput } from "@/lib/data";

export async function GET() {
  return handle(() => listBoards());
}

export async function POST(req: Request) {
  return handle(async () => {
    const body = (await req.json()) as BoardInput;
    const id = await createBoard(body);
    return { id };
  });
}
