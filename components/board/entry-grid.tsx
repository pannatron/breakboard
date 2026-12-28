"use client";
// Excel-style entry: one row per envelope. Type the player's name and the number, press Enter: saved.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { fmt, fromSlot, perRow, resolutionLabel, type Draw, type Resolution } from "@/lib/calc";
import { api } from "@/components/ui";
import type { BoardData } from "./types";

type Draft = { name: string; number: string };
type Line = { row: string; env: string; number: string };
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
  // Most misses are bought back, so that is the default; each browser remembers a different choice.
  const [missDefault, setMissDefault] = useState<Resolution>("buyback");
  const [lastName, setLastName] = useState("");
  const [focusSlot, setFocusSlot] = useState<number | null>(null);
  const [quick, setQuick] = useState({ name: "" });
  const [quickMsg, setQuickMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [buyQty, setBuyQty] = useState("");
  const [fill, setFill] = useState<Record<number, { row: string; env: string; number: string }>>({});
  const envRefs = useRef<(HTMLInputElement | null)[]>([]);
  // Quick entry: one line per SP so a 3 SP customer is keyed in one go (and priced as one round).
  const [lines, setLines] = useState<Line[]>([{ row: "", env: "", number: "" }]);
  // Which end of a row "ซองที่" counts from: depends on which side of the board the staff stands.
  const [dir, setDir] = useState<"l" | "r">("l");
  const qName = useRef<HTMLInputElement | null>(null);
  const nameRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const numRefs = useRef<Record<number, HTMLInputElement | null>>({});

  useEffect(() => {
    try {
      const v = localStorage.getItem("bb.missDefault2");
      if (v === "buyback" || v === "keep") setMissDefault(v);
      if (localStorage.getItem("bb.dir") === "r") setDir("r");
    } catch {}
  }, []);

  const live = useMemo(() => draws.filter((d) => !d.voided), [draws]);
  const bySlot = useMemo(() => new Map(live.filter((d) => d.slot_no != null).map((d) => [d.slot_no!, d])), [live]);
  const usedNumbers = useMemo(() => new Set(live.map((d) => d.number)), [live]);
  // A number can hold several cards (a prize group, won together): name and value cover all of them.
  const prizeByNumber = useMemo(() => {
    const m = new Map<number, { name: string; value: number; count: number }>();
    for (const p of prizes.filter((x) => !x.is_last_one && x.number != null)) {
      const g = m.get(p.number!);
      m.set(p.number!, g ? { name: `${g.name} + ${p.name}`, value: g.value + p.value, count: g.count + 1 } : { name: p.name, value: p.value, count: 1 });
    }
    return m;
  }, [prizes]);
  // The other cards of a group won by an SP: "turn:number" → their rows.
  const bonusByHit = useMemo(() => {
    const m = new Map<string, Draw[]>();
    for (const d of live.filter((x) => x.kind === "bonus")) m.set(`${d.turn_id}:${d.number}`, [...(m.get(`${d.turn_id}:${d.number}`) || []), d]);
    return m;
  }, [live]);
  const prizeById = useMemo(() => new Map(prizes.map((p) => [p.id, p])), [prizes]);
  const nameByTurn = useMemo(() => new Map(turns.map((t) => [t.id, t.player_name])), [turns]);
  const lastOnes = live.filter((d) => d.kind === "last_one");
  const maxRowCount = Math.ceil(total / per);

  const recent = [...live].filter((d) => d.kind === "draw").sort((a, b) => {
    // Bought-but-not-keyed rows stay on top until their numbers are in.
    const pa = a.number == null && a.slot_no == null ? 1 : 0, pb = b.number == null && b.slot_no == null ? 1 : 0;
    return pb - pa || b.id - a.id;
  });
  // Bought without an envelope yet ("ซื้อไว้ก่อน"). An envelope saved without a number counts as a miss.
  const pending = useMemo(() => live.filter((d) => d.kind === "draw" && d.number == null && d.slot_no == null).sort((a, b) => a.id - b.id), [live]);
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
    if (v === 0) return `เลขต้องอยู่ 1-${total}`;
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
    const number = Number(dr?.number) || null;
    if (!name) return nameRefs.current[slot]?.focus();
    const err = number == null ? null : override ? numberError(number) : draftError(slot);
    if (err) {
      if (override) setQuickMsg({ text: err, bad: true });
      return setErrors((e) => ({ ...e, [slot]: err }));
    }
    const hit = number != null && prizeByNumber.has(number);
    const numText = number == null ? "ยังไม่ใส่เลข" : `เลข ${number}`;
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
          text: `คีย์เลขให้ ${name}: ${maxRowCount > 1 ? `แถว ${fromSlot(slot, per).row} ซอง ${fromSlot(slot, per).env}` : `ซอง ${slot}`} → ${numText}${hit ? ` 🎉 ${prizeByNumber.get(number!)!.name}` : ""}${left ? ` · ยังรอคีย์อีก ${left} ซอง` : " · คีย์ครบแล้ว"}`,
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
        setQuickMsg({ text: `บันทึกแล้ว: ${name} ${Math.ceil(total / per) > 1 ? `แถว ${fromSlot(slot, per).row} ซอง ${fromSlot(slot, per).env}` : `ซอง ${slot}`} → ${numText}${hit ? ` 🎉 ${prizeByNumber.get(number!)!.name}` : ""}${number == null ? "" : refillNote(slot, number)}`, bad: false });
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


  /** Turn "row + envelope" as typed (counted from the chosen side) into a board slot. */
  const toSlot = (rowS: string, envS: string): { slot?: number; err?: string } => {
    const env = Number(envS);
    const row = rowS ? Number(rowS) : null;
    if (!env) return { err: "ใส่ซองที่" };
    if (row) {
      if (row > maxRowCount) return { err: `กระดานมี ${maxRowCount} แถว` };
      const rowLen = Math.min(per, total - (row - 1) * per);
      if (env > rowLen) return { err: `แถว ${row} มี ${rowLen} ซอง` };
      return { slot: (row - 1) * per + (dir === "r" ? rowLen - env + 1 : env) };
    }
    if (env > total) return { err: `กระดานมี ${total} ซอง` };
    return { slot: dir === "r" ? total - env + 1 : env };
  };
  const placeText = (rowS: string, envS: string) => `${rowS ? `แถว ${rowS} ` : ""}ซอง ${envS}${dir === "r" ? " (นับจากขวา)" : ""}`;

  // Keep the typed value separate while a quantity is being replaced.
  const [qtyDraft, setQtyDraft] = useState<string | null>(null);
  const qty = qtyDraft ?? String(lines.length);
  const maxBatch = 2000;
  const setLineCount = (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > maxBatch) return false;
    if (lines.slice(n).some(l => l.env || l.number)) return false;
    setQtyDraft(null);
    setLines(ls => {
      const lastRow = ls[ls.length - 1]?.row || "";
      return Array.from({ length: n }, (_, i) => ls[i] || { row: lastRow, env: "", number: "" });
    });
    return true;
  };
  const changeQty = (value: string) => {
    setQuickMsg(null);
    if (!setLineCount(Number(value))) setQtyDraft(value);
  };

  const navKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const box = e.currentTarget.closest(".quick-box");
    const all = box ? [...box.querySelectorAll<HTMLInputElement>('input[data-nav="1"]')] : [];
    const i = all.indexOf(e.currentTarget);
    if (i >= 0 && i < all.length - 1 && !(e.currentTarget === qName.current && !quick.name.trim())) all[i + 1].focus();
    else if (i === all.length - 1) quickSave();
  };

  const lineHint = (() => {
    for (let i = 0; i < lines.length; i++) {
      const v = Number(lines[i].number);
      if (!v) continue;
      const tag = lines.length > 1 ? `บรรทัด ${i + 1}: ` : "";
      const err = numberError(v);
      if (err) return <span className="text-hit">{tag + err}</span>;
    }
    const hits = lines.filter((l) => l.number && prizeByNumber.has(Number(l.number)));
    if (!hits.length) return null;
    return (
      <span>
        <b className="text-hit">โดนรางวัล!</b>{" "}
        {hits.map((l) => (
          <span key={l.number} className="mr-2">
            {prizeByNumber.get(Number(l.number))!.name} <span className="num text-gold">{fmt(prizeByNumber.get(Number(l.number))!.value)}</span>
          </span>
        ))}
      </span>
    );
  })();

  const quickSave = async () => {
    const name = quick.name.trim();
    const bad = (text: string) => setQuickMsg({ text, bad: true });
    if (!name) {
      bad("ใส่ชื่อผู้เล่นก่อน");
      return qName.current?.focus();
    }
    if (qtyDraft !== null) return;
    const items: { slot: number | null; number: number | null; hit: boolean; place: string; refill: boolean }[] = [];
    let blanks = 0;
    const seenS = new Set<number>(), seenN = new Set<number>();
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const tag = lines.length > 1 ? `บรรทัด ${i + 1}: ` : "";
      if (!l.env && !l.number) {
        // Bought now, envelope and number keyed in later.
        blanks++;
        continue;
      }
      const at = l.env ? toSlot(l.row, l.env) : {};
      if (at.err) return bad(tag + at.err);
      const slot = at.slot ?? null;
      const number = l.number ? Number(l.number) : null;
      const nErr = number == null ? null : numberError(number);
      if (nErr) return bad(tag + nErr);
      if (!repeat) {
        if (slot != null && bySlot.has(slot)) return bad(`${tag}${placeText(l.row, l.env)} เปิดไปแล้ว (${nameByTurn.get(bySlot.get(slot)!.turn_id)})`);
        if (slot != null && seenS.has(slot)) return bad(`${tag}${placeText(l.row, l.env)} ซ้ำกับบรรทัดอื่น`);
        if (number != null && seenN.has(number)) return bad(`${tag}เลข ${number} ซ้ำกับบรรทัดอื่น`);
      }
      const refill = (slot != null && (bySlot.has(slot) || seenS.has(slot))) || (number != null && (usedNumbers.has(number) || seenN.has(number)));
      if (slot != null) seenS.add(slot);
      if (number != null) seenN.add(number);
      items.push({ slot, number, hit: number != null && prizeByNumber.has(number), place: slot == null ? "" : placeText(l.row, l.env), refill });
    }
    // Envelopes this player already paid for ("ซื้อไว้ก่อน") get their numbers first; empty lines are always new SP.
    const waiting = pendingByName.get(name) || [];
    const fillN = Math.min(waiting.length, items.length);
    const added = items.length - fillN + blanks;
    if (!repeat && added > total - soldCount) return bad(`กระดานเหลือแค่ ${total - soldCount} ซอง`);
    // An empty line is a sale: ask first, so a stray Enter never bills anyone.
    if (
      blanks &&
      !confirm(
        `${name} ซื้อเพิ่ม ${blanks} SP โดยยังไม่มีซองและเลข (คีย์ทีหลังได้)` +
          (waiting.length ? `\n\n${name} มีซองที่ซื้อไว้และรอคีย์อยู่แล้ว ${waiting.length} ซอง ถ้าไม่ได้ซื้อเพิ่ม ให้กดยกเลิก แล้วใส่ซองหรือเลขก่อนบันทึก` : "")
      )
    )
      return envRefs.current[lines.findIndex((l) => !l.env && !l.number)]?.focus();
    setSaving(-2);
    try {
      let latest: BoardData | null = null;
      for (let i = 0; i < fillN; i++) {
        const it = items[i];
        latest = (await api<{ board: BoardData }>(`/api/draws/${waiting[i].id}`, { method: "PATCH", json: { slotNo: it.slot, number: it.number, resolution: it.hit ? "keep" : missDefault } })).board;
      }
      const rest: { slot: number | null; number: number | null; hit: boolean }[] = [
        ...items.slice(fillN),
        ...Array.from({ length: blanks }, () => ({ slot: null, number: null, hit: false })),
      ];
      if (rest.length) {
        latest = (
          await api<{ board: BoardData }>(`/api/boards/${board.id}/turns`, {
            method: "POST",
            json: { player: { name }, draws: rest.map((it) => ({ slotNo: it.slot, number: it.number, resolution: it.hit ? "keep" : missDefault })) },
          })
        ).board;
      }
      if (latest) onSaved(latest);
      setLastName(name);
      const hits = items.filter((x) => x.hit).map((x) => `🎉 ${prizeByNumber.get(x.number!)!.name}`);
      const left = waiting.length - fillN;
      setQuickMsg({
        text:
          `บันทึกแล้ว: ${name} ${items.length + blanks > 1 ? `${items.length + blanks} SP ` : ""}→ ${[
            ...items.map((x) => `${x.place} ${x.number == null ? "(ยังไม่ใส่เลข)" : `เลข ${x.number}`}`.trim()),
            ...(blanks ? [`ซื้อไว้ก่อน ${blanks} SP รอคีย์ซองและเลข`] : []),
          ].join(" · ")}` +
          (fillN ? ` · คีย์ให้จุ่มที่ซื้อไว้ ${fillN} ซอง${left ? ` (ยังรออีก ${left})` : ""}` : "") +
          (hits.length ? ` ${hits.join(" ")}` : "") +
          (repeat && items.some((x) => x.refill) ? " · เติมซ้ำ (ซองหรือเลขนี้เคยออกแล้ว)" : ""),
        bad: false,
      });
      const keepRow = lines[0].row;
      setLines([{ row: keepRow, env: "", number: "" }]);
      setTimeout(() => envRefs.current[0]?.focus(), 30);
    } catch (e) {
      bad((e as Error).message);
      reload();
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
    if (saving !== null || renaming !== null) return;
    if (n > maxBatch) return setQuickMsg({ text: `บันทึกได้ครั้งละไม่เกิน ${maxBatch} SP`, bad: true });
    if (!n) return setQuickMsg({ text: "ใส่จำนวนจุ่มที่ซื้อ", bad: true });
    if (!repeat && n > total - soldCount) return setQuickMsg({ text: `กระดานเหลือแค่ ${total - soldCount} ซอง`, bad: true });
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
    const number = f.number ? Number(f.number) : null;
    if (!f.env && number == null) return setErrors((x) => ({ ...x, [-d.id]: d.slot_no == null ? "ใส่ซองหรือเลขอย่างน้อย 1 ช่อง" : "ใส่เลข" }));
    const at = f.env ? toSlot(f.row, f.env) : { slot: d.slot_no, err: undefined };
    const slot = at.slot ?? null;
    const err = at.err
      ? at.err
      : !repeat && slot != null && slot !== d.slot_no && bySlot.has(slot)
          ? `${fromSlotText(slot, per)} เปิดไปแล้ว`
          : number == null
            ? null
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
    if (!confirm(`ลบ ${d.number == null ? "ซองที่รอคีย์เลข" : `${fromSlotText(d.slot_no, per)} → เลข ${d.number}`} ของ ${nameByTurn.get(d.turn_id)}?${many ? `\n(รายการนี้บันทึกพร้อมกัน ${t!.sp_count} ซอง จะถูกลบทั้งชุด)` : ""}`))
      return;
    await api(`/api/turns/${d.turn_id}/void`, { method: "POST", json: { reason: "ลบจากตาราง" } }).catch((e) => alert(e.message));
    reload();
  };

  const [renaming, setRenaming] = useState<number | null>(null);

  const playerButton = (draw: Draw) => {
    const current = nameByTurn.get(draw.turn_id);
    if (!current) return "–";
    return (
      <button
        type="button"
        className="inline-flex min-h-8 items-center gap-1 rounded text-left font-medium hover:text-gold focus-visible:outline-gold disabled:opacity-60"
        title="เปลี่ยนผู้ซื้อเฉพาะซองนี้"
        aria-label={`เปลี่ยนผู้ซื้อเฉพาะซองนี้ ${current}`}
        disabled={renaming !== null || saving !== null}
        onClick={async () => {
          const label = draw.slot_no == null && draw.number == null ? `ซองรอคีย์ #${draw.id}` : `${fromSlotText(draw.slot_no, per)} · เลข ${draw.number ?? "–"}`;
          const name = prompt(`ผู้ซื้อเฉพาะ ${label}`, current)?.trim();
          if (!name || name === current) return;
          const last = lastOnes.some(d => d.turn_id === draw.turn_id) &&
            !live.some(d => d.kind === "draw" && d.turn_id === draw.turn_id && d.id > draw.id);
          if (!confirm(`ยืนยันเปลี่ยนผู้ซื้อเฉพาะ ${label} จาก “${current}” เป็น “${name}”?\nย้าย 1 ซองพร้อมรางวัล${last ? " รวม LAST ONE" : ""} ไปยังชื่อนี้และคำนวณโปรใหม่\nไม่เปลี่ยนชื่อซองอื่น ไม่รวมบัญชี และไม่ย้ายเงินที่ชำระแล้ว`)) return;
          setRenaming(draw.id);
          try {
            await api(`/api/draws/${draw.id}/player`, {
              method: "PATCH",
              json: { name, current, boardId: board.id, turnId: draw.turn_id, playerId: draw.player_id, slot: draw.slot_no, number: draw.number, last },
            });
            setQuickMsg({ text: `${label} · ${current} → ${name}`, bad: false });
            await reload();
          } catch (e) {
            alert((e as Error).message);
          } finally {
            setRenaming(null);
          }
        }}
      >
        {current}
        <span aria-hidden="true" className="text-gold">{renaming === draw.id ? "…" : "✎"}</span>
      </button>
    );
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
                  localStorage.setItem("bb.missDefault2", e.target.value);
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
        <div className="quick-box mb-4 rounded-xl border border-gold/50 bg-gold/5 p-3">
          <div className="mb-2 text-sm font-semibold text-gold">คีย์ด่วน</div>
          <div className="mb-2 flex flex-wrap items-end gap-3">
            <label className="block min-w-[12rem] flex-1">
              <span className="label">ชื่อผู้เล่น</span>
              <input
                ref={qName}
                list="bb-players"
                data-nav="1"
                className="field"
                placeholder="เช่น พี่ต้นไม้"
                value={quick.name}
                onKeyDown={navKey}
                onChange={(e) => {
                  setQuickMsg(null);
                  setQuick({ ...quick, name: e.target.value });
                }}
              />
            </label>
            <div>
              <span className="label">นับซองจาก</span>
              <div className="flex overflow-hidden rounded-lg border border-line">
                {(
                  [
                    ["l", "← ซ้าย"],
                    ["r", "ขวา →"],
                  ] as const
                ).map(([k, t]) => (
                  <button
                    key={k}
                    type="button"
                    className={`px-3 py-2 text-sm font-semibold ${dir === k ? "bg-gold text-ink" : "text-muted"}`}
                    onClick={() => {
                      setDir(k);
                      try {
                        localStorage.setItem("bb.dir", k);
                      } catch {}
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="quick-qty">ซื้อกี่ SP (คีย์ลงทีเดียว)</label>
              <div className="flex gap-1">
                <input
                  id="quick-qty"
                  inputMode="numeric"
                  className="field num w-20 text-center"
                  value={qty}
                  onFocus={e => e.currentTarget.select()}
                  onChange={e => { if (/^\d*$/.test(e.target.value)) changeQty(e.target.value); }}
                  onKeyDown={e => {
                    if (e.key === "Enter" && qtyDraft === null) envRefs.current[0]?.focus();
                    if (e.key === "Escape") setQtyDraft(null);
                  }}
                />
                {[1, 3].map(k => (
                  <button key={k} type="button" className="rounded-lg border border-line px-3 py-2 text-sm font-semibold"
                    disabled={Number(qty) + k > maxBatch}
                    onClick={() => changeQty(String(Number(qty) + k))}>
                    +{k}
                  </button>
                ))}
              </div>
              {qtyDraft !== null && <div className="text-xs text-hit" role="alert">
                {!Number(qty) || Number(qty) > maxBatch ? `กรอกจำนวน 1–${maxBatch} SP` : "มีข้อมูลในบรรทัดที่จะถูกตัด กรุณาลบด้วยปุ่ม ✕ ก่อน"}
              </div>}
            </div>
          </div>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              quickSave();
            }}
          >
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[2.2rem_repeat(3,minmax(0,1fr))_2rem] items-end gap-2">
                <span className="num pb-2 text-center text-sm font-bold text-gold">{i + 1}</span>
                {(
                  [
                    ["row", maxRowCount > 1 ? "แถว (เว้นได้)" : "แถว (ไม่ต้องใส่)", maxRowCount > 1 ? "1" : "-"],
                    ["env", dir === "r" ? "ซองที่ (นับจากขวา · เว้นได้)" : "ซองที่ (เว้นได้)", "5"],
                    ["number", "ได้เลข (เว้นได้)", "91"],
                  ] as const
                ).map(([k, label, ph]) => (
                  <label key={k} className="block">
                    {i === 0 && <span className="label">{label}</span>}
                    <input
                      ref={k === "env" ? (el) => void (envRefs.current[i] = el) : undefined}
                      data-nav={k === "row" ? undefined : "1"}
                      inputMode="numeric"
                      className={`field num text-center ${k === "number" && l.number && prizeByNumber.has(Number(l.number)) ? "border-gold text-gold" : ""}`}
                      placeholder={ph}
                      value={l[k]}
                      onKeyDown={navKey}
                      onChange={(e) => {
                        setQuickMsg(null);
                        const v = e.target.value.replace(/\D/g, "");
                        setLines((ls) => ls.map((x, j) => (j === i ? { ...x, [k]: v } : k === "row" && j > i && x.row === l.row ? { ...x, row: v } : x)));
                      }}
                    />
                  </label>
                ))}
                {lines.length > 1 ? (
                  <button type="button" className="pb-2 text-muted hover:text-hit" title="เอาบรรทัดนี้ออก" onClick={() => { setQtyDraft(null); setLines(ls => ls.filter((_, j) => j !== i)); }}>
                    ✕
                  </button>
                ) : (
                  <span />
                )}
              </div>
            ))}
            <div className="flex justify-end">
              <button className="btn-gold" disabled={saving !== null || renaming !== null || qtyDraft !== null}>
                {lines.length > 1 ? `บันทึกทั้ง ${lines.length} SP ↵` : "บันทึก ↵"}
              </button>
            </div>
          </form>
          <div className="mt-2 min-h-5 text-xs">
            {quickMsg ? (
              <span key={quickMsg.text} className={quickMsg.bad ? "text-hit" : quickMsg.text.includes("🎉") ? "hit-pop inline-block bg-gold px-2 py-1 font-bold text-ink" : "text-good"}>{quickMsg.text}</span>
            ) : lineHint ? (
              lineHint
            ) : (
              <span className="text-muted">
                Enter = ช่องถัดไป ช่องสุดท้ายกด Enter บันทึกทั้งหมด · ใส่แค่เลขหรือแค่ซองก็ได้ เว้นว่างทั้งบรรทัด = ซื้อไว้ก่อน คีย์ทีหลัง · ซื้อหลาย SP กรอกจำนวนแล้วคีย์ทีละบรรทัด คิดราคาโปรเป็นรอบเดียว · เว้นแถวว่าง = นับซองรวมทั้งกระดาน (1-{total})
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-gold/30 pt-3">
            <span className="text-sm font-semibold">ซื้อไว้ก่อน คีย์เลขทีหลัง:</span>
            <span className="text-sm text-muted">{quick.name.trim() || "(ใส่ชื่อในช่องด้านบน)"} ซื้อ</span>
            <input
              inputMode="numeric"
              className="field num w-20 text-center"
              placeholder="3"
              aria-label="จำนวนจุ่มที่ซื้อไว้ก่อน"
              onFocus={e => e.currentTarget.select()}
              value={buyQty}
              onChange={(e) => {
                setQuickMsg(null);
                if (/^\d*$/.test(e.target.value)) setBuyQty(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  buy();
                }
              }}
            />
            <span className="text-sm text-muted">จุ่ม</span>
            {[1, 3].map(k => (
              <button key={k} type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold"
                disabled={Number(buyQty) + k > maxBatch}
                onClick={() => {
                  setQuickMsg(null);
                  setBuyQty(value => String(Number(value) + k));
                }}>
                +{k}
              </button>
            ))}
            <button type="button" className="btn-ghost border-gold/60 text-gold" disabled={saving !== null || renaming !== null} onClick={buy}>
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
                    if (!setLineCount(Math.min(list.length, maxBatch))) return setQuickMsg({ text: "มีข้อมูลในบรรทัดที่จะถูกตัด กรุณาลบด้วยปุ่ม ✕ ก่อน", bad: true });
                    setQuick((q) => ({ ...q, name: n }));
                    setTimeout(() => envRefs.current[0]?.focus(), 30);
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
              if (d.number == null && d.slot_no == null) {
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
                        {box("env", "ซอง (เว้นได้)", "w-24")}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">{playerButton(d)}</td>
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
              const extras = prize ? bonusByHit.get(`${d.turn_id}:${d.number}`) || [] : [];
              return (
                <Fragment key={d.id}>
                <tr className={`border-t border-line/60 ${prize ? "bg-hit/10" : ""}`}>
                  <td className="num whitespace-nowrap px-2 py-1.5 text-xs">
                    {fromSlotText(d.slot_no, per)}
                  </td>
                  <td className="px-2 py-1.5">{playerButton(d)}</td>
                  <td className={`num px-2 py-1.5 font-semibold ${prize ? "text-hit" : ""}`}>
                    {d.number != null ? (
                      d.number
                    ) : (
                      <input
                        inputMode="numeric"
                        className="num w-14 rounded-md border border-line bg-panel2 px-1.5 py-1 text-center text-sm font-normal"
                        placeholder="โดน?"
                        title="ถ้าซองนี้โดนรางวัล ใส่เลขแล้วกด Enter"
                        value={fill[d.id]?.number || ""}
                        onChange={(e) => setFill((x) => ({ ...x, [d.id]: { row: "", env: "", number: e.target.value.replace(/\D/g, "") } }))}
                        onKeyDown={(e) => e.key === "Enter" && fillRow(d)}
                      />
                    )}
                    {errors[-d.id] && <div className="text-xs font-normal text-hit">{errors[-d.id]}</div>}
                  </td>
                  <td className="px-2 py-1.5 text-xs">
                    {prize ? (
                      <span>
                        <b className="text-hit">โดน!</b> {prize.name} <span className="num text-gold">{fmt(prize.value)}</span>
                        {extras.length > 0 && <span className="ml-1 rounded bg-gold/20 px-1 text-[10px] font-bold text-gold">ได้ {extras.length + 1} ใบ</span>}
                      </span>
                    ) : (
                      <span className="text-muted">ไม่โดน{d.number == null ? " (ไม่ได้ใส่เลข)" : ""}</span>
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
                {extras.map((b) => (
                  // Another card of the same winning number: the player chooses for each card.
                  <tr key={b.id} className="bg-hit/10">
                    <td className="px-2 py-1 text-right text-xs text-muted">↳</td>
                    <td className="px-2 py-1 text-xs text-muted">ใบเพิ่มของเลขเดียวกัน</td>
                    <td className="num px-2 py-1 font-semibold text-hit">{b.number}</td>
                    <td className="px-2 py-1 text-xs">
                      {prizeById.get(b.prize_id!)?.name} <span className="num text-gold">{fmt(prizeById.get(b.prize_id!)?.value)}</span>
                    </td>
                    <td className="px-2 py-1">
                      {resolutionSelect(b)}
                      {b.payout > 0 && <div className="num mt-0.5 text-xs text-good">ร้านจ่ายคืน {fmt(b.payout)}</div>}
                    </td>
                    <td></td>
                  </tr>
                ))}
                </Fragment>
              );
            })}
            {lastOnes.map((lastOne) => (
              <tr key={lastOne.id} className="border-t border-gold/50 bg-gold/10">
                <td className="px-2 py-2 text-xs font-bold text-gold">LAST ONE</td>
                <td className="px-2 py-2">{nameByTurn.get(lastOne.turn_id)}</td>
                <td></td>
                <td className="px-2 py-2 text-xs">
                  {prizeById.get(lastOne.prize_id!)?.name} <span className="num text-gold">{fmt(prizeById.get(lastOne.prize_id!)?.value)}</span>
                </td>
                <td className="px-2 py-1">{resolutionSelect(lastOne)}</td>
                <td></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!recent.length && <p className="py-8 text-center text-sm text-muted">ยังไม่มีรายการ เริ่มคีย์ที่แถบด้านบนได้เลย</p>}
      </div>
      {!isOpen && (
        <p className="mt-2 text-xs text-warn">
          {board.status === "draft" ? "กระดานนี้ยังเป็นร่าง (โปสเตอร์) กด \"เปิดขายกระดานนี้\" ด้านบนก่อนถึงจะคีย์การจุ่มได้" : "กระดานนี้ปิดแล้ว เปิดใหม่ได้ที่ ตั้งค่า"}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">{resolutionLabel(false, "keep")} / Buyback / ขายคืน เปลี่ยนทีหลังได้ที่ช่อง "ผู้เล่นเลือก" ยอดเครดิตจะคำนวณใหม่ให้เอง</p>
    </section>
  );
}

const fromSlotText = (slot: number | null, per: number) => {
  if (slot == null) return "ไม่ระบุซอง";
  const { row, env } = fromSlot(slot, per);
  return `แถว ${row} ซอง ${env}`;
};
