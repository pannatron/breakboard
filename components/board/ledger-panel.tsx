"use client";
// Credit settlement per player on this board: play first, pay later.
import { useState } from "react";
import { fmt, promoText, slotLabel } from "@/lib/calc";
import { api, BalanceBadge, renamePlayerFlow, thaiDate } from "@/components/ui";
import type { BoardData, LedgerPlayer } from "./types";
import { SlipButton } from "./player-slip";

const owedText = (owed: number) =>
  owed > 0 ? { label: "ลูกค้าค้างจ่าย", cls: "text-gold" } : owed < 0 ? { label: "ร้านต้องจ่ายคืน", cls: "text-good" } : { label: "เคลียร์แล้ว", cls: "text-muted" };

export function summaryText(boardName: string, p: LedgerPlayer, per: number, buyback: number) {
  const lines = [`สรุปยอด · ${boardName}`, `ผู้เล่น: ${p.name}`, ""];
  lines.push(`จุ่ม ${p.sp} ซอง: ${p.numbers.map((n) => `${slotLabel(n.slot, per)} → ${n.number}${n.prize ? ` (${n.prize})` : ""}`).join(", ")}`);
  const offs = [p.saved > 0 ? `ส่วนลดโปร ${fmt(p.saved)}` : "", p.discount > 0 ? `ส่วนลดพิเศษ ${fmt(p.discount)}` : ""].filter(Boolean);
  lines.push(`ค่าจุ่ม ${fmt(p.charges)} บาท${offs.length ? ` (${offs.join(" · ")})` : ""}`);
  for (const h of p.hits)
    lines.push(
      `🎉 ${h.kind === "last_one" ? "LAST ONE" : `เลข ${h.number}`} ${h.prize_name} (${fmt(h.prize_value)}) · ${h.resolution === "sellback" ? `ขายคืนร้าน ${fmt(h.payout)}` : "รับการ์ด"}`
    );
  if (p.buybacks) lines.push(`Buyback ${p.buybacks} ใบ × ${fmt(buyback)} = ${fmt(p.buybacks * buyback)} บาท`);
  if (p.keptCards) lines.push(`รับการ์ด PSA 10 ${p.keptCards} ใบ`);
  if (p.payouts) lines.push(`หักคืนรวม ${fmt(p.payouts)} บาท`);
  if (p.paid) lines.push(`ชำระแล้ว ${fmt(p.paid)} บาท`);
  lines.push("");
  lines.push(p.owed > 0 ? `👉 ยอดที่ต้องชำระให้ร้าน ${fmt(p.owed)} บาท` : p.owed < 0 ? `👉 ร้านจะโอนคืนให้คุณ ${fmt(-p.owed)} บาท` : "✓ ยอดเคลียร์แล้ว");
  return lines.join("\n");
}

