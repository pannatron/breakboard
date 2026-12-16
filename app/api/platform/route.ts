// The platform owner's list of shops (shop 1's owner only: see proxy.ts).
import { handle } from "@/lib/api";
import { listShops } from "@/lib/platform";
import { PLANS } from "@/lib/plans";

export async function GET() {
  return handle(async () => ({
    shops: await listShops(),
    plans: Object.values(PLANS).map((p) => ({ ...p, boards: Number.isFinite(p.boards) ? p.boards : null, staff: Number.isFinite(p.staff) ? p.staff : null })),
  }));
}
