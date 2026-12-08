"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  baht,
  drawEconomics,
  fmt,
  pct,
  priceFor,
  resolutionLabel,
  type Board,
  type BoardStats,
  type Draw,
  type Prize,
  type Resolution,
  type Turn,
} from "@/lib/calc";
import { api, Badge, ErrorBox, HeatTag, RiskBadge, Stat, thaiDate } from "@/components/ui";
import { BoardSettings } from "@/components/board-settings";

type TurnRow = Turn & { player_name: string };
type BoardData = { board: Board; prizes: Prize[]; draws: Draw[]; turns: TurnRow[]; stats: BoardStats };
type PlayerLite = { id: number; name: string; spent: number; sp: number; turns: number };
type PlayerSummary = {
  player: { id: number; name: string };
  turns: (Turn & { board_name: string })[];
  draws: (Draw & { prize_name: string | null; prize_value: number | null; is_last_one: boolean | null })[];
  totals: { turns: number; sp: number; spent: number; saved: number; cashBack: number; goods: number; hits: number; prizeValue: number; net: number };
};
type Row = { slot: string; number: string; resolution: Resolution; pct: string };

const newRow = (): Row => ({ slot: "", number: "", resolution: "keep", pct: "" });

export default function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<BoardData | null>(null);
  const [players, setPlayers] = useState<PlayerLite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [playerName, setPlayerName] = useState("");
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [activeRow, setActiveRow] = useState(0);
  const [charged, setCharged] = useState<string>("");
  const [note, setNote] = useState("");
  const [lastOneRes, setLastOneRes] = useState<Resolution>("keep");
  const [lastOnePct, setLastOnePct] = useState("");
  const [existing, setExisting] = useState<PlayerSummary | null>(null);
  const [receipt, setReceipt] = useState<{ text: string; summary: PlayerSummary; lastOne: boolean } | null>(null);
  const slotRefs = useRef<(HTMLInputElement | null)[]>([]);

  const load = useCallback(async () => {
    try {
      setData(await api<BoardData>(`/api/boards/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    load();
    api<PlayerLite[]>("/api/players").then(setPlayers).catch(() => {});
  }, [load]);

  const matchedPlayer = useMemo(
    () => players.find((p) => p.name.toLowerCase() === playerName.trim().toLowerCase()) || null,
    [players, playerName]
  );

  useEffect(() => {
    setExisting(null);
    if (!matchedPlayer) return;
    api<PlayerSummary>(`/api/players/${matchedPlayer.id}?board=${id}`).then(setExisting).catch(() => {});
  }, [matchedPlayer, id]);

  const live = useMemo(() => (data ? data.draws.filter((d) => !d.voided) : []), [data]);
  const slotMap = useMemo(() => new Map(live.filter((d) => d.slot_no != null).map((d) => [d.slot_no!, d])), [live]);
  const numberSet = useMemo(() => new Set(live.map((d) => d.number).filter((x) => x != null)), [live]);
  const prizeByNumber = useMemo(
    () => new Map((data?.prizes || []).filter((p) => !p.is_last_one && p.number != null).map((p) => [p.number!, p])),
    [data]
  );
  const prizeById = useMemo(() => new Map((data?.prizes || []).map((p) => [p.id, p])), [data]);
  const playerById = useMemo(() => {
    const m = new Map<number, string>();
    data?.turns.forEach((t) => m.set(t.player_id, t.player_name));
    return m;
  }, [data]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <div className="text-sm text-muted">กำลังโหลด...</div>;
  const { board, stats, prizes } = data;
  const total = board.total_sp;
  const isOpen = board.status === "open";

  // Evaluate entry rows.
  const filled = rows.filter((r) => r.slot !== "" || r.number !== "");
  const evaluated = rows.map((r, i) => {
    const slot = r.slot === "" ? null : Number(r.slot);
    const number = r.number === "" ? null : Number(r.number);
    const errs: string[] = [];
    if (slot != null && (!Number.isInteger(slot) || slot < 1 || slot > total)) errs.push(`ใบที่ต้องอยู่ 1-${total}`);
    else if (slot != null && slotMap.has(slot)) errs.push(`ใบที่ ${slot} เปิดไปแล้ว`);
    else if (slot != null && rows.some((o, j) => j < i && Number(o.slot) === slot && o.slot !== "")) errs.push("ใบที่ซ้ำ");
    if (number != null && (!Number.isInteger(number) || number < 1 || number > total)) errs.push(`เลขต้องอยู่ 1-${total}`);
    else if (number != null && numberSet.has(number)) errs.push(`เลข ${number} ออกไปแล้ว`);
    else if (number != null && rows.some((o, j) => j < i && Number(o.number) === number && o.number !== "")) errs.push("เลขซ้ำ");
    const prize = number != null ? prizeByNumber.get(number) || null : null;
    const p = r.pct === "" ? board.sellback_pct : Number(r.pct);
    const eco = number != null ? drawEconomics(board, prize ? prize.value : null, r.resolution, p) : { payout: 0, goods: 0 };
    return { ...r, slotN: slot, numberN: number, prize, errs, eco, complete: slot != null && number != null && !errs.length, pctUsed: p };
  });
  const complete = evaluated.filter((e) => e.complete);
  const n = complete.length;
  const price = priceFor(n, board.price_per_sp, board.promos || []);
  const chargedValue = charged === "" ? price.best : Number(charged.replace(/,/g, "")) || 0;
  const remaining = stats.remainingSp;
  const willComplete = !!stats.lastOne && !stats.lastOneGiven && n > 0 && stats.soldSp + n === total;
  const lastOneEco = willComplete && stats.lastOne ? drawEconomics(board, stats.lastOne.value, lastOneRes, lastOnePct === "" ? board.sellback_pct : Number(lastOnePct)) : { payout: 0, goods: 0 };
  const cashBack = complete.reduce((s, e) => s + e.eco.payout, 0) + lastOneEco.payout;
  const hasErrors = evaluated.some((e) => e.errs.length) || filled.length !== n;

  const updateRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => {
    setRows((rs) => [...rs, newRow()]);
    setActiveRow(rows.length);
    setTimeout(() => slotRefs.current[rows.length]?.focus(), 0);
  };
  const setRowCount = (count: number) => {
    const c = Math.max(1, Math.min(count, remaining || 1));
    setRows((rs) => (rs.length >= c ? rs.slice(0, c) : [...rs, ...Array.from({ length: c - rs.length }, newRow)]));
  };

  const pickSlot = (slot: number) => {
    if (!isOpen || slotMap.has(slot)) return;
    const target = rows[activeRow] && rows[activeRow].slot === "" ? activeRow : rows.findIndex((r) => r.slot === "");
    if (target === -1) {
      setRows((rs) => [...rs, { ...newRow(), slot: String(slot) }]);
      setActiveRow(rows.length);
    } else {
      updateRow(target, { slot: String(slot) });
      setActiveRow(target);
    }
  };

  const reset = () => {
    setRows([newRow()]);
    setActiveRow(0);
    setCharged("");
    setNote("");
    setLastOneRes("keep");
    setLastOnePct("");
  };

  const save = async () => {
    setSaveError(null);
    if (!playerName.trim()) return setSaveError("กรุณาใส่ชื่อผู้เล่น");
    if (!n) return setSaveError("กรอกใบที่และเลขอย่างน้อย 1 แถว");
    if (hasErrors) return setSaveError("มีแถวที่ข้อมูลไม่ครบหรือไม่ถูกต้อง");
    setBusy(true);
    try {
      const res = await api<{ board: BoardData; playerOnBoard: PlayerSummary; lastOneAwarded: boolean; playerId: number }>(
        `/api/boards/${id}/turns`,
        {
          method: "POST",
          json: {
            player: matchedPlayer ? { id: matchedPlayer.id } : { name: playerName.trim() },
            draws: complete.map((e) => ({
              slotNo: e.slotN,
              number: e.numberN,
              resolution: e.resolution,
              sellbackPct: e.prize && e.resolution === "sellback" ? e.pctUsed : null,
            })),
            chargedAmount: charged === "" ? null : chargedValue,
            note: note || null,
            lastOne: willComplete ? { resolution: lastOneRes, sellbackPct: lastOnePct === "" ? null : Number(lastOnePct) } : null,
          },
        }
      );
      setData(res.board);
      const thisTurn = res.board.turns[res.board.turns.length - 1];
      setReceipt({
        text: receiptText(res.board, thisTurn, res.playerOnBoard),
        summary: res.playerOnBoard,
        lastOne: res.lastOneAwarded,
      });
      reset();
      api<PlayerLite[]>("/api/players").then(setPlayers).catch(() => {});
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const voidTurn = async (t: TurnRow) => {
    const reason = prompt(`ยกเลิกรายการของ ${t.player_name} (${t.sp_count} SP)?\nใส่เหตุผล (ไม่บังคับ)`);
    if (reason === null) return;
    try {
      await api(`/api/turns/${t.id}/void`, { method: "POST", json: { reason } });
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const changeResolution = async (d: Draw, resolution: Resolution) => {
    let sellbackPct: number | null = null;
    if (resolution === "sellback") {
      const v = prompt("รับซื้อคืนกี่ %", String(board.sellback_pct));
      if (v === null) return;
      sellbackPct = Number(v);
    }
    try {
      await api(`/api/draws/${d.id}`, { method: "PATCH", json: { resolution, sellbackPct } });
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const liveTurns = data.turns.filter((t) => !t.voided);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/" className="text-xs text-muted hover:text-white">
            ← กระดานทั้งหมด
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-bold">
            {board.name}
            {isOpen ? <RiskBadge risk={stats.risk} /> : <Badge>ปิดแล้ว</Badge>}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="num">{baht(board.price_per_sp)}/SP</span>
            {(board.promos || []).map((p, i) => (
              <Badge key={i} tone="gold">
                {p.label || `${p.sp} SP`} {fmt(p.price)}
              </Badge>
            ))}
            <span>· Buyback {baht(board.buyback_amount)}</span>
            <span>· ขายคืนรางวัล {board.sellback_pct}%</span>
            {board.notes && <span>· {board.notes}</span>}
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/logs?board=${board.id}`} className="btn-ghost">
            Log
          </Link>
          <button className="btn-ghost" onClick={() => setShowSettings(true)}>
            ตั้งค่า
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="ขายแล้ว" value={`${stats.soldSp}/${total} SP`} sub={`เหลือ ${stats.remainingSp} SP`} tone="gold" />
        <Stat label="รายรับ" value={baht(stats.revenue)} sub={stats.discounts ? `ส่วนลดโปร ${baht(stats.discounts)}` : `เฉลี่ย ${baht(stats.avgPricePerSp)}/SP`} />
        <Stat label="จ่ายเงินคืน" value={baht(stats.payouts)} sub={`Buyback ${stats.resolutionCounts.missBuyback} · ขายคืน ${stats.resolutionCounts.hitSellback}`} />
        <Stat label="มูลค่าการ์ดที่ออกไป" value={baht(stats.goodsOut)} sub={`รางวัล ${stats.resolutionCounts.hitKeep} · การ์ดธรรมดา ${stats.resolutionCounts.missKeep}`} />
        <Stat label="กำไรตอนนี้" value={baht(stats.pnl)} tone={stats.pnl >= 0 ? "good" : "bad"} sub={`เงินสดสุทธิ ${baht(stats.cashNet)}`} />
        <Stat label="คาดการณ์เมื่อขายหมด" value={baht(stats.projectedPnl)} tone={stats.projectedPnl >= 0 ? "good" : "bad"} sub={`margin ${pct(stats.projectedMargin, 1)}`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Entry */}
        <section className="card space-y-4 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">บันทึกการจุ่ม</h2>
            {!isOpen && <Badge tone="hit">กระดานปิดแล้ว</Badge>}
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <div>
              <label className="label">ชื่อผู้เล่น</label>
              <input className="field" list="players" value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder="พิมพ์ชื่อ หรือเลือกผู้เล่นเดิม" disabled={!isOpen} />
              <datalist id="players">
                {players.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">จำนวน SP</label>
              <div className="flex items-center gap-1">
                <button className="btn-ghost px-3" onClick={() => setRowCount(rows.length - 1)} disabled={!isOpen}>
                  −
                </button>
                <input className="field num w-16 text-center" value={rows.length} onChange={(e) => setRowCount(Number(e.target.value) || 1)} disabled={!isOpen} />
                <button className="btn-ghost px-3" onClick={() => setRowCount(rows.length + 1)} disabled={!isOpen}>
                  +
                </button>
              </div>
            </div>
          </div>

          {playerName.trim() && (
            <div className="rounded-lg border border-line bg-panel2 px-3 py-2 text-xs">
              {matchedPlayer ? (
                existing && existing.totals.turns > 0 ? (
                  <span>
                    <b className="text-gold">ผู้เล่นเดิมในกระดานนี้</b> · เล่นไปแล้ว {existing.totals.turns} รอบ {existing.totals.sp} SP · จ่าย {baht(existing.totals.spent)} · โดนรางวัล {existing.totals.hits} ใบ · รับเงินคืน {baht(existing.totals.cashBack)}
                  </span>
                ) : (
                  <span className="text-muted">
                    ผู้เล่นเดิม · ยอดสะสมทุกกระดาน {matchedPlayer.sp} SP · {baht(matchedPlayer.spent)}
                  </span>
                )
              ) : (
                <span className="text-muted">ผู้เล่นใหม่ ระบบจะสร้างให้อัตโนมัติตอนบันทึก</span>
              )}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className="w-8">#</th>
                  <th className="w-24">ใบที่</th>
                  <th className="w-24">ได้เลข</th>
                  <th>ผลลัพธ์</th>
                  <th className="w-56">ผู้เล่นเลือก</th>
                  <th className="w-6"></th>
                </tr>
              </thead>
              <tbody>
                {evaluated.map((e, i) => (
                  <tr key={i} className={activeRow === i ? "bg-panel2/60" : ""} onClick={() => setActiveRow(i)}>
                    <td className="num pt-4 text-muted">{i + 1}</td>
                    <td>
                      <input
                        ref={(el) => {
                          slotRefs.current[i] = el;
                        }}
                        className={`field num ${e.errs.some((x) => x.includes("ใบที่")) ? "border-hit" : ""}`}
                        inputMode="numeric"
                        value={e.slot}
                        onFocus={() => setActiveRow(i)}
                        onChange={(ev) => updateRow(i, { slot: ev.target.value.replace(/\D/g, "") })}
                        disabled={!isOpen}
                      />
                    </td>
                    <td>
                      <input
                        className={`field num ${e.errs.some((x) => x.includes("เลข")) ? "border-hit" : ""} ${e.prize ? "border-gold text-gold" : ""}`}
                        inputMode="numeric"
                        value={e.number}
                        onFocus={() => setActiveRow(i)}
                        onChange={(ev) => updateRow(i, { number: ev.target.value.replace(/\D/g, "") })}
                        onKeyDown={(ev) => {
                          if (ev.key === "Enter") {
                            ev.preventDefault();
                            if (i === rows.length - 1) addRow();
                            else slotRefs.current[i + 1]?.focus();
                          }
                        }}
                        disabled={!isOpen}
                      />
                    </td>
                    <td className="pt-3.5">
                      {e.errs.length ? (
                        <span className="text-xs text-hit">{e.errs[0]}</span>
                      ) : e.prize ? (
                        <span className="text-sm">
                          <span className="font-semibold text-hit">โดนรางวัล!</span> {e.prize.name}{" "}
                          <span className="num text-gold">{baht(e.prize.value)}</span>
                        </span>
                      ) : e.numberN != null ? (
                        <span className="text-xs text-muted">ไม่โดนรางวัล (การ์ด PSA 10)</span>
                      ) : null}
                    </td>
                    <td>
                      {e.numberN != null && !e.errs.length && (
                        <div className="flex items-center gap-1">
                          <select className="field" value={e.resolution} onChange={(ev) => updateRow(i, { resolution: ev.target.value as Resolution })}>
                            {e.prize ? (
                              <>
                                <option value="keep">รับการ์ดรางวัล</option>
                                <option value="sellback">ขายคืนร้าน</option>
                              </>
                            ) : (
                              <>
                                <option value="keep">รับการ์ด PSA 10</option>
                                <option value="buyback">Buyback {fmt(board.buyback_amount)}</option>
                              </>
                            )}
                          </select>
                          {e.prize && e.resolution === "sellback" && (
                            <>
                              <input className="field num w-16" value={e.pct} placeholder={String(board.sellback_pct)} onChange={(ev) => updateRow(i, { pct: ev.target.value.replace(/[^\d.]/g, "") })} />
                              <span className="text-xs text-muted">%</span>
                            </>
                          )}
                        </div>
                      )}
                      {e.eco.payout > 0 && <div className="num mt-1 text-[11px] text-good">ร้านจ่ายคืน {baht(e.eco.payout)}</div>}
                    </td>
                    <td className="pt-3.5">
                      {rows.length > 1 && (
                        <button className="text-xs text-muted hover:text-hit" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn-ghost text-xs" onClick={addRow} disabled={!isOpen || rows.length >= remaining}>
            + เพิ่มแถว (Enter ที่ช่องเลข)
          </button>

          {willComplete && stats.lastOne && (
            <div className="rounded-lg border border-gold/50 bg-gold/10 p-3 text-sm">
              <div className="font-semibold text-gold">🏆 รอบนี้ปิดกระดาน ผู้เล่นได้ LAST ONE: {stats.lastOne.name} ({baht(stats.lastOne.value)})</div>
              <div className="mt-2 flex items-center gap-2">
                <select className="field w-auto" value={lastOneRes} onChange={(e) => setLastOneRes(e.target.value as Resolution)}>
                  <option value="keep">รับการ์ด</option>
                  <option value="sellback">ขายคืนร้าน</option>
                </select>
                {lastOneRes === "sellback" && (
                  <>
                    <input className="field num w-16" value={lastOnePct} placeholder={String(board.sellback_pct)} onChange={(e) => setLastOnePct(e.target.value.replace(/[^\d.]/g, ""))} />
                    <span className="text-xs text-muted">%</span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Pricing */}
          <div className="num grid gap-3 rounded-xl border border-line bg-panel2 p-3 text-sm md:grid-cols-2">
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-muted">ราคาเต็ม {n} SP</span>
                <span>{baht(price.list)}</span>
              </div>
              {price.saved > 0 && (
                <div className="flex justify-between text-good">
                  <span>{price.label}</span>
                  <span>−{baht(price.saved)}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">ยอดที่เก็บ</span>
                <input className="field num w-36 text-right font-semibold" value={charged === "" ? (price.best ? price.best.toLocaleString("en-US") : "") : charged} onChange={(e) => setCharged(e.target.value.replace(/[^\d,]/g, ""))} placeholder="0" />
              </div>
              {charged !== "" && Number(charged.replace(/,/g, "")) !== price.best && (
                <button className="text-[11px] text-muted underline" onClick={() => setCharged("")}>
                  ใช้ราคาที่ระบบคำนวณ ({fmt(price.best)})
                </button>
              )}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-muted">ร้านจ่ายคืน (Buyback/ขายคืน)</span>
                <span className="text-good">{baht(cashBack)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-1 text-base font-semibold">
                <span>{chargedValue - cashBack >= 0 ? "ผู้เล่นต้องจ่ายสุทธิ" : "ร้านต้องจ่ายผู้เล่นสุทธิ"}</span>
                <span className="text-gold">{baht(Math.abs(chargedValue - cashBack))}</span>
              </div>
              <input className="field mt-1 text-xs" value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุ (เช่น โอนแล้ว / ไลฟ์ TikTok)" />
            </div>
          </div>

          <ErrorBox error={saveError} />
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={reset} disabled={busy}>
              ล้างฟอร์ม
            </button>
            <button className="btn-gold" onClick={save} disabled={busy || !isOpen || !n}>
              {busy ? "กำลังบันทึก..." : `บันทึก ${n} SP`}
            </button>
          </div>

          {receipt && <Receipt receipt={receipt} onClose={() => setReceipt(null)} />}
        </section>

        {/* Board grid + risk */}
        <div className="space-y-5">
          <section className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">กระดาน</h2>
              <span className="text-xs text-muted">คลิกช่องว่างเพื่อใส่ "ใบที่" ในแถวที่เลือก</span>
            </div>
            <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${total > 100 ? 20 : 10}, minmax(0, 1fr))` }}>
              {Array.from({ length: total }, (_, i) => i + 1).map((slot) => {
                const d = slotMap.get(slot);
                const pending = rows.some((r) => Number(r.slot) === slot);
                const prize = d?.prize_id ? prizeById.get(d.prize_id) : null;
                return (
                  <button
                    key={slot}
                    title={d ? `ใบที่ ${slot} → เลข ${d.number}${prize ? ` · ${prize.name}` : ""} · ${playerById.get(d.player_id) || ""}` : `ใบที่ ${slot}`}
                    onClick={() => pickSlot(slot)}
                    className={`num relative aspect-square rounded-md border text-[11px] leading-none transition ${
                      d
                        ? prize
                          ? "border-hit bg-hit/25 font-bold text-white"
                          : "border-line bg-panel2 text-muted/60"
                        : pending
                          ? "border-gold bg-gold/20 text-gold"
                          : "border-line hover:border-gold/70"
                    }`}
                  >
                    {d ? (
                      <span className="flex h-full flex-col items-center justify-center">
                        <span className="text-[9px] opacity-60">{slot}</span>
                        <span>{d.number}</span>
                      </span>
                    ) : (
                      slot
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex gap-4 text-[11px] text-muted">
              <span>เลขเล็ก = ใบที่ · เลขใหญ่ = เลขที่ได้</span>
              <span className="text-hit">■ โดนรางวัล</span>
            </div>
          </section>

          <section className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">ประเมินความเสี่ยง</h2>
              <HeatTag heat={stats.heat} />
            </div>
            <div className="num grid grid-cols-2 gap-3 text-sm">
              <Metric label="รางวัลที่เหลือ" value={`${stats.remainingPrizes.length} ใบ · ${baht(stats.remainingPrizeValue)}`} />
              <Metric label="โอกาส SP ถัดไปโดนรางวัล" value={pct(stats.hitChanceNext, 1)} sub={`รางวัลใหญ่ (≥${fmt(stats.bigThreshold)}) ${pct(stats.bigChanceNext, 1)}`} />
              <Metric label="มูลค่าที่ผู้เล่นได้เฉลี่ย/SP" value={baht(stats.playerEvPerSp)} sub={`${pct(stats.playerEvRatio)} ของราคา · ${pct(stats.heatIndex)} ของตอนเปิดกระดาน`} />
              <Metric label={`ทดสอบ: ${stats.stressK} SP ถัดไปออกรางวัลใหญ่สุดติดกัน`} value={baht(stats.stressPnl)} tone={stats.stressPnl >= 0 ? "good" : "bad"} sub="กำไรที่จะเหลือ" />
              <Metric label="แผนตอนเปิดกระดาน" value={baht(stats.planPnl)} sub={`margin ${pct(stats.planMargin, 1)}`} />
              <Metric label="LAST ONE" value={stats.lastOne ? (stats.lastOneGiven ? "แจกแล้ว" : baht(stats.lastOne.value)) : "-"} sub={stats.lastOne?.name} />
            </div>
            {stats.reasons.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-warn">
                {stats.reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">การ์ดรางวัล</h2>
            <div className="space-y-1">
              {prizes.map((p) => {
                const d = live.find((x) => x.prize_id === p.id);
                return (
                  <div key={p.id} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm ${d ? "opacity-50" : ""}`}>
                    <div className="flex items-center gap-2">
                      <span className="num w-12 text-xs text-gold">{p.is_last_one ? "LAST" : `No.${p.number}`}</span>
                      <span className={d ? "line-through" : ""}>{p.name}</span>
                    </div>
                    <div className="num flex items-center gap-2 text-xs">
                      {d && (
                        <span className="text-hit">
                          {playerById.get(d.player_id)} · {resolutionLabel(true, d.resolution)}
                        </span>
                      )}
                      <span className={p.value ? "" : "text-warn"}>{p.value ? fmt(p.value) : "ยังไม่ใส่มูลค่า"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* History */}
      <section className="card p-4">
        <h2 className="mb-3 font-semibold">ประวัติการจุ่ม ({liveTurns.length} รอบ)</h2>
        <div className="overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th>เวลา</th>
                <th>ผู้เล่น</th>
                <th>SP</th>
                <th>เก็บเงิน</th>
                <th>รายการ (ใบที่ → เลข)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {[...data.turns].reverse().map((t) => (
                <tr key={t.id} className={t.voided ? "opacity-40" : ""}>
                  <td className="whitespace-nowrap text-xs text-muted">{thaiDate(t.created_at)}</td>
                  <td className="whitespace-nowrap">
                    <Link href={`/players/${t.player_id}`} className="hover:text-gold">
                      {t.player_name}
                    </Link>
                    {t.voided && <Badge tone="hit">ยกเลิก</Badge>}
                  </td>
                  <td className="num">{t.sp_count}</td>
                  <td className="num whitespace-nowrap">
                    {fmt(t.charged_amount)}
                    {t.promo_label && <div className="text-[10px] text-good">{t.promo_label}</div>}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {data.draws
                        .filter((d) => d.turn_id === t.id)
                        .map((d) => {
                          const prize = d.prize_id ? prizeById.get(d.prize_id) : null;
                          return (
                            <div key={d.id} className={`rounded-lg border px-2 py-1 text-xs ${prize ? "border-hit/60 bg-hit/10" : "border-line"}`}>
                              {d.kind === "last_one" ? <b className="text-gold">LAST ONE</b> : <span className="num">{d.slot_no}→{d.number}</span>}
                              {prize && <span className="ml-1 text-hit">{prize.name}</span>}
                              {!t.voided ? (
                                <select
                                  className="ml-1 bg-transparent text-[11px] text-muted outline-none"
                                  value={d.resolution}
                                  onChange={(e) => changeResolution(d, e.target.value as Resolution)}
                                >
                                  {prize ? (
                                    <>
                                      <option value="keep">รับการ์ด</option>
                                      <option value="sellback">ขายคืน{d.sellback_pct ? ` ${d.sellback_pct}%` : ""}</option>
                                    </>
                                  ) : (
                                    <>
                                      <option value="keep">รับการ์ด</option>
                                      <option value="buyback">Buyback</option>
                                    </>
                                  )}
                                </select>
                              ) : (
                                <span className="ml-1 text-muted">{resolutionLabel(!!prize, d.resolution)}</span>
                              )}
                            </div>
                          );
                        })}
                    </div>
                    {t.note && <div className="mt-1 text-[11px] text-muted">{t.note}</div>}
                  </td>
                  <td>
                    {!t.voided && (
                      <button className="text-xs text-muted hover:text-hit" onClick={() => voidTurn(t)}>
                        ยกเลิก
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.turns.length && <p className="py-6 text-center text-sm text-muted">ยังไม่มีการจุ่ม</p>}
        </div>
      </section>

      {showSettings && (
        <BoardSettings
          data={data}
          onClose={() => setShowSettings(false)}
          onSaved={(d) => {
            setData(d as BoardData);
          }}
          reload={load}
        />
      )}
    </div>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg bg-panel2 px-3 py-2">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`font-semibold ${tone === "good" ? "text-good" : tone === "bad" ? "text-hit" : ""}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

function receiptText(b: BoardData, turn: TurnRow, onBoard: PlayerSummary) {
  const prizeById = new Map(b.prizes.map((p) => [p.id, p]));
  const draws = b.draws.filter((d) => d.turn_id === turn.id);
  const lines = [
    `สรุปการจุ่ม · ${b.board.name}`,
    `ผู้เล่น: ${turn.player_name}`,
    `จุ่ม ${turn.sp_count} SP${turn.promo_label ? ` (${turn.promo_label})` : ""}`,
    `ยอดชำระ ${fmt(turn.charged_amount)} บาท${turn.list_amount > turn.charged_amount ? ` (ประหยัด ${fmt(turn.list_amount - turn.charged_amount)})` : ""}`,
    "",
  ];
  for (const d of draws) {
    const p = d.prize_id ? prizeById.get(d.prize_id) : null;
    const head = d.kind === "last_one" ? "🏆 LAST ONE" : `ใบที่ ${d.slot_no} → เลข ${d.number}`;
    const body = p ? `🎉 ${p.name} (${fmt(p.value)})` : "การ์ด PSA 10";
    const res = resolutionLabel(!!p, d.resolution) + (d.payout ? ` รับ ${fmt(d.payout)} บาท` : "");
    lines.push(`${head} · ${body} · ${res}`);
  }
  const cash = draws.reduce((s, d) => s + d.payout, 0);
  if (cash) lines.push("", `ร้านจ่ายคืนรอบนี้ ${fmt(cash)} บาท · สุทธิผู้เล่นจ่าย ${fmt(turn.charged_amount - cash)} บาท`);
  const t = onBoard.totals;
  if (t.turns > 1) lines.push("", `ยอดสะสมกระดานนี้: ${t.turns} รอบ · ${t.sp} SP · จ่าย ${fmt(t.spent)} · โดน ${t.hits} ใบ · รับเงินคืน ${fmt(t.cashBack)}`);
  return lines.join("\n");
}

function Receipt({ receipt, onClose }: { receipt: { text: string; summary: PlayerSummary; lastOne: boolean }; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-gold/50 bg-gold/5 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold text-gold">บันทึกแล้ว · สรุปสำหรับผู้เล่น</span>
        <div className="flex gap-2">
          <button
            className="btn-ghost px-2 py-1 text-xs"
            onClick={async () => {
              await navigator.clipboard.writeText(receipt.text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "คัดลอกแล้ว ✓" : "คัดลอกข้อความ"}
          </button>
          <Link href={`/players/${receipt.summary.player.id}`} className="btn-ghost px-2 py-1 text-xs">
            ดูผู้เล่น
          </Link>
          <button className="text-xs text-muted" onClick={onClose}>
            ปิด
          </button>
        </div>
      </div>
      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{receipt.text}</pre>
    </div>
  );
}
