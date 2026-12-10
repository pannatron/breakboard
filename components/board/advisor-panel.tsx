"use client";
// "Should we keep selling?" — recalculated every time an envelope is keyed.
import { advise, baht, fmt, pct, type Board, type BoardStats } from "@/lib/calc";
import { HeatTag } from "@/components/ui";

const TONE = {
  go: { cls: "border-good/50 bg-good/10 text-good", tag: "ขายต่อ" },
  promo: { cls: "border-warn/50 bg-warn/10 text-warn", tag: "จัดโปรเคลียร์" },
  stop: { cls: "border-hit/50 bg-hit/10 text-hit", tag: "ระวัง" },
  done: { cls: "border-line bg-panel2 text-muted", tag: "จบแล้ว" },
};

export function AdvisorPanel({ board, stats }: { board: Board; stats: BoardStats }) {
  const a = advise(board, stats);
  const t = TONE[a.tone];
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">ผู้ช่วยตัดสินใจ</h2>
        <HeatTag heat={stats.heat} />
      </div>
      <div className={`rounded-xl border px-3 py-2.5 ${t.cls}`}>
        <div className="text-xs font-semibold uppercase tracking-wide">{t.tag}</div>
        <div className="font-semibold text-white">{a.headline}</div>
      </div>
      {a.tips.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {a.tips.map((x, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-gold">•</span>
              <span>{x}</span>
            </li>
          ))}
        </ul>
      )}

      {stats.remainingSp > 0 && (
        <>
          <div className="num mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <div className="text-xs text-muted">ถ้าปิดตอนนี้</div>
              <div className={`font-semibold ${a.stopNow >= 0 ? "text-good" : "text-hit"}`}>{baht(a.stopNow)}</div>
            </div>
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <div className="text-xs text-muted">ถ้าขายจนหมด (คาดเฉลี่ย)</div>
              <div className={`font-semibold ${a.sellAll >= 0 ? "text-good" : "text-hit"}`}>{baht(a.sellAll)}</div>
            </div>
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <div className="text-xs text-muted">ต้นทุนเฉลี่ยต่อซองที่เหลือ</div>
              <div className="font-semibold">{baht(a.avgCost)}</div>
              <div className="text-xs text-muted">ราคาต่ำสุดที่ไม่ขาดทุน ≈ {fmt(a.floorPrice)}</div>
            </div>
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <div className="text-xs text-muted">คุ้มทุนเมื่อขายอีก</div>
              <div className="font-semibold">{stats.pnl >= 0 ? "คืนทุนแล้ว ✓" : a.breakEvenSp ? `≈ ${a.breakEvenSp} ซอง` : "ไม่ถึงภายในกระดานนี้"}</div>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-1 font-medium">ถ้าขายอีก</th>
                  <th className="py-1 text-right font-medium">กำไรคาดเฉลี่ย</th>
                  <th className="py-1 text-right font-medium">กรณีแย่สุด</th>
                  <th className="py-1 text-right font-medium">โอกาสรางวัลใหญ่ออก</th>
                </tr>
              </thead>
              <tbody className="num">
                {a.scenarios.map((sc) => (
                  <tr key={sc.k} className="border-t border-line/60">
                    <td className="py-1.5">{sc.k === stats.remainingSp ? `${sc.k} ซอง (หมดกระดาน)` : `${sc.k} ซอง`}</td>
                    <td className={`py-1.5 text-right ${sc.expected >= 0 ? "text-good" : "text-hit"}`}>{fmt(sc.expected)}</td>
                    <td className={`py-1.5 text-right ${sc.worst >= 0 ? "" : "text-hit"}`}>{fmt(sc.worst)}</td>
                    <td className="py-1.5 text-right">{a.bigLeft ? pct(sc.bigChance) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer">คิดยังไง</summary>
        <p className="mt-1">
          คิดต้นทุนรางวัลตามมูลค่าบนโปสเตอร์ ใบไม่โดนคิดที่ Buyback หรือต้นทุนการ์ด (ค่าที่สูงกว่า) และคิดรายรับที่ราคาโปรต่ำสุด ({fmt(stats.conservativePrice)}/SP)
          เพื่อให้ตัวเลขไม่สวยเกินจริง "ปิดตอนนี้" หมายถึงร้านเก็บซองที่เหลือไว้เอง ไม่เสียการ์ดเพิ่ม รางวัลใหญ่ = มูลค่าตั้งแต่ {fmt(stats.bigThreshold)} ขึ้นไป
        </p>
      </details>
    </section>
  );
}
