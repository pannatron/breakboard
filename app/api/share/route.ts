import { handle } from "@/lib/api";
import { playerReportToken } from "@/lib/auth";

export async function GET(req: Request) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const playerId = Number(sp.get("player"));
    const month = sp.get("month") || "all";
    const token = await playerReportToken(playerId, month);
    return { url: `${new URL(req.url).origin}/r/${token}` };
  });
}
