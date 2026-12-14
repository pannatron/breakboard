"use client";
// End-of-board summary for the shop, with each player's settlement and personal link.
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { baht, fmt, pct, perRow, resolutionLabel } from "@/lib/calc";
import { api, Badge, BalanceBadge, ErrorBox, Stat, thaiDate } from "@/components/ui";
import { summaryText } from "@/components/board/ledger-panel";
import { BoardSummaryButton, SlipButton } from "@/components/board/player-slip";
import type { BoardData } from "@/components/board/types";

export default function BoardReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<BoardData | null>(null);
  const [links, setLinks] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<BoardData>(`/api/boards/${id}`);
      setData(d);
      const ids = d.ledger.players.map((p) => p.id).join(",");
      if (ids) setLinks((await api<{ links: Record<number, string> }>(`/api/share?players=${ids}`)).links);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      prompt("คัดลอกข้อความนี้", text);
    }
  };

  if (error) return <ErrorBox error={error} />;
  if (!data) return <div className="text-sm text-muted">กำลังโหลด...</div>;
  const { board, stats, ledger, prizes, draws, turns } = data;
  const per = perRow(board);
  const live = draws.filter((d) => !d.voided);
  const nameByTurn = new Map(turns.map((t) => [t.id, t.player_name]));
  const hits = live
    .filter((d) => d.prize_id != null)
    .map((d) => ({ d, prize: prizes.find((p) => p.id === d.prize_id)! }))
    .sort((a, b) => b.prize.value - a.prize.value);
  const toCollect = ledger.players.filter((p) => p.owed > 0);
  const toPay = ledger.players.filter((p) => p.owed < 0);
  const collected = ledger.players.reduce((s, p) => s + Math.max(0, p.paid), 0);
  const remainingPrizes = stats.remainingPrizes;

  const shopText = [
    `สรุปกระดาน · ${board.name}`,
    `ขาย ${stats.soldSp}/${board.total_sp} SP · ยอดขาย ${fmt(stats.revenue)} (ส่วนลดโปร ${fmt(stats.discounts)})`,
    `ร้านคืนเงิน ${fmt(stats.payouts)} · การ์ดรางวัลออกไป ${fmt(stats.goodsOut)}`,
    `กำไร ${fmt(stats.pnl)} บาท`,
    `ลูกค้าค้างจ่าย ${fmt(toCollect.reduce((s, p) => s + p.owed, 0))} (${toCollect.length} คน)${toPay.length ? ` · ร้านต้องจ่ายคืน ${fmt(-toPay.reduce((s, p) => s + p.owed, 0))} (${toPay.length} คน)` : ""}`,
    "",
    "รางวัลที่ออก:",
    ...hits.map(({ d, prize }) => `${d.kind === "last_one" ? "LAST ONE" : `No.${prize.number}`} ${prize.name} → ${nameByTurn.get(d.turn_id)} (${resolutionLabel(true, d.resolution)})`),
  ].join("\n");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={`/boards/${board.id}`} className="text-xs text-muted hover:text-white">
          ← กลับไปหน้ากระดาน
        </Link>
        <div className="flex flex-wrap gap-2">
          <BoardSummaryButton
            className="btn-gold"
            input={{
              boardName: board.name,
              pricePerSp: board.price_per_sp,
              totalSp: board.total_sp,
              status: board.status,
              stats,
              players: ledger.players,
              hits: hits.map(({ d, prize }) => ({
                tag: d.kind === "last_one" ? "LAST ONE" : `No.${prize.number}`,
                prize: prize.name,
                value: prize.value,
                player: nameByTurn.get(d.turn_id) || "",
                how: `${resolutionLabel(true, d.resolution)}${d.payout ? ` ${fmt(d.payout)}` : ""}`,
              })),
            }}
          />
          <button className="btn-ghost" onClick={() => copy("shop", shopText)}>
            {copied === "shop" ? "คัดลอกแล้ว ✓" : "คัดลอกสรุปร้าน"}
          </button>
          <button className="btn-ghost" onClick={() => window.print()}>
            พิมพ์ / PDF
          </button>
        </div>
      </div>

      <div>
        <div className="text-xs text-muted">รายงานสรุปกระดาน · {thaiDate(board.created_at, false)} – {board.closed_at ? thaiDate(board.closed_at, false) : "ยังไม่ปิด"}</div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
          {board.name} {board.status === "closed" ? <Badge>ปิดแล้ว</Badge> : <Badge tone="gold">ยังเปิดอยู่</Badge>}
        </h1>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="ขายได้" value={`${stats.soldSp}/${board.total_sp} SP`} sub={stats.remainingSp ? `เหลือ ${stats.remainingSp} ซอง` : "ขายหมดกระดาน"} tone="gold" />
        <Stat label="ยอดขาย" value={baht(stats.revenue)} sub={`ราคาเต็ม ${baht(stats.listRevenue)} · โปร −${fmt(stats.discounts)}`} />
        <Stat label="ร้านคืนเงิน" value={baht(stats.payouts)} sub={`Buyback ${stats.resolutionCounts.missBuyback} · ขายคืน ${stats.resolutionCounts.hitSellback}`} />
        <Stat label="การ์ดรางวัลออกไป" value={baht(stats.goodsOut)} sub={`${stats.resolutionCounts.hitKeep} ใบ (มูลค่าตามโปสเตอร์)`} />
        <Stat label="กำไร" value={baht(stats.pnl)} tone={stats.pnl >= 0 ? "good" : "bad"} sub={`แผนตอนเปิด ${baht(stats.planPnl)} (${pct(stats.planMargin)})`} />
        <Stat
          label="ลูกค้าค้างจ่ายรวม"
          value={baht(toCollect.reduce((s, p) => s + p.owed, 0))}
          tone={toCollect.length ? "gold" : "good"}
          sub={`รับแล้ว ${baht(collected)}${toPay.length ? ` · ร้านต้องจ่ายคืน ${fmt(-toPay.reduce((s, p) => s + p.owed, 0))}` : ""}`}
        />
      </div>

      <section className="card overflow-x-auto p-4">
        <h2 className="mb-1 font-semibold">ยอดรายคน</h2>
        <p className="mb-3 text-xs text-muted">กด "รูปสรุป" เพื่อได้รูปยอดของแต่ละคนไว้ส่งใน LINE หรือส่ง "ลิงก์ส่วนตัว" ให้เปิดดูได้โดยไม่ต้องล็อกอิน เห็นเฉพาะข้อมูลของตัวเอง</p>
        <table className="data stack">
          <thead>
            <tr>
              <th>ผู้เล่น</th>
              <th className="text-right">ซอง</th>
              <th className="text-right">ค่าจุ่ม</th>
              <th className="text-right">ร้านคืน</th>
              <th className="text-right">ชำระแล้ว</th>
              <th className="text-right">สถานะยอด</th>
              <th className="no-print"></th>
            </tr>
          </thead>
          <tbody>
            {ledger.players.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/players/${p.id}`} className="font-medium hover:text-gold">
                    {p.name}
                  </Link>
                  <div className="num text-xs text-muted">เลข {p.numbers.map((n) => n.number).join(", ")}</div>
                  {p.hits.length > 0 && <div className="text-xs text-hit">โดน {p.hits.map((h) => h.prize_name).join(", ")}</div>}
                </td>
                <td className="num text-right">{p.sp}</td>
                <td className="num text-right">{fmt(p.charges)}</td>
                <td className="num text-right text-good">{p.payouts ? `−${fmt(p.payouts)}` : "-"}</td>
                <td className="num text-right">{p.paid ? fmt(p.paid) : "-"}</td>
                <td className="text-right">
                  <BalanceBadge owed={p.owed} size="sm" />
                </td>
                <td className="no-print">
                  <div className="flex flex-wrap justify-end gap-1">
                    <SlipButton
                      className="btn-gold px-2 py-1 text-xs"
                      label="🖼 รูปสรุป"
                      input={{ boardName: board.name, pricePerSp: board.price_per_sp, buyback: board.buyback_amount, perRow: per, player: p }}
                    />
                    <button className="btn-ghost px-2 py-1 text-xs" onClick={() => copy(`s${p.id}`, summaryText(board.name, p, per, board.buyback_amount))}>
                      {copied === `s${p.id}` ? "✓" : "คัดลอกสรุป"}
                    </button>
                    <button
                      className="btn-gold px-2 py-1 text-xs"
                      disabled={!links[p.id]}
                      onClick={() => copy(`l${p.id}`, `${summaryText(board.name, p, per, board.buyback_amount)}\n\nดูรายละเอียด: ${links[p.id]}`)}
                    >
                      {copied === `l${p.id}` ? "คัดลอกแล้ว ✓" : "คัดลอกสรุป + ลิงก์"}
                    </button>
                    {links[p.id] && (
                      <a className="btn-ghost px-2 py-1 text-xs" href={links[p.id]} target="_blank" rel="noreferrer">
                        เปิดลิงก์
                      </a>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!ledger.players.length && <p className="py-4 text-center text-sm text-muted">ยังไม่มีผู้เล่น</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">รางวัลที่ออก ({hits.length})</h2>
          <div className="space-y-1 text-sm">
            {hits.map(({ d, prize }) => (
              <div key={d.id} className="flex justify-between gap-2">
                <span>
                  <span className="num mr-1.5 text-gold">{d.kind === "last_one" ? "LAST" : `No.${prize.number}`}</span>
                  {prize.name} → <b>{nameByTurn.get(d.turn_id)}</b>
                </span>
                <span className="num text-muted">
                  {fmt(prize.value)} · {resolutionLabel(true, d.resolution)}
                  {d.payout ? ` ${fmt(d.payout)}` : ""}
                </span>
              </div>
            ))}
            {!hits.length && <p className="text-muted">ยังไม่มีรางวัลออก</p>}
          </div>
        </section>
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">รางวัลที่ยังไม่ออก ({remainingPrizes.length})</h2>
          <div className="space-y-1 text-sm">
            {remainingPrizes.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>
                  <span className="num mr-1.5 text-gold">No.{p.number}</span>
                  {p.name}
                </span>
                <span className="num text-muted">{fmt(p.value)}</span>
              </div>
            ))}
            {stats.lastOne && !stats.lastOneGiven && (
              <div className="flex justify-between">
                <span>
                  <span className="mr-1.5 text-gold">LAST</span>
                  {stats.lastOne.name}
                </span>
                <span className="num text-muted">{fmt(stats.lastOne.value)}</span>
              </div>
            )}
            {!remainingPrizes.length && <p className="text-muted">ออกครบทุกใบแล้ว</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
