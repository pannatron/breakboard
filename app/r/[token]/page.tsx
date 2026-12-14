import { notFound } from "next/navigation";
import { readPlayerReportToken } from "@/lib/auth";
import { fromSlot, perRow } from "@/lib/calc";
import { boardLedger, loadBoard, playerSummary } from "@/lib/data";
import { q1 } from "@/lib/db";
import type { SlipInput } from "@/components/board/player-slip";
import { PlayerReport } from "@/components/player-report";
import { LiveBoardStatus, type LiveBoard } from "@/components/live-board-status";

export const dynamic = "force-dynamic";

export default async function PublicPlayerReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await readPlayerReportToken(token);
  if (!t) notFound();
  const data = await playerSummary(t.playerId, { month: t.month }).catch(() => null);
  if (!data) notFound();
  const label =
    t.month === "all"
      ? "ทั้งหมด"
      : new Date(`${t.month}-15T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });

  // Boards this player joined that are still open: live, honest status.
  const boardIds = [...new Set(data.turns.map((x) => x.board_id as number))];
  const live: LiveBoard[] = [];
  for (const id of boardIds) {
    const b = await loadBoard(id).catch(() => null);
    if (!b || b.board.status !== "open") continue;
    const per = perRow(b.board);
    const opened = new Set(b.draws.filter((d) => !d.voided && d.kind === "draw").map((d) => d.slot_no));
    // Three random envelopes nobody has taken yet (new draw on every page load).
    const pool: number[] = [];
    for (let s = 1; s <= b.board.total_sp; s++) if (!opened.has(s)) pool.push(s);
    const picks: { row: number; env: number }[] = [];
    while (picks.length < 3 && pool.length) picks.push(fromSlot(pool.splice(Math.floor(Math.random() * pool.length), 1)[0], per));
    live.push({
      id,
      name: b.board.name,
      total: b.board.total_sp,
      remainingSp: b.stats.remainingSp,
      perRow: per,
      prizes: [
        ...b.stats.remainingPrizes.map((p) => ({ number: p.number, name: p.name, value: p.value, isLastOne: false })),
        ...(b.stats.lastOne && !b.stats.lastOneGiven ? [{ number: null, name: b.stats.lastOne.name, value: b.stats.lastOne.value, isLastOne: true }] : []),
      ],
      hitChance: b.stats.hitChanceNext,
      bigChance: b.stats.bigChanceNext,
      bigThreshold: b.stats.bigThreshold,
      picks,
    });
  }
  // Each board's own summary, so the player can save it as a picture.
  const slips: Record<number, SlipInput> = {};
  await Promise.all(
    boardIds.map(async (id) => {
      const [b, ledger] = await Promise.all([
        q1<{ name: string; price_per_sp: number; buyback_amount: number }>(`SELECT name, price_per_sp, buyback_amount FROM boards WHERE id=$1`, [id]),
        boardLedger(id),
      ]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const me = ledger.players.find((p: any) => p.id === t.playerId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (b && me) slips[id] = { boardName: b.name, pricePerSp: b.price_per_sp, buyback: b.buyback_amount, perRow: ledger.perRow, player: me as any };
    })
  ).catch(() => {});
  const updatedAt = new Date().toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <PlayerReport data={data as any} periodLabel={label} slips={slips} />
      <LiveBoardStatus boards={live} updatedAt={updatedAt} />
      <p className="text-center text-xs text-muted">รายงานนี้สร้างจากระบบ Breakboard ของร้าน</p>
    </div>
  );
}
