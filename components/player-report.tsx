// Plain (server-compatible) component: used by the admin player page and the public share page.
import { baht, fmt, resolutionLabel, slotLabel } from "@/lib/calc";
import { BalanceBadge } from "./ui";
import { SlipButton, type SlipInput } from "./board/player-slip";

type Summary = {
  player: { id: number; name: string; contact?: string | null };
  turns: { id: number; board_name: string; sp_count: number; list_amount: number; charged_amount: number; promo_label: string | null; created_at: string }[];
  draws: {
    id: number;
    turn_id: number;
    kind: string;
    slot_no: number | null;
    blank_miss?: boolean;
    number: number | null;
    prize_id: number | null;
    prize_name: string | null;
    prize_value: number | null;
    resolution: "keep" | "buyback" | "sellback";
    sellback_pct: number | null;
    payout: number;
    slots_per_row?: number | null;
  }[];
  totals: { turns: number; sp: number; spent: number; saved: number; cashBack: number; goods: number; hits: number; prizeValue: number; net: number; boards?: number; won?: number };
  boards?: { board_id: number; board_name: string; sp: number; spent: number; cashBack: number; goods: number; hits: number; net: number; last_at: string }[];
  balance?: { charges: number; payouts: number; paid: number; owed: number };
  payments?: { id: number; amount: number; note: string | null; board_name: string | null; created_at: string }[];
};

