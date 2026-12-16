"use client";
// Which numbers are still in the board, which prizes are still waiting, who took what.
import { useMemo, useState } from "react";
import { fmt, perRow, slotLabel } from "@/lib/calc";
import type { BoardData } from "./types";

export function NumbersReport({ data }: { data: BoardData }) {
  const { board, prizes, draws, turns } = data;
  const per = perRow(board);
  const [copied, setCopied] = useState(false);
  const live = draws.filter((d) => !d.voided && d.kind === "draw" && d.number != null);
  const byNumber = useMemo(() => new Map(live.map((d) => [d.number!, d])), [live]);
  const nameByTurn = useMemo(() => new Map(turns.map((t) => [t.id, t.player_name])), [turns]);
  // Several cards on one number (a prize group) show together.
  const prizeByNumber = new Map<number, { name: string; value: number }>();
  for (const p of prizes.filter((x) => !x.is_last_one && x.number != null)) {
    const g = prizeByNumber.get(p.number!);
    prizeByNumber.set(p.number!, g ? { name: `${g.name} + ${p.name}`, value: g.value + p.value } : { name: p.name, value: p.value });
  }
  const numbers = Array.from({ length: board.total_sp }, (_, i) => i + 1);
  const remaining = numbers.filter((n) => !byNumber.has(n));
  const remainingPrizes = prizes.filter((p) => !p.is_last_one && !byNumber.has(p.number!)).sort((a, b) => a.number! - b.number!);
  const openedSlots = new Set(live.map((d) => d.slot_no));
  const closedSlots = numbers.filter((s) => !openedSlots.has(s));

  const text = [
    `${board.name}`,
    `เหลือ ${remaining.length}/${board.total_sp} ซอง`,
    `รางวัลที่ยังไม่ออก (${remainingPrizes.length}): ${remainingPrizes.map((p) => `No.${p.number} ${p.name}`).join(", ") || "-"}`,
  ].join("\n");

  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">เลขที่ยังไม่ออก</h2>
          <p className="num text-xs text-muted">
            ยังไม่ออก {remaining.length} เลข · ออกแล้ว {byNumber.size} · รางวัลเหลือ {remainingPrizes.length} ใบ · ซองที่ยังไม่เปิด {closedSlots.length}
          </p>
        </div>
        <button
          className="btn-ghost text-xs"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "คัดลอกแล้ว ✓" : "คัดลอกรางวัลที่เหลือ (ไว้แจ้งในไลฟ์)"}
        </button>
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${board.total_sp > 100 ? 20 : 10}, minmax(0,1fr))` }}>
        {numbers.map((n) => {
          const d = byNumber.get(n);
          const prize = prizeByNumber.get(n);
          return (
            <div
              key={n}
              title={d ? `${slotLabel(d.slot_no, per)} · ${nameByTurn.get(d.turn_id) || ""}${prize ? ` · ${prize.name}` : ""}` : prize ? `${prize.name} ${fmt(prize.value)}` : "ยังไม่ออก"}
              className={`num grid h-8 place-items-center rounded-md border text-xs ${
                d ? (prize ? "border-hit/40 bg-hit/10 text-hit/60 line-through" : "border-transparent text-muted/40 line-through") : prize ? "border-gold bg-gold font-bold text-ink" : "border-line"
              }`}
            >
              {n}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
        <span>
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-gold align-middle" />
          รางวัลที่ยังไม่ออก
        </span>
        <span>
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-line align-middle" />
          ยังไม่ออก
        </span>
        <span>ขีดฆ่า = ออกแล้ว (ชี้ดูว่าใครได้)</span>
      </div>
    </section>
  );
}
