import { handle } from "@/lib/api";
import { listPlayers } from "@/lib/data";

export async function GET(req: Request) {
  const search = new URL(req.url).searchParams.get("q") || undefined;
  return handle(() => listPlayers(search));
}
