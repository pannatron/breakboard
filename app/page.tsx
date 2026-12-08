"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { baht, currentMonth, pct, type Board, type BoardStats } from "@/lib/calc";
import { api, Empty, ErrorBox, HeatTag, RiskBadge, Stat, thaiDate } from "@/components/ui";

type Item = { board: Board; stats: BoardStats };
type Month = { totals: { revenue: number; pnl: number; sp: number; players: number; payouts: number; goods: number } };

export default function Dashboard() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [month, setMonth] = useState<Month | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cfg, setCfg] = useState<{ ai: string | null; db: string; auth: boolean } | null>(null);

  useEffect(() => {
    api<Item[]>("/api/boards").then(setItems).catch((e) => setError(e.message));
    api<Month>(`/api/reports?month=${currentMonth()}`).then(setMonth).catch(() => {});
    api<typeof cfg>("/api/config").then(setCfg).catch(() => {});
  }, []);

  const open = items?.filter((i) => i.board.status === "open") || [];
  const closed = items?.filter((i) => i.board.status !== "open") || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">กระดาน</h1>
          <p className="text-sm text-muted">เลือกกระดานเพื่อบันทึกการจุ่ม หรือสร้างกระดานใหม่จากโปสเตอร์</p>
        </div>
        <Link href="/boards/new" className="btn-gold">
          + สร้างกระดาน
        </Link>
      </div>

      {cfg && (!cfg.auth || !cfg.ai || cfg.db === "pglite") && (
        <div className="card space-y-1 px-4 py-3 text-xs text-muted">
          {cfg.db === "pglite" && <div>• ตอนนี้ใช้ฐานข้อมูลในเครื่อง (PGlite ที่ .data/pglite) ขึ้น Vercel แล้วให้ต่อ Neon ผ่าน DATABASE_URL</div>}
          {!cfg.auth && <div>• ยังไม่ได้ตั้ง ADMIN_PASSWORD ใครเปิดลิงก์ก็เข้าได้ ต้องตั้งก่อน deploy</div>}
          {!cfg.ai && <div>• ยังไม่ได้ใส่ GEMINI_API_KEY ระบบจะอ่านรูปโปสเตอร์ไม่ได้ (โหมดตารางกับกรอกเองยังใช้ได้)</div>}
        </div>
      )}

      {month && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="ยอดขายเดือนนี้" value={baht(month.totals.revenue)} sub={`${month.totals.sp} SP · ${month.totals.players} ผู้เล่น`} tone="gold" />
          <Stat label="จ่ายคืน (Buyback + ขายคืน)" value={baht(month.totals.payouts)} />
          <Stat label="มูลค่าการ์ดที่ออกไป" value={baht(month.totals.goods)} />
          <Stat label="กำไรเดือนนี้" value={baht(month.totals.pnl)} tone={month.totals.pnl >= 0 ? "good" : "bad"} />
        </div>
      )}

      <ErrorBox error={error} />
      {items && !items.length && (
        <Empty>
          ยังไม่มีกระดาน · <Link href="/boards/new" className="text-gold underline">สร้างกระดานแรก</Link> จากรูปโปสเตอร์ ตาราง หรือกรอกเอง
        </Empty>
      )}

      {open.length > 0 && (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {open.map((i) => (
            <BoardCard key={i.board.id} item={i} />
          ))}
        </section>
      )}
      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted">ปิดแล้ว</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {closed.map((i) => (
              <BoardCard key={i.board.id} item={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function BoardCard({ item: { board, stats } }: { item: Item }) {
  const progress = stats.soldSp / board.total_sp;
  return (
    <Link href={`/boards/${board.id}`} className="card block p-4 transition hover:border-gold/60">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{board.name}</div>
          <div className="text-xs text-muted">
            {baht(board.price_per_sp)}/SP · เริ่ม {thaiDate(board.created_at, false)}
          </div>
        </div>
        {board.status === "open" ? <RiskBadge risk={stats.risk} /> : <span className="text-xs text-muted">ปิดแล้ว</span>}
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-panel2">
        <div className="h-full bg-gold" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="num mt-1 flex justify-between text-xs text-muted">
        <span>
          ขายแล้ว {stats.soldSp}/{board.total_sp} SP
        </span>
        <span>
          รางวัลเหลือ {stats.remainingPrizes.length} ใบ ({baht(stats.remainingPrizeValue)})
        </span>
      </div>
      <div className="num mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <div className="text-xs text-muted">กำไรตอนนี้</div>
          <div className={stats.pnl >= 0 ? "text-good" : "text-hit"}>{baht(stats.pnl)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">คาดการณ์เมื่อขายหมด</div>
          <div className={stats.projectedPnl >= 0 ? "text-good" : "text-hit"}>
            {baht(stats.projectedPnl)} <span className="text-xs text-muted">({pct(stats.projectedMargin)})</span>
          </div>
        </div>
      </div>
      {board.status === "open" && (
        <div className="mt-2">
          <HeatTag heat={stats.heat} />
        </div>
      )}
    </Link>
  );
}
