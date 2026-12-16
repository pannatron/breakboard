import { notFound } from "next/navigation";
import { readPlayerReportToken } from "@/lib/auth";
import { promoText, type Board } from "@/lib/calc";
import { boardLedger, playerSummary } from "@/lib/data";
import { q1 } from "@/lib/db";
import { withShop } from "@/lib/shop";
import type { SlipInput } from "@/components/board/player-slip";
import { PlayerReport } from "@/components/player-report";

export const dynamic = "force-dynamic";

export default async function PublicPlayerReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await readPlayerReportToken(token);
  if (!t) notFound();
  // The link carries its shop: everything below reads that shop's data.
  return withShop(t.shop, () => Report({ t }));
}

async function Report({ t }: { t: { shop: number; playerId: number; month: string } }) {
  const data = await playerSummary(t.playerId, { month: t.month }).catch(() => null);
  if (!data) notFound();
  const label =
    t.month === "all"
      ? "ทั้งหมด"
      : new Date(`${t.month}-15T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });

  const boardIds = [...new Set(data.turns.map((x) => x.board_id as number))];
  // Each board's own summary, so the player can save it as a picture.
  const slips: Record<number, SlipInput> = {};
  await Promise.all(
    boardIds.map(async (id) => {
      const [b, ledger] = await Promise.all([
        q1<Board>(`SELECT * FROM boards WHERE id=$1`, [id]),
        boardLedger(id),
      ]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const me = ledger.players.find((p: any) => p.id === t.playerId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (b && me) slips[id] = { board: b, boardName: b.name, pricePerSp: b.price_per_sp, promo: promoText(b), buyback: b.buyback_amount, perRow: ledger.perRow, player: me as any };
    })
  ).catch(() => {});

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <PlayerReport data={data as any} periodLabel={label} slips={slips} />
      <p className="text-center text-xs text-muted">รายงานนี้สร้างจากระบบ Breakboard ของร้าน</p>
    </div>
  );
}
