import { handle } from "@/lib/api";
import { playerReportToken } from "@/lib/auth";
import { assertOwnPlayer } from "@/lib/data";
import { currentShop } from "@/lib/shop";

function origin(req: Request) {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

/** Personal read-only report links. ?player=1 or ?players=1,2,3 */
export async function GET(req: Request) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const month = sp.get("month") || "all";
    const base = origin(req);
    const shop = await currentShop();
    if (sp.get("players")) {
      const ids = sp.get("players")!.split(",").map(Number).filter(Boolean);
      const links: Record<number, string> = {};
      for (const id of ids) {
        await assertOwnPlayer(id);
        links[id] = `${base}/r/${await playerReportToken(id, month, shop)}`;
      }
      return { links };
    }
    await assertOwnPlayer(Number(sp.get("player")));
    const token = await playerReportToken(Number(sp.get("player")), month, shop);
    return { url: `${base}/r/${token}` };
  });
}