export function LedgerPanel({ data, reload }: { data: BoardData; reload: () => Promise<void> }) {
  const { ledger, board } = data;
  const [open, setOpen] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [disc, setDisc] = useState("");
  const totalOwed = ledger.players.filter((p) => p.owed > 0).reduce((s, p) => s + p.owed, 0);
  const totalShopOwes = ledger.players.filter((p) => p.owed < 0).reduce((s, p) => s - p.owed, 0);

  const pay = async (p: LedgerPlayer, value: number) => {
    if (!value) return;
    setBusy(true);
    try {
      await api("/api/payments", { method: "POST", json: { playerId: p.id, boardId: board.id, amount: value, note } });
      setAmount("");
      setNote("");
      await reload();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">ยอดผู้เล่น (จุ่มก่อน จ่ายทีหลัง)</h2>
          <p className="text-xs text-muted">ค่าจุ่ม (คิดโปรจากจำนวนซองรวม) − เงินที่ร้านคืน (Buyback/ขายคืน) − ที่ชำระแล้ว</p>
        </div>
        <div className="num text-right text-xs">
          <div>
            ลูกค้าค้างจ่ายรวม <b className="text-gold">{fmt(totalOwed)}</b>
          </div>
          {totalShopOwes > 0 && (
            <div>
              ร้านต้องจ่ายคืนรวม <b className="text-good">{fmt(totalShopOwes)}</b>
            </div>
          )}
        </div>
      </div>
      {!ledger.players.length && <p className="py-4 text-center text-sm text-muted">ยังไม่มีผู้เล่นในกระดานนี้</p>}
      <div className="space-y-1.5">
        {ledger.players.map((p) => {
          const o = owedText(p.owed);
          const isOpen = open === p.id;
          return (
            <div key={p.id} className={`rounded-xl border ${isOpen ? "border-gold/60" : "border-line"} bg-panel2`}>
              <button
                className="flex w-full items-center gap-3 px-3 py-2 text-left"
                onClick={() => {
                  setOpen(isOpen ? null : p.id);
                  setAmount(p.owed ? String(Math.abs(p.owed)) : "");
                  setNote("");
                  setDisc(p.discount ? String(p.discount) : "");
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="num text-xs text-muted">
                    {p.sp} ซอง · ค่าจุ่ม {fmt(p.charges)}
                    {p.payouts ? ` · คืน ${fmt(p.payouts)}` : ""}
                    {p.paid ? ` · ชำระ ${fmt(p.paid)}` : ""}
                    {p.hits.length ? ` · โดน ${p.hits.length}` : ""}
                  </div>
                </div>
                <BalanceBadge owed={p.owed} size="sm" />
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-line px-3 py-3 text-xs">
                  <button
                    type="button"
                    className="rounded-lg border border-line px-2.5 py-1 font-semibold hover:border-gold hover:text-gold"
                    onClick={async () => {
                      const r = await renamePlayerFlow(p.id, p.name);
                      if (!r) return;
                      if (r.merged) setOpen(r.id);
                      await reload();
                    }}
                  >
                    ✎ แก้ชื่อลูกค้า
                  </button>
                  <div>
                    <div className="mb-1 text-muted">เลขที่สุ่มได้</div>
                    <div className="flex flex-wrap gap-1">
                      {p.numbers.map((n) => (
                        <span key={n.slot} className={`num rounded-md border px-1.5 py-0.5 ${n.prize ? "border-hit/60 bg-hit/15 text-hit" : "border-line"}`} title={slotLabel(n.slot, ledger.perRow)}>
                          {n.number}
                          {n.prize ? ` ${n.prize}` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="num grid grid-cols-2 gap-x-4 gap-y-0.5">
                    <span className="text-muted">ราคาเต็ม</span>
                    <span className="text-right">{fmt(p.list)}</span>
                    {p.saved > 0 && (
                      <>
                        <span className="text-muted">ส่วนลดโปร</span>
                        <span className="text-right text-good">−{fmt(p.saved)}</span>
                      </>
                    )}
                    {p.discount > 0 && (
                      <>
                        <span className="text-muted">ส่วนลดพิเศษ</span>
                        <span className="text-right text-good">−{fmt(p.discount)}</span>
                      </>
                    )}
                    <span className="text-muted">ค่าจุ่ม</span>
                    <span className="text-right">{fmt(p.charges)}</span>
                    <span className="text-muted">
                      หักคืน (Buyback {p.buybacks} · ขายคืน {p.sellbacks})
                    </span>
                    <span className="text-right text-good">−{fmt(p.payouts)}</span>
                    <span className="text-muted">ชำระแล้ว</span>
                    <span className="text-right">−{fmt(p.paid)}</span>
                    <span className="font-semibold">{o.label}</span>
                    <span className={`text-right font-semibold ${o.cls}`}>{fmt(Math.abs(p.owed))}</span>
                  </div>
                  {p.sp > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line px-2 py-1.5">
                      <span className="text-muted">ส่วนลดพิเศษ (บาท)</span>
                      <input
                        className="field num w-24 py-1"
                        inputMode="numeric"
                        value={disc}
                        onChange={(e) => setDisc(e.target.value.replace(/[^\d]/g, ""))}
                        placeholder="0"
                      />
                      <button
                        className="btn-ghost py-1"
                        disabled={busy || Number(disc || 0) === p.discount}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await api(`/api/boards/${board.id}/discount`, { method: "POST", json: { playerId: p.id, amount: Number(disc || 0) } });
                            await reload();
                          } catch (e) {
                            alert((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {p.discount ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
                      </button>
                      {p.discount > 0 && <span className="text-muted">ใส่ 0 เพื่อยกเลิก</span>}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      className="field num w-28 py-1"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder="จำนวนเงิน"
                    />
                    <input className="field w-32 py-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุ เช่น โอน" />
                    {p.owed >= 0 ? (
                      <button className="btn-gold py-1" disabled={busy || !amount} onClick={() => pay(p, Number(amount))}>
                        รับชำระ
                      </button>
                    ) : (
                      <button className="btn-gold py-1" disabled={busy || !amount} onClick={() => pay(p, -Number(amount))}>
                        บันทึกว่าร้านจ่ายคืนแล้ว
                      </button>
                    )}
                    <button
                      className="btn-ghost py-1"
                      onClick={async () => {
                        await navigator.clipboard.writeText(summaryText(board.name, p, ledger.perRow, board.buyback_amount));
                        setCopied(p.id);
                        setTimeout(() => setCopied(null), 1500);
                      }}
                    >
                      {copied === p.id ? "คัดลอกแล้ว ✓" : "คัดลอกสรุปส่งผู้เล่น"}
                    </button>
                    <SlipButton
                      className="btn-ghost py-1"
                      label="🖼 รูปสรุป"
                      input={{ boardName: board.name, pricePerSp: board.price_per_sp, promo: promoText(board), buyback: board.buyback_amount, perRow: ledger.perRow, player: p }}
                    />
                  </div>
                  {ledger.payments.filter((x) => x.player_id === p.id).length > 0 && (
                    <div>
                      <div className="mb-1 text-muted">ประวัติการชำระ</div>
                      {ledger.payments
                        .filter((x) => x.player_id === p.id)
                        .map((x) => (
                          <div key={x.id} className="num flex items-center justify-between">
                            <span>
                              {thaiDate(x.created_at)} · {x.amount > 0 ? `รับ ${fmt(x.amount)}` : `จ่ายให้ ${fmt(-x.amount)}`}
                              {x.note ? ` · ${x.note}` : ""}
                            </span>
                            <button
                              className="text-muted hover:text-hit"
                              onClick={async () => {
                                if (!confirm("ยกเลิกรายการชำระนี้?")) return;
                                await api(`/api/payments/${x.id}`, { method: "DELETE" });
                                reload();
                              }}
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
