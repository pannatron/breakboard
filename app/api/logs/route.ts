import { handle } from "@/lib/api";
import { listLogs } from "@/lib/data";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const n = (k: string) => (sp.get(k) ? Number(sp.get(k)) : undefined);
  return handle(() => listLogs({ boardId: n("board"), playerId: n("player"), limit: n("limit"), before: n("before") }));
}
