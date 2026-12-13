"use client";
// Excel-style entry: one row per envelope. Type the player's name and the number, press Enter: saved.
import { useEffect, useMemo, useRef, useState } from "react";
import { fmt, fromSlot, perRow, resolutionLabel, type Draw, type Resolution } from "@/lib/calc";
import { api } from "@/components/ui";
import type { BoardData } from "./types";

type Draft = { name: string; number: string };
type View = "all" | "open" | "done";

export function EntryGrid({
  data,
  players,
  onSaved,
  reload,
}: {
  data: BoardData;
  players: string[];
  onSaved: (d: BoardData) => void;
  reload: () => Promise<void>;
}) {
  const { board, prizes, draws, turns } = data;
  const per = perRow(board);
  const total = board.total_sp;
  // Refills: the same envelope and number may come up again (board setting, on by default).
  const repeat = board.allow_repeat !== false;
  const isOpen = board.status === "open";

  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [saving, setSaving] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [view, setView] = useState<View>("all");
  const [missDefault, setMissDefault] = useState<Resolution>("keep");
  const [lastName, setLastName] = useState("");
  const [focusSlot, setFocusSlot] = useState<number | null>(null);
  const [quick, setQuick] = useState({ name: "", row: "", env: "", number: "" });
  const [quickMsg, setQuickMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [buyQty, setBuyQty] = useState("");
  const [fill, setFill] = useState<Record<number, { row: string; env: string; number: string }>>({});
  const qEnv = useRef<HTMLInputElement | null>(null);
  const qName = useRef<HTMLInputElement | null>(null);
  const nameRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const numRefs = useRef<Record<number, HTMLInputElement | null>>({});

  useEffect(() => {
    try {
      const v = localStorage.getItem("bb.missDefault");
      if (v === "buyback" || v === "keep") setMissDefault(v);
    } catch {}
  }, []);

  const live = useMemo(() => draws.filter((d) => !d.voided), [draws]);
  const bySlot = useMemo(() => new Map(live.filter((d) => d.slot_no != null).map((d) => [d.slot_no!, d])), [live]);
  const usedNumbers = useMemo(() => new Set(live.map((d) => d.number)), [live]);
  const prizeByNumber = useMemo(() => new Map(prizes.filter((p) => !p.is_last_one).map((p) => [p.number!, p])), [prizes]);
  const prizeById = useMemo(() => new Map(prizes.map((p) => [p.id, p])), [prizes]);
  const nameByTurn = useMemo(() => new Map(turns.map((t) => [t.id, t.player_name])), [turns]);
  const lastOne = live.find((d) => d.kind === "last_one");
  const maxRowCount = Math.ceil(total / per);

  const recent = [...live].filter((d) => d.kind === "draw").sort((a, b) => {
    // Bought-but-not-keyed rows stay on top until their numbers are in.
    const pa = a.number == null ? 1 : 0, pb = b.number == null ? 1 : 0;
    return pb - pa || b.id - a.id;
  });
  const pending = useMemo(() => live.filter((d) => d.kind === "draw" && d.number == null).sort((a, b) => a.id - b.id), [live]);
  const pendingByName = useMemo(() => {
    const m = new Map<string, Draw[]>();
    for (const d of pending) {
      const n = nameByTurn.get(d.turn_id) || "";
      m.set(n, [...(m.get(n) || []), d]);
    }
    return m;
  }, [pending, nameByTurn]);
  const soldCount = live.filter((d) => d.kind === "draw").length;
  const nextOpen = (after: number) => {
    for (let s = after + 1; s <= total; s++) if (!bySlot.has(s)) return s;
    for (let s = 1; s < after; s++) if (!bySlot.has(s)) return s;
    return null;
  };

  const setDraft = (slot: number, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [slot]: { name: d[slot]?.name ?? "", number: d[slot]?.number ?? "", ...patch } }));

  const numberError = (v: number) => {
    if (!v) return null;
    if (v < 1 || v > total) return `เลขต้องอยู่ 1-${total}`;
    if (!repeat && usedNumbers.has(v)) {
      const d = live.find((x) => x.number === v);
      return `เลข ${v} ออกไปแล้ว (${nameByTurn.get(d!.turn_id) || ""})`;
    }
    return null;
  };
  const draftError = (slot: number) => {
    const n = drafts[slot]?.number;
    if (!n) return null;
    const v = Number(n);
    if (v < 1 || v > total) return `เลขต้องอยู่ 1-${total}`;
    if (!repeat && usedNumbers.has(v)) {
      const d = live.find((x) => x.number === v);
      return `เลข ${v} ออกไปแล้ว (${nameByTurn.get(d!.turn_id) || ""})`;
    }
    return null;
  };
  // Shown after saving when an envelope or number was used before (a refill).
  const refillNote = (slot: number, number: number) =>
    repeat && (bySlot.has(slot) || usedNumbers.has(number)) ? " · เติมซ้ำ (ซองหรือเลขนี้เคยออกแล้ว)" : "";

  const save = async (slot: number, override?: Draft) => {
    const dr = override || drafts[slot];
    // Empty name = same player as the last saved envelope (shown faintly in the cell).
    const name = (dr?.name || "").trim() || lastName;
    const number = Number(dr?.number);
    if (!name) return nameRefs.current[slot]?.focus();
    if (!number) return numRefs.current[slot]?.focus();
    const err = override ? numberError(number) : draftError(slot);
    if (err) {
      if (override) setQuickMsg({ text: err, bad: true });
      return setErrors((e) => ({ ...e, [slot]: err }));
    }
    const hit = prizeByNumber.has(number);
    setSaving(slot);
    setErrors((e) => ({ ...e, [slot]: "" }));
    const waiting = pendingByName.get(name);
    if (override && waiting?.length) {
      try {
        const r = await api<{ board: BoardData }>(`/api/draws/${waiting[0].id}`, { method: "PATCH", json: { slotNo: slot, number, resolution: hit ? "keep" : missDefault } });
        onSaved(r.board);
        setLastName(name);
        const left = waiting.length - 1;
        setQuickMsg({
          text: `คีย์เลขให้ ${name}: ${maxRowCount > 1 ? `แถว ${fromSlot(slot, per).row} ซอง ${fromSlot(slot, per).env}` : `ซอง ${slot}`} → เลข ${number}${hit ? ` 🎉 ${prizeByNumber.get(number)!.name}` : ""}${left ? ` · ยังรอคีย์อีก ${left} ซอง` : " · คีย์ครบแล้ว"}`,
          bad: false,
        });
      } catch (e) {
        setQuickMsg({ text: (e as Error).message, bad: true });
      } finally {
        setSaving(null);
      }
      return;
    }
    try {
      const res = await api<{ board: BoardData }>(`/api/boards/${board.id}/turns`, {
        method: "POST",
        json: {
          player: { name },
          draws: [{ slotNo: slot, number, resolution: hit ? "keep" : missDefault }],
        },
      });
      onSaved(res.board);
      setDrafts((d) => {
        const c = { ...d };
        delete c[slot];
        return c;
      });
      setLastName(name);
      if (override) {
        setQuickMsg({ text: `บันทึกแล้ว: ${name} ${Math.ceil(total / per) > 1 ? `แถว ${fromSlot(slot, per).row} ซอง ${fromSlot(slot, per).env}` : `ซอง ${slot}`} → เลข ${number}${hit ? ` 🎉 ${prizeByNumber.get(number)!.name}` : ""}${refillNote(slot, number)}`, bad: false });
        return;
      }
      // Jump to the next free envelope; leaving the name empty keeps the same player.
      const nx = nextOpen(slot);
      if (nx) {
        setFocusSlot(nx);
        setTimeout(() => numRefs.current[nx]?.focus(), 30);
      }
    } catch (e) {
      setErrors((x) => ({ ...x, [slot]: (e as Error).message }));
      if (override) setQuickMsg({ text: (e as Error).message, bad: true });
    } finally {
      setSaving(null);
    }
  };

  const buy = async () => {
    const name = quick.name.trim();
    const n = Number(buyQty);
    if (!name) {
      setQuickMsg({ text: "ใส่ชื่อผู้เล่นก่อน", bad: true });
      return qName.current?.focus();
    }
    if (!n) return setQuickMsg({ text: "ใส่จำนวนจุ่มที่ซื้อ", bad: true });
    if (n > total - soldCount) return setQuickMsg({ text: `กระดานเหลือแค่ ${total - soldCount} ซอง`, bad: true });
    setSaving(-1);
    try {
      const res = await api<{ board: BoardData }>(`/api/boards/${board.id}/turns`, {
        method: "POST",
        json: { player: { name }, draws: Array.from({ length: n }, () => ({ slotNo: null, number: null, resolution: missDefault })) },
      });
      onSaved(res.board);
      setLastName(name);
      setBuyQty("");
      setQuickMsg({ text: `บันทึกแล้ว: ${name} ซื้อ ${n} จุ่ม · คีย์ซอง+เลขทีหลังได้ที่แถบเดิม (ใส่ชื่อ ${name}) หรือในตารางด้านล่าง`, bad: false });
    } catch (e) {
      setQuickMsg({ text: (e as Error).message, bad: true });
    } finally {
      setSaving(null);
    }
  };

  const fillRow = async (d: Draw) => {
    const f = fill[d.id] || { row: "", env: "", number: "" };
    const env = Number(f.env), number = Number(f.number);
    const row = f.row ? Number(f.row) : null;
    if (!env || !number) return setErrors((x) => ({ ...x, [-d.id]: "ใส่ซองกับเลข" }));
    const slot = row ? (row - 1) * per + env : env;
    const err =
      slot > total || (row && (row > maxRowCount || env > per))
        ? `กระดานมี ${maxRowCount} แถว แถวละ ${per} ซอง`
        : !repeat && bySlot.has(slot)
          ? `${fromSlotText(slot, per)} เปิดไปแล้ว`
          : numberError(number);
    if (err) return setErrors((x) => ({ ...x, [-d.id]: err }));
    try {
      const r = await api<{ board: BoardData }>(`/api/draws/${d.id}`, { method: "PATCH", json: { slotNo: slot, number } });
      setFill((x) => {
        const c = { ...x };
        delete c[d.id];
        return c;
      });
      setErrors((x) => ({ ...x, [-d.id]: "" }));
      onSaved(r.board);
    } catch (e) {
      setErrors((x) => ({ ...x, [-d.id]: (e as Error).message }));
    }
  };

  const changeResolution = async (d: Draw, resolution: Resolution) => {
    let sellbackPct: number | null = null;
    if (resolution === "sellback") {
      const v = prompt("รับซื้อคืนกี่ % ของมูลค่าการ์ด", String(board.sellback_pct));
      if (v === null) return;
      sellbackPct = Number(v);
    }
    await api(`/api/draws/${d.id}`, { method: "PATCH", json: { resolution, sellbackPct } }).catch((e) => alert(e.message));
    reload();
  };

  const remove = async (d: Draw) => {
    const t = turns.find((x) => x.id === d.turn_id);
    const many = (t?.sp_count || 1) > 1;
    if (!confirm(`ลบ ${d.number == null ? "ซองที่รอคีย์เลข" : `${fromSlotText(d.slot_no!, per)} → เลข ${d.number}`} ของ ${nameByTurn.get(d.turn_id)}?${many ? `\n(รายการนี้บันทึกพร้อมกัน ${t!.sp_count} ซอง จะถูกลบทั้งชุด)` : ""}`))
      return;
    await api(`/api/turns/${d.turn_id}/void`, { method: "POST", json: { reason: "ลบจากตาราง" } }).catch((e) => alert(e.message));
    reload();
  };

  const resolutionSelect = (d: Draw) => {
    const hit = d.prize_id != null;
    return (
      <select
        className="w-full rounded-md border border-line bg-panel2 px-2 py-1 text-xs"
        value={d.resolution}
        onChange={(e) => changeResolution(d, e.target.value as Resolution)}
        disabled={!isOpen && false}
      >
        {hit ? (
          <>
            <option value="keep">รับการ์ด</option>
            <option value="sellback">ขายคืน{d.sellback_pct ? ` ${d.sellback_pct}%` : ""}</option>
          </>
        ) : (
          <>
            <option value="keep">รับการ์ด</option>
            <option value="buyback">Buyback {fmt(board.buyback_amount)}</option>
          </>
        )}
      </select>
    );
  };

  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">คีย์การจุ่ม</h2>
          <p className="text-xs text-muted">
            ขายแล้ว {soldCount}/{total} ซอง{pending.length ? <span className="text-gold"> · รอคีย์เลข {pending.length}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1 text-muted">
            ใบไม่โดนเริ่มต้นเป็น
            <select
              className="rounded-md border border-line bg-panel2 px-2 py-1"
              value={missDefault}
              onChange={(e) => {
                setMissDefault(e.target.value as Resolution);
                try {
                  localStorage.setItem("bb.missDefault", e.target.value);
                } catch {}
              }}
            >
              <option value="keep">รับการ์ด</option>
              <option value="buyback">Buyback</option>
            </select>
          </label>
        </div>
      </div>


      {isOpen && (
        <div className="mb-4 rounded-xl border border-gold/50 bg-gold/5 p-3">
          <div className="mb-2 text-sm font-semibold text-gold">คีย์ด่วน</div>
          <form
            className="grid grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto] items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = quick.name.trim();
              if (!name) return qName.current?.focus();
              const env = Number(quick.env), number = Number(quick.number);
              if (!env || !number) return setQuickMsg({ text: "กรอกซองที่ และเลขที่ได้", bad: true });
              // Row may be left empty: then "ซองที่" counts across the whole board (handy for one-row boards).
              const row = quick.row ? Number(quick.row) : null;
              if (row && (row > Math.ceil(total / per) || env > per)) return setQuickMsg({ text: `มี ${Math.ceil(total / per)} แถว แถวละ ${per} ซอง`, bad: true });
              const slot = row ? (row - 1) * per + env : env;
              if (slot > total) return setQuickMsg({ text: `กระดานมี ${total} ซอง`, bad: true });
              if (!repeat && bySlot.has(slot)) return setQuickMsg({ text: `${maxRowCount > 1 ? `แถว ${fromSlot(slot, per).row} ` : ""}ซอง ${maxRowCount > 1 ? fromSlot(slot, per).env : slot} เปิดไปแล้ว (${nameByTurn.get(bySlot.get(slot)!.turn_id)})`, bad: true });
              await save(slot, { name, number: String(number) });
              setQuick((q) => ({ ...q, env: "", number: "" }));
              setTimeout(() => qEnv.current?.focus(), 30);
            }}
          >
            {(
              [
                ["name", "ชื่อผู้เล่น", "เช่น พี่ต้นไม้"],
                ["row", maxRowCount > 1 ? "แถว (เว้นได้)" : "แถว (ไม่ต้องใส่)", maxRowCount > 1 ? "1" : "-"],
                ["env", "ซองที่", "5"],
                ["number", "ได้เลข", "91"],
              ] as const
            ).map(([k, label, ph]) => (
              <label key={k} className="block">
                <span className="label">{label}</span>
                <input
                  ref={k === "env" ? qEnv : k === "name" ? qName : undefined}
                  list={k === "name" ? "bb-players" : undefined}
                  inputMode={k === "name" ? undefined : "numeric"}
                  className={`field ${k === "name" ? "" : "num text-center"} ${
                    k === "number" && quick.number && prizeByNumber.has(Number(quick.number)) ? "border-gold text-gold" : ""
                  }`}
                  placeholder={ph}
                  value={quick[k]}
                  onChange={(e) => {
                    setQuickMsg(null);
                    setQuick({ ...quick, [k]: k === "name" ? e.target.value : e.target.value.replace(/\D/g, "") });
                  }}
                />
              </label>
            ))}
            <button className="btn-gold h-[38px]" disabled={saving !== null}>
              บันทึก ↵
            </button>
          </form>
          <div className="mt-2 min-h-5 text-xs">
            {quickMsg ? (
              <span key={quickMsg.text} className={quickMsg.bad ? "text-hit" : quickMsg.text.includes("🎉") ? "hit-pop inline-block bg-gold px-2 py-1 font-bold text-ink" : "text-good"}>{quickMsg.text}</span>
            ) : quick.number && numberError(Number(quick.number)) ? (
              <span className="text-hit">{numberError(Number(quick.number))}</span>
            ) : quick.number && prizeByNumber.has(Number(quick.number)) ? (
              <span>
                <b className="text-hit">โดนรางวัล!</b> {prizeByNumber.get(Number(quick.number))!.name}{" "}
                <span className="num text-gold">{fmt(prizeByNumber.get(Number(quick.number))!.value)}</span>
              </span>
            ) : (
              <span className="text-muted">กด Enter เพื่อบันทึก · ชื่อกับแถวจะค้างไว้ให้ คนเดิมจุ่มต่อพิมพ์แค่ ซอง + เลข · เว้นแถวว่าง = นับซองรวมทั้งกระดาน (1-{total})</span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-gold/30 pt-3">
            <span className="text-sm font-semibold">ซื้อไว้ก่อน คีย์เลขทีหลัง:</span>
            <span className="text-sm text-muted">{quick.name.trim() || "(ใส่ชื่อในช่องด้านบน)"} ซื้อ</span>
            <input
              inputMode="numeric"
              className="field num w-20 text-center"
              placeholder="3"
              value={buyQty}
              onChange={(e) => {
                setQuickMsg(null);
                setBuyQty(e.target.value.replace(/\D/g, ""));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  buy();
                }
              }}
            />
            <span className="text-sm text-muted">จุ่ม</span>
            {[3, 5, 10].map((k) => (
              <button
                key={k}
                type="button"
                className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${buyQty === String(k) ? "border-gold bg-gold text-ink" : "border-line"}`}
                onClick={() => {
                  setQuickMsg(null);
                  setBuyQty(String(k));
                }}
              >
                {k}
              </button>
            ))}
            <button type="button" className="btn-ghost border-gold/60 text-gold" disabled={saving !== null} onClick={buy}>
              บันทึกยอดซื้อ
            </button>
          </div>
          {pendingByName.size > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted">รอคีย์เลข (กดชื่อเพื่อคีย์ต่อ):</span>
              {[...pendingByName.entries()].map(([n, list]) => (
                <button
                  key={n}
                  type="button"
                  className="rounded-full border border-gold/60 bg-gold/15 px-2.5 py-1 font-semibold text-gold"
                  onClick={() => {
                    setQuick((q) => ({ ...q, name: n }));
                    setTimeout(() => qEnv.current?.focus(), 30);
                  }}
                >
                  {n} · {list.length} ซอง
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <datalist id="bb-players">
        {players.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      <div className="mb-1.5 text-xs font-medium text-muted">รายการที่บันทึกแล้ว (ล่าสุดอยู่บน)</div>
      <div className="max-h-[60vh] overflow-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-panel">
            <tr className="text-left text-xs text-muted">
              <th className="w-28 px-2 py-2">ซอง</th>
              <th className="px-2 py-2">ผู้เล่น</th>
              <th className="w-20 px-2 py-2">ได้เลข</th>
              <th className="px-2 py-2">ผล</th>
              <th className="w-36 px-2 py-2">ผู้เล่นเลือก</th>
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody>
            {recent.map((d) => {
              if (d.number == null) {
                const f = fill[d.id] || { row: "", env: "", number: "" };
                const set = (k: "row" | "env" | "number", v: string) => setFill((x) => ({ ...x, [d.id]: { ...f, [k]: v.replace(/\D/g, "") } }));
                const box = (k: "row" | "env" | "number", ph: string, w: string) => (
                  <input
                    inputMode="numeric"
                    className={`num rounded-md border border-gold/50 bg-panel2 px-1.5 py-1 text-center text-sm ${w}`}
                    placeholder={ph}
                    value={f[k]}
                    onChange={(e) => set(k, e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && fillRow(d)}
                  />
                );
                return (
                  <tr key={d.id} className="border-t border-line/60 bg-gold/5">
                    <td className="px-2 py-1.5" colSpan={1}>
                      <div className="flex items-center gap-1">
                        {maxRowCount > 1 && box("row", "แถว", "w-12")}
                        {box("env", "ซอง", "w-12")}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">{nameByTurn.get(d.turn_id)}</td>
                    <td className="px-2 py-1.5">{box("number", "เลข", "w-14")}</td>
                    <td className="px-2 py-1.5 text-xs" colSpan={2}>
                      <div className="flex items-center gap-2">
                        <button className="btn-gold px-2 py-1 text-xs" onClick={() => fillRow(d)}>
                          บันทึกเลข
                        </button>
                        <span className={errors[-d.id] ? "text-hit" : "font-semibold text-gold"}>{errors[-d.id] || "ซื้อแล้ว · รอคีย์เลข"}</span>
                      </div>
                    </td>
                    <td className="px-1">
                      <button className="text-xs text-muted hover:text-hit" title="ลบรายการนี้" onClick={() => remove(d)}>
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              }
              const prize = d.prize_id ? prizeById.get(d.prize_id) : null;
              const { row, env } = fromSlot(d.slot_no!, per);
              return (
                <tr key={d.id} className={`border-t border-line/60 ${prize ? "bg-hit/10" : ""}`}>
                  <td className="num whitespace-nowrap px-2 py-1.5 text-xs">
                    แถว {row} ซอง {env}
                  </td>
                  <td className="px-2 py-1.5">{nameByTurn.get(d.turn_id)}</td>
                  <td className={`num px-2 py-1.5 font-semibold ${prize ? "text-hit" : ""}`}>{d.number}</td>
                  <td className="px-2 py-1.5 text-xs">
                    {prize ? (
                      <span>
                        <b className="text-hit">โดน!</b> {prize.name} <span className="num text-gold">{fmt(prize.value)}</span>
                      </span>
                    ) : (
                      <span className="text-muted">ไม่โดน</span>
                    )}
                  </td>
                  <td className="px-2 py-1">
                    {resolutionSelect(d)}
                    {d.payout > 0 && <div className="num mt-0.5 text-xs text-good">ร้านจ่ายคืน {fmt(d.payout)}</div>}
                  </td>
                  <td className="px-1">
                    <button className="text-xs text-muted hover:text-hit" title="ลบรายการนี้" onClick={() => remove(d)}>
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
            {lastOne && (
              <tr className="border-t border-gold/50 bg-gold/10">
                <td className="px-2 py-2 text-xs font-bold text-gold">LAST ONE</td>
                <td className="px-2 py-2">{nameByTurn.get(lastOne.turn_id)}</td>
                <td></td>
                <td className="px-2 py-2 text-xs">
                  {prizeById.get(lastOne.prize_id!)?.name} <span className="num text-gold">{fmt(prizeById.get(lastOne.prize_id!)?.value)}</span>
                </td>
                <td className="px-2 py-1">{resolutionSelect(lastOne)}</td>
                <td></td>
              </tr>
            )}
          </tbody>
        </table>
        {!recent.length && <p className="py-8 text-center text-sm text-muted">ยังไม่มีรายการ เริ่มคีย์ที่แถบด้านบนได้เลย</p>}
      </div>
      {!isOpen && <p className="mt-2 text-xs text-warn">กระดานนี้ปิดแล้ว เปิดใหม่ได้ที่ ตั้งค่า</p>}
      <p className="mt-2 text-xs text-muted">{resolutionLabel(false, "keep")} / Buyback / ขายคืน เปลี่ยนทีหลังได้ที่ช่อง "ผู้เล่นเลือก" ยอดเครดิตจะคำนวณใหม่ให้เอง</p>
    </section>
  );
}

const fromSlotText = (slot: number, per: number) => {
  const { row, env } = fromSlot(slot, per);
  return `แถว ${row} ซอง ${env}`;
};
