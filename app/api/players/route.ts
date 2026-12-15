import { handle } from "@/lib/api";
import { listPlayers } from "@/lib/data";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const board = Number(sp.get("board")) || null;
  return handle(() => listPlayers(sp.get("q") || undefined, { boardId: board }));
}