const d = (s: string) =>
  new Date(s).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** slips: per board, the data for a "save as picture" button (shown on the player's own link page). */
export function PlayerReport({ data, periodLabel, slips }: { data: Summary; periodLabel: string; slips?: Record<number, SlipInput> }) {
  const t = data.totals;
  const hits = data.draws.filter((x) => x.prize_id != null);
  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs text-muted">รายงานผู้เล่น · {periodLabel}</div>
        <h1 className="text-2xl font-bold">{data.player.name}</h1>
      </div>
      <div className="num grid grid-cols-2 gap-3 md:grid-cols-4">
        <Box label="เล่นไป" value={`${t.boards ?? 0} กระดาน`} sub={`${t.sp} SP · ${t.turns} รอบ`} />
        <Box label="ยอดที่จ่าย" value={baht(t.spent)} sub={t.saved ? `ประหยัดจากโปร ${baht(t.saved)}` : undefined} />
        <Box label="โดนรางวัล" value={`${t.hits} ใบ`} sub={t.prizeValue ? `มูลค่า ${baht(t.prizeValue)}` : undefined} />
        <Box label="รับเงินคืน (Buyback/ขายคืน)" value={baht(t.cashBack)} />
      </div>
      <section className={`card p-4 ${t.net >= 0 ? "border-good/60" : "border-hit/60"}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-sm text-muted">กำไร / ขาดทุนสุทธิ</div>
            <div className={`num text-3xl font-bold ${t.net >= 0 ? "text-good" : "text-hit"}`}>
              {t.net >= 0 ? "กำไร +" : "ขาดทุน −"}
              {fmt(Math.abs(t.net))} ฿
            </div>
          </div>
          {!!t.boards && (
            <div className="text-sm text-muted">
              กำไร {t.won ?? 0} จาก {t.boards} กระดาน
            </div>
          )}
        </div>
        <div className="num mt-2 text-sm text-muted">
          ได้เงินคืน {fmt(t.cashBack)} + มูลค่าการ์ดที่เก็บไว้ {fmt(t.goods)} − ค่าจุ่ม {fmt(t.spent)}
        </div>
      </section>
      {!!data.boards?.length && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">สรุปรายกระดาน</h2>
          <table className="data stack">
            <thead>
              <tr>
                <th>กระดาน</th>
                <th>SP</th>
                <th>ค่าจุ่ม</th>
                <th>ได้เงินคืน</th>
                <th>การ์ดที่เก็บ</th>
                <th>กำไร/ขาดทุน</th>
              </tr>
            </thead>
            <tbody>
              {data.boards.map((b) => (
                <tr key={b.board_id}>
                  <td>
                    {b.board_name}
                    {b.hits > 0 && <span className="ml-1 text-xs text-hit">🎉 {b.hits} รางวัล</span>}
                    {slips?.[b.board_id] && (
                      <div className="mt-1">
                        <SlipButton input={slips[b.board_id]} className="btn-gold px-2.5 py-1 text-xs" label="🖼 บันทึกเป็นรูป" />
                      </div>
                    )}
                  </td>
                  <td className="num">{b.sp}</td>
                  <td className="num">{fmt(b.spent)}</td>
                  <td className="num">{fmt(b.cashBack)}</td>
                  <td className="num">{fmt(b.goods)}</td>
                  <td className={`num font-bold ${b.net >= 0 ? "text-good" : "text-hit"}`}>
                    {b.net >= 0 ? "+" : "−"}
                    {fmt(Math.abs(b.net))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {data.balance && (
        <section className={`card flex flex-wrap items-center justify-between gap-3 p-4 ${data.balance.owed > 0 ? "border-gold/60" : ""}`}>
          <div className="num text-sm text-muted">
            ยอดทั้งหมด (ทุกกระดาน): ค่าจุ่ม {fmt(data.balance.charges)} − ร้านคืน {fmt(data.balance.payouts)} − ชำระแล้ว {fmt(data.balance.paid)}
          </div>
          <BalanceBadge owed={data.balance.owed} size="lg" />
        </section>
      )}
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">เลขที่สุ่มได้ ({data.draws.filter((x) => x.kind === "draw").length})</h2>
        <div className="flex flex-wrap gap-1.5">
          {data.draws
            .filter((x) => x.kind === "draw")
            .map((x) => (
              <span key={x.id} className={`num rounded-md border px-2 py-0.5 text-sm ${x.prize_id ? "border-hit/60 bg-hit/15 text-hit" : x.number == null ? "border-gold/50 text-gold" : "border-line"}`} title={slotLabel(x.slot_no, x.slots_per_row || 10)}>
                {x.number ?? (x.blank_miss ? "เกลือ" : x.slot_no != null ? "ไม่ได้ใส่เลข" : "รอคีย์เลข")}
                {x.prize_name ? ` · ${x.prize_name}` : ""}
              </span>
            ))}
        </div>
      </section>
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
        <table className="data stack">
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
                  {turn.promo_label && <div className="text-xs text-good">{turn.promo_label}</div>}
                </td>
                <td className="text-xs">
                  {data.draws
                    .filter((x) => x.turn_id === turn.id)
                    .map((x) => (
                      <div key={x.id} className={x.prize_id ? "text-hit" : "text-muted"}>
                        {x.kind === "last_one" ? "LAST ONE" : x.kind === "bonus" ? `＋ ใบเพิ่มของเลข ${x.number}` : x.number == null ? (x.blank_miss ? "เกลือ (ไม่ได้ใส่เลข)" : x.slot_no != null ? `${slotLabel(x.slot_no, x.slots_per_row || 10)} · ไม่โดน (ไม่ได้ใส่เลข)` : "ซื้อแล้ว · รอคีย์เลข") : `${slotLabel(x.slot_no, x.slots_per_row || 10)} → เลข ${x.number}`}
                        {x.prize_name ? ` · ${x.prize_name}` : ""}{x.number != null || x.kind === "last_one" ? ` · ${resolutionLabel(!!x.prize_id, x.resolution)}` : ""}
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
      {!!data.payments?.length && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">ประวัติการชำระ</h2>
          <div className="space-y-1 text-sm">
            {data.payments.map((pm) => (
              <div key={pm.id} className="num flex justify-between gap-2">
                <span className="text-muted">
                  {d(pm.created_at)}
                  {pm.board_name ? ` · ${pm.board_name}` : ""}
                  {pm.note ? ` · ${pm.note}` : ""}
                </span>
                <span className={pm.amount > 0 ? "" : "text-good"}>{pm.amount > 0 ? `ชำระ ${fmt(pm.amount)}` : `ร้านจ่าย ${fmt(-pm.amount)}`}</span>
              </div>
            ))}
          </div>
        </section>
      )}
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
