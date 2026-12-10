// Honest live status for players: what is left, and the plain odds. No "lucky row" hints:
// every unopened envelope is equally likely to hold any remaining number.
import { fmt, pct } from "@/lib/calc";

export type LiveBoard = {
  id: number;
  name: string;
  total: number;
  remainingSp: number;
  perRow: number;
  prizes: { number: number | null; name: string; value: number; isLastOne: boolean }[];
  hitChance: number;
  bigChance: number;
  bigThreshold: number;
  picks: { row: number; env: number }[];
};

export function LiveBoardStatus({ boards, updatedAt }: { boards: LiveBoard[]; updatedAt: string }) {
  if (!boards.length) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold">กระดานที่ยังเปิดอยู่</h2>
        <span className="text-xs text-muted">ข้อมูล ณ {updatedAt} · รีเฟรชหน้าเพื่อดูล่าสุด</span>
      </div>
      {boards.map((b) => {
        const regular = b.prizes.filter((p) => !p.isLastOne);
        const last = b.prizes.find((p) => p.isLastOne);
        return (
          <div key={b.id} className="card space-y-3 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-semibold">{b.name}</div>
              <div className="num text-sm">
                เหลือ <b className="text-gold">{b.remainingSp}</b>/{b.total} ซอง
              </div>
            </div>
            <div className="num grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-lg bg-panel2 px-3 py-2">
                <div className="text-xs text-muted">โอกาสซองถัดไปโดนรางวัล</div>
                <div className="text-lg font-bold text-gold">{pct(b.hitChance, 1)}</div>
              </div>
              <div className="rounded-lg bg-panel2 px-3 py-2">
                <div className="text-xs text-muted">โอกาสโดนรางวัลใหญ่ (≥{fmt(b.bigThreshold)})</div>
                <div className="text-lg font-bold text-hit">{pct(b.bigChance, 1)}</div>
              </div>
            </div>
            <div>
              <div className="mb-1 text-sm font-semibold">รางวัลที่ยังไม่ออก ({regular.length})</div>
              <div className="grid gap-1 sm:grid-cols-2">
                {regular.map((p) => (
                  <div key={p.number} className="flex items-center justify-between gap-2 rounded-lg bg-panel2 px-2.5 py-1.5 text-sm">
                    <span>
                      <span className="num mr-1.5 rounded bg-gold px-1.5 font-bold text-ink">{p.number}</span>
                      {p.name}
                    </span>
                    <span className="num text-gold">{fmt(p.value)}</span>
                  </div>
                ))}
                {!regular.length && <span className="text-sm text-muted">รางวัลออกครบแล้ว</span>}
              </div>
              {last && (
                <div className="mt-1.5 rounded-lg border border-gold/60 bg-gold/10 px-2.5 py-1.5 text-sm">
                  🏆 LAST ONE (ซองสุดท้ายของกระดาน): {last.name} <span className="num text-gold">{fmt(last.value)}</span>
                </div>
              )}
            </div>
            {b.picks.length > 0 && (
              <div className="rounded-xl border border-line bg-panel2 p-3">
                <div className="mb-2 text-sm font-semibold">🎲 สุ่มซองให้</div>
                <div className="flex flex-wrap gap-2">
                  {b.picks.map((p) => (
                    <span key={`${p.row}-${p.env}`} className="num rounded-lg bg-gold px-3 py-1.5 font-bold text-ink">
                      {b.total > b.perRow ? `แถว ${p.row} ซอง ${p.env}` : `ซอง ${p.env}`}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-xs text-warn">
                  ⚠️ สุ่มจากซองที่ยังไม่มีใครเลือก ({b.remainingSp} ซอง) แบบสุ่มล้วนๆ ไม่ได้เพิ่มโอกาสถูกรางวัล ทุกซองที่เหลือมีโอกาสเท่ากัน · รีเฟรชหน้าเพื่อสุ่มใหม่
                </p>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
