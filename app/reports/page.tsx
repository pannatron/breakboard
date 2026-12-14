"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { baht, currentMonth, fmt } from "@/lib/calc";
import { api, Empty, MonthPicker, Stat, thaiDate } from "@/components/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Report = {
  month: string;
  totals: Record<string, number>;
  boards: any[];
  players: any[];
  hits: any[];
  days: { day: string; sp: number; revenue: number }[];
};

/** Short label over a bar: 87,000 → 87k, 122,500 → 122.5k (full amount in the tooltip). */
const shortBaht = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : fmt(n));

export default function ReportsPage() {
  const [month, setMonth] = useState(currentMonth());
  const [r, setR] = useState<Report | null>(null);
  useEffect(() => {
    setR(null);
    api<Report>(`/api/reports?month=${month}`).then(setR);
  }, [month]);
  const maxDay = Math.max(1, ...(r?.days.map((d) => d.revenue) || [1]));
  const label = new Date(`${month}-15T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">รายงานรายเดือน</h1>
          <p className="text-sm text-muted">{label}</p>
        </div>
        <div className="no-print flex gap-2">
          <MonthPicker value={month} onChange={setMonth} />
          <a className="btn-ghost" href={`/api/reports?month=${month}&format=csv`}>
            ดาวน์โหลด CSV
          </a>
          <button className="btn-ghost" onClick={() => window.print()}>
            พิมพ์ / PDF
          </button>
        </div>
      </div>
      {!r ? (
        <div className="text-sm text-muted">กำลังโหลด...</div>
      ) : !r.totals.turns ? (
        <Empty>ไม่มีการจุ่มในเดือนนี้</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="ยอดขาย" value={baht(r.totals.revenue)} sub={`${r.totals.sp} SP · ${r.totals.turns} รอบ`} tone="gold" />
            <Stat label="ส่วนลดโปร" value={baht(r.totals.discounts)} />
            <Stat label="จ่าย Buyback" value={baht(r.totals.buybackPaid)} sub={`${r.totals.missBuyback} ใบ (รับการ์ด ${r.totals.missKeep})`} />
            <Stat label="รับซื้อคืนรางวัล" value={baht(r.totals.sellbackPaid)} sub={`${r.totals.hitSellback} ใบ (รับการ์ด ${r.totals.hitKeep})`} />
            <Stat label="มูลค่าการ์ดที่ออกไป" value={baht(r.totals.goods)} />
            <Stat label="รับชำระเดือนนี้" value={baht(r.totals.received)} sub={`ยอดค้างรับทั้งร้านตอนนี้ ${baht(r.totals.outstandingNow)}`} tone="gold" />
            <Stat label="กำไร" value={baht(r.totals.pnl)} tone={r.totals.pnl >= 0 ? "good" : "bad"} sub={`${r.totals.players} ผู้เล่น · โดน ${r.totals.hits} ใบ`} />
          </div>

          <section className="card p-4">
            <h2 className="mb-3 font-semibold">ยอดขายรายวัน</h2>
            <div className="flex h-48 items-end gap-1">
              {r.days.map((d) => (
                <div key={d.day} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${d.day}: ${fmt(d.revenue)} บาท · ${d.sp} SP`}>
                  {d.revenue > 0 && (
                    <div className="num mb-1 whitespace-nowrap text-[11px] font-bold leading-none text-gold sm:text-xs">{r.days.length > 12 ? shortBaht(d.revenue) : fmt(d.revenue)}</div>
                  )}
                  <div className="min-h-[2px] w-full max-w-8 rounded-t bg-gold/80 group-hover:bg-gold" style={{ height: `${(d.revenue / maxDay) * 78}%` }} />
                  <div className="num mt-1 text-xs text-muted">{Number(d.day.slice(8))}</div>
                  {d.sp > 0 && <div className="num text-[10px] leading-none text-muted">{d.sp} SP</div>}
                </div>
              ))}
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="card overflow-x-auto p-4">
              <h2 className="mb-2 font-semibold">ตามกระดาน</h2>
              <table className="data">
                <thead>
                  <tr>
                    <th>กระดาน</th>
                    <th>SP</th>
                    <th>ยอดขาย</th>
                    <th>จ่ายคืน</th>
                    <th>การ์ดออก</th>
                    <th>กำไร</th>
                  </tr>
                </thead>
                <tbody>
                  {r.boards.map((b) => (
                    <tr key={b.board_id}>
                      <td>
                        <Link href={`/boards/${b.board_id}`} className="hover:text-gold">
                          {b.board_name}
                        </Link>
                      </td>
                      <td className="num">{b.sp}</td>
                      <td className="num">{fmt(b.revenue)}</td>
                      <td className="num">{fmt(b.payouts)}</td>
                      <td className="num">{fmt(b.goods)}</td>
                      <td className={`num ${b.pnl >= 0 ? "text-good" : "text-hit"}`}>{fmt(b.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="card overflow-x-auto p-4">
              <h2 className="mb-2 font-semibold">ผู้เล่น</h2>
              <table className="data">
                <thead>
                  <tr>
                    <th>ผู้เล่น</th>
                    <th>SP</th>
                    <th>จ่าย</th>
                    <th>รับคืน</th>
                    <th>โดน</th>
                    <th>สุทธิผู้เล่น</th>
                  </tr>
                </thead>
                <tbody>
                  {r.players.map((p) => (
                    <tr key={p.player_id}>
                      <td>
                        <Link href={`/players/${p.player_id}`} className="hover:text-gold">
                          {p.player_name}
                        </Link>
                      </td>
                      <td className="num">{p.sp}</td>
                      <td className="num">{fmt(p.spent)}</td>
                      <td className="num">{fmt(p.cashBack)}</td>
                      <td className="num">{p.hits}</td>
                      <td className={`num ${p.net >= 0 ? "text-good" : "text-muted"}`}>{fmt(p.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">สุทธิผู้เล่น = เงินที่ได้คืน + มูลค่าการ์ดที่ได้ − ยอดที่จ่าย</p>
            </section>
          </div>

          {r.hits.length > 0 && (
            <section className="card overflow-x-auto p-4">
              <h2 className="mb-2 font-semibold">รางวัลที่ออกเดือนนี้</h2>
              <table className="data">
                <thead>
                  <tr>
                    <th>เวลา</th>
                    <th>กระดาน</th>
                    <th>ผู้เล่น</th>
                    <th>รางวัล</th>
                    <th>มูลค่า</th>
                    <th>ผู้เล่นเลือก</th>
                  </tr>
                </thead>
                <tbody>
                  {r.hits.map((h) => (
                    <tr key={h.id}>
                      <td className="text-xs text-muted">{thaiDate(h.created_at)}</td>
                      <td>{h.board_name}</td>
                      <td>{h.player_name}</td>
                      <td>
                        {h.is_last_one ? "LAST ONE · " : `No.${h.prize_number} · `}
                        {h.prize_name}
                      </td>
                      <td className="num">{fmt(h.prize_value)}</td>
                      <td>{h.resolution === "sellback" ? `ขายคืน ${h.sellback_pct}% (${fmt(h.payout)})` : "รับการ์ด"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}
