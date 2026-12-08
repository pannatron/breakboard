// Plain (server-compatible) component: used by the admin player page and the public share page.
import { baht, fmt, resolutionLabel } from "@/lib/calc";

type Summary = {
  player: { id: number; name: string; contact?: string | null };
  turns: { id: number; board_name: string; sp_count: number; list_amount: number; charged_amount: number; promo_label: string | null; created_at: string }[];
  draws: {
    id: number;
    turn_id: number;
    kind: string;
    slot_no: number | null;
    number: number | null;
    prize_id: number | null;
    prize_name: string | null;
    prize_value: number | null;
    resolution: "keep" | "buyback" | "sellback";
    sellback_pct: number | null;
    payout: number;
  }[];
  totals: { turns: number; sp: number; spent: number; saved: number; cashBack: number; goods: number; hits: number; prizeValue: number; net: number };
};

const d = (s: string) =>
  new Date(s).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export function PlayerReport({ data, periodLabel }: { data: Summary; periodLabel: string }) {
  const t = data.totals;
  const hits = data.draws.filter((x) => x.prize_id != null);
  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs text-muted">รายงานผู้เล่น · {periodLabel}</div>
        <h1 className="text-2xl font-bold">{data.player.name}</h1>
      </div>
      <div className="num grid grid-cols-2 gap-3 md:grid-cols-4">
        <Box label="จุ่มทั้งหมด" value={`${t.sp} SP`} sub={`${t.turns} รอบ`} />
        <Box label="ยอดที่จ่าย" value={baht(t.spent)} sub={t.saved ? `ประหยัดจากโปร ${baht(t.saved)}` : undefined} />
        <Box label="โดนรางวัล" value={`${t.hits} ใบ`} sub={t.prizeValue ? `มูลค่า ${baht(t.prizeValue)}` : undefined} />
        <Box label="รับเงินคืน (Buyback/ขายคืน)" value={baht(t.cashBack)} />
      </div>
      {hits.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">การ์ดรางวัลที่ได้</h2>
          <div className="space-y-1 text-sm">
            {hits.map((h) => (
              <div key={h.id} className="flex justify-between gap-2">
                <span>
                  {h.kind === "last_one" ? "🏆 LAST ONE · " : `🎉 เลข ${h.number} · `}
                  {h.prize_name}
                </span>
                <span className="num text-muted">
                  {fmt(h.prize_value)} · {resolutionLabel(true, h.resolution)}
                  {h.resolution === "sellback" ? ` ${h.sellback_pct}% (${fmt(h.payout)})` : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">ประวัติ</h2>
        <table className="data">
          <thead>
            <tr>
              <th>เวลา</th>
              <th>กระดาน</th>
              <th>SP</th>
              <th>จ่าย</th>
              <th>รายการ</th>
            </tr>
          </thead>
          <tbody>
            {data.turns.map((turn) => (
              <tr key={turn.id}>
                <td className="whitespace-nowrap text-xs text-muted">{d(turn.created_at)}</td>
                <td>{turn.board_name}</td>
                <td className="num">{turn.sp_count}</td>
                <td className="num whitespace-nowrap">
                  {fmt(turn.charged_amount)}
                  {turn.promo_label && <div className="text-[10px] text-good">{turn.promo_label}</div>}
                </td>
                <td className="text-xs">
                  {data.draws
                    .filter((x) => x.turn_id === turn.id)
                    .map((x) => (
                      <div key={x.id} className={x.prize_id ? "text-hit" : "text-muted"}>
                        {x.kind === "last_one" ? "LAST ONE" : `ใบที่ ${x.slot_no} → ${x.number}`}
                        {x.prize_name ? ` · ${x.prize_name}` : ""} · {resolutionLabel(!!x.prize_id, x.resolution)}
                        {x.payout ? ` (+${fmt(x.payout)})` : ""}
                      </div>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.turns.length && <p className="py-4 text-center text-sm text-muted">ไม่มีรายการในช่วงนี้</p>}
      </section>
    </div>
  );
}

function Box({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}
