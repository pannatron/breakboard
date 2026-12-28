"use client";
import { useMemo } from "react";
import { baht, boardStats, pct, type Board, type Promo } from "@/lib/calc";
import { RiskBadge } from "./ui";

export type PrizeDraft = {
  number: number | null;
  name: string;
  value: number;
  is_last_one: boolean;
  /** What the AI read on the poster / in the card list, so the shop can pick which to use. */
  poster_number?: number | null;
  list_number?: number | null;
};
export type BoardDraftState = {
  name: string;
  price_per_sp: number;
  total_sp: number;
  slots_per_row?: number;
  buyback_amount: number;
  sellback_pct: number;
  base_card_cost: number;
  promos: Promo[];
  notes: string | null;
  prizes: PrizeDraft[];
};

export const emptyDraft = (): BoardDraftState => ({
  name: "",
  price_per_sp: 0,
  total_sp: 100,
  slots_per_row: 10,
  buyback_amount: 1000,
  sellback_pct: 70,
  base_card_cost: 0,
  promos: [],
  notes: null,
  prizes: [],
});

const n = (v: string) => (v === "" ? 0 : Number(v.replace(/,/g, "")) || 0);

function NumField({ label, value, onChange, suffix, hint }: { label: string; value: number; onChange: (v: number) => void; suffix?: string; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input className="field num pr-10" inputMode="numeric" value={value ? value.toLocaleString("en-US") : ""} placeholder="0" onChange={(e) => onChange(n(e.target.value))} />
        {suffix && <span className="pointer-events-none absolute right-3 top-2 text-xs text-muted">{suffix}</span>}
      </div>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function BoardForm({ draft, setDraft }: { draft: BoardDraftState; setDraft: (d: BoardDraftState) => void }) {
  const up = (patch: Partial<BoardDraftState>) => setDraft({ ...draft, ...patch });
  const setPrize = (i: number, patch: Partial<PrizeDraft>) =>
    up({
      prizes: draft.prizes.map((p, j) => {
        if (j === i) return { ...p, ...patch, ...(patch.is_last_one ? { number: null } : {}) };
        // only one LAST ONE
        return p; // several LAST ONE prizes are allowed
      }),
    });

  const preview = useMemo(() => {
    const board: Board = { id: 0, status: "open", created_at: "", ...draft, slots_per_row: draft.slots_per_row ?? 10 };
    const prizes = draft.prizes.map((p, i) => ({ ...p, id: i + 1, board_id: 0, sort: i }));
    return boardStats(board, prizes, [], []);
  }, [draft]);

  const dupNumbers = useMemo(() => {
    const seen = new Map<number, number>();
    draft.prizes.forEach((p) => p.number != null && !p.is_last_one && seen.set(p.number, (seen.get(p.number) || 0) + 1));
    return new Set([...seen].filter(([, c]) => c > 1).map(([k]) => k));
  }, [draft.prizes]);

  return (
    <div className="space-y-6">
      <section className="card space-y-4 p-4">
        <h3 className="font-semibold">ข้อมูลกระดาน</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:col-span-3">
            <label className="label">ชื่อกระดาน</label>
            <input className="field" value={draft.name} onChange={(e) => up({ name: e.target.value })} placeholder="เช่น POKEMON 15 HITS PSA 10 #12" />
          </div>
          <NumField label="ราคาต่อ SP" value={draft.price_per_sp} onChange={(v) => up({ price_per_sp: v })} suffix="฿" />
          <NumField label="จำนวน SP ทั้งกระดาน" value={draft.total_sp} onChange={(v) => up({ total_sp: v })} suffix="SP" />
          <NumField
            label="ซองต่อแถว"
            value={draft.slots_per_row ?? 10}
            onChange={(v) => up({ slots_per_row: v })}
            suffix="ซอง"
            hint={`จัดซองเป็น ${Math.ceil((draft.total_sp || 0) / Math.max(1, draft.slots_per_row || 10))} แถว · หน้างานกรอกเป็น "แถว 1 ซอง 5"`}
          />
          <NumField label="Buyback ใบที่ไม่โดนรางวัล" value={draft.buyback_amount} onChange={(v) => up({ buyback_amount: v })} suffix="฿" hint="ผู้เล่นเลือกรับเงินนี้แทนการ์ดได้" />
          <NumField label="รับซื้อคืนรางวัลใหญ่ (ค่าเริ่มต้น)" value={draft.sellback_pct} onChange={(v) => up({ sellback_pct: Math.min(100, v) })} suffix="%" hint="ของมูลค่าการ์ด ปรับเป็นรายใบได้ตอนบันทึก" />
          <NumField label="ต้นทุนการ์ด PSA 10 ใบไม่โดนรางวัล (เฉลี่ย)" value={draft.base_card_cost} onChange={(v) => up({ base_card_cost: v })} suffix="฿" hint="ใช้คิดกำไรเมื่อผู้เล่นเลือกรับการ์ด" />
        </div>
        <div>
          <label className="label">โปรโมชัน</label>
          <div className="space-y-2">
            {draft.promos.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input className="field num w-20" inputMode="numeric" value={p.sp || ""} onChange={(e) => up({ promos: draft.promos.map((x, j) => (j === i ? { ...x, sp: n(e.target.value) } : x)) })} />
                <span className="text-sm text-muted">SP ราคา</span>
                <input className="field num w-32" inputMode="numeric" value={p.price ? p.price.toLocaleString("en-US") : ""} onChange={(e) => up({ promos: draft.promos.map((x, j) => (j === i ? { ...x, price: n(e.target.value) } : x)) })} />
                <span className="text-sm text-muted">฿</span>
                <input className="field w-40" placeholder="ชื่อโปร" value={p.label || ""} onChange={(e) => up({ promos: draft.promos.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                {p.sp > 0 && draft.price_per_sp > 0 && (
                  <span className="text-xs text-good">ประหยัด {baht(p.sp * draft.price_per_sp - p.price)}</span>
                )}
                <button className="text-xs text-hit" onClick={() => up({ promos: draft.promos.filter((_, j) => j !== i) })}>
                  ลบ
                </button>
              </div>
            ))}
            <button className="btn-ghost text-xs" onClick={() => up({ promos: [...draft.promos, { sp: 3, price: 0, label: "3 SP DEAL" }] })}>
              + เพิ่มโปร
            </button>
          </div>
        </div>
        <div>
          <label className="label">หมายเหตุ / กติกาเพิ่มเติม</label>
          <input className="field" value={draft.notes || ""} onChange={(e) => up({ notes: e.target.value })} placeholder="เช่น การันตี PSA 10 ทุกใบ" />
        </div>
      </section>

      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">การ์ดรางวัล ({draft.prizes.filter((p) => !p.is_last_one).length} HITS{draft.prizes.some((p) => p.is_last_one) ? ` + LAST ONE${draft.prizes.filter((p) => p.is_last_one).length > 1 ? ` ×${draft.prizes.filter((p) => p.is_last_one).length}` : ""}` : ""})</h3>
          <div className="flex gap-2">
            <button className="btn-ghost text-xs" onClick={() => up({ prizes: [...draft.prizes, { number: null, name: "", value: 0, is_last_one: false }] })}>
              + เพิ่มการ์ด
            </button>
            {true && (
              <button className="btn-ghost text-xs" onClick={() => up({ prizes: [...draft.prizes, { number: null, name: "", value: 0, is_last_one: true }] })}>
                + LAST ONE
              </button>
            )}
          </div>
        </div>
        <p className="text-xs text-muted">ใส่เลขรางวัลเดียวกันให้หลายใบได้ (รางวัลกลุ่ม เช่น &quot;HIT 2 ใบ&quot;): คนที่จับได้เลขนั้นได้ทุกใบ</p>
        <div className="overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th className="w-24">เลขรางวัล</th>
                <th>ชื่อการ์ด</th>
                <th className="w-40">มูลค่า (฿)</th>
                <th className="w-24">LAST ONE</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {draft.prizes.map((p, i) => (
                <tr key={i}>
                  <td>
                    {p.is_last_one ? (
                      <span className="text-xs text-gold">SP สุดท้าย</span>
                    ) : (
                      <input
                        className={`field num ${p.number != null && p.number > draft.total_sp ? "border-hit" : p.number != null && dupNumbers.has(p.number) ? "border-gold text-gold" : ""}`}
                        title={p.number != null && dupNumbers.has(p.number) ? "เลขเดียวกับการ์ดใบอื่น: จับได้เลขนี้ได้ทุกใบ (รางวัลกลุ่ม)" : undefined}
                        inputMode="numeric"
                        value={p.number ?? ""}
                        onChange={(e) => setPrize(i, { number: e.target.value === "" ? null : n(e.target.value) })}
                      />
                    )}
                  </td>
                  <td>
                    <input className="field" value={p.name} onChange={(e) => setPrize(i, { name: e.target.value })} />
                  </td>
                  <td>
                    <input className={`field num ${!p.value ? "border-warn/60" : ""}`} inputMode="numeric" value={p.value ? p.value.toLocaleString("en-US") : ""} placeholder="ใส่มูลค่า" onChange={(e) => setPrize(i, { value: n(e.target.value) })} />
                  </td>
                  <td className="text-center">
                    <input type="checkbox" className="accent-[var(--color-gold)]" checked={p.is_last_one} onChange={(e) => setPrize(i, { is_last_one: e.target.checked })} />
                  </td>
                  <td>
                    <button className="text-xs text-hit" onClick={() => up({ prizes: draft.prizes.filter((_, j) => j !== i) })}>
                      ลบ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!draft.prizes.length && <p className="py-6 text-center text-sm text-muted">ยังไม่มีการ์ดรางวัล</p>}
        </div>
      </section>

      {draft.price_per_sp > 0 && (
        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">ประเมินความเสี่ยงก่อนเปิดกระดาน</h3>
            <RiskBadge risk={preview.planPnl < 0 ? "high" : preview.planMargin < 0.12 ? "medium" : "low"} />
          </div>
          <div className="num grid gap-3 text-sm md:grid-cols-4">
            <div>
              <div className="text-xs text-muted">รายรับถ้าขายหมด (คิดราคาโปรต่ำสุด)</div>
              <div>{baht(preview.planRevenue)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">ต้นทุนรางวัล + Buyback ทั้งหมด</div>
              <div>{baht(preview.planCost)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">กำไรที่คาดไว้</div>
              <div className={preview.planPnl >= 0 ? "text-good" : "text-hit"}>
                {baht(preview.planPnl)} ({pct(preview.planMargin, 1)})
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">ผู้เล่นได้มูลค่าเฉลี่ยต่อ SP</div>
              <div>
                {baht(preview.playerEvPerSp)} <span className="text-xs text-muted">({pct(preview.playerEvRatio)} ของราคา)</span>
              </div>
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">คิดแบบระมัดระวัง: ใบที่ไม่โดนรางวัลคิดต้นทุนที่ Buyback หรือต้นทุนการ์ด (เลือกค่าที่สูงกว่า) และรางวัลคิดเต็มมูลค่า</p>
        </section>
      )}
    </div>
  );
}

export function validateDraft(d: BoardDraftState): string | null {
  if (!d.name.trim()) return "กรุณาใส่ชื่อกระดาน";
  if (!(d.price_per_sp > 0)) return "กรุณาใส่ราคาต่อ SP";
  if (!(d.total_sp > 0)) return "กรุณาใส่จำนวน SP";
  for (const p of d.prizes) {
    // The card's name is optional: an empty one is saved as "รางวัลเลข N".
    if (p.is_last_one) continue;
    if (p.number == null) return `การ์ด "${p.name.trim() || "ที่ไม่มีชื่อ"}" ยังไม่มีเลขรางวัล`;
    if (p.number < 1 || p.number > d.total_sp) return `เลขรางวัล ${p.number} อยู่นอกช่วง 1-${d.total_sp}`;
    // The same number on several cards = a prize group (won together), so repeats are fine.
  }
  return null;
}
