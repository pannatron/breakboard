"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Board, Prize, Promo, Draw } from "@/lib/calc";
import { api, ErrorBox } from "./ui";

const n = (v: string) => Number(v.replace(/,/g, "")) || 0;

export function BoardSettings({
  data,
  onClose,
  onSaved,
  reload,
}: {
  data: { board: Board; prizes: Prize[]; draws?: Draw[] };
  onClose: () => void;
  onSaved: (d: unknown) => void;
  reload: () => Promise<void>;
}) {
  const b = data.board;
  const router = useRouter();
  const [form, setForm] = useState({
    name: b.name,
    total_sp: b.total_sp,
    price_per_sp: b.price_per_sp,
    buyback_amount: b.buyback_amount,
    slots_per_row: b.slots_per_row || 10,
    allow_repeat: b.allow_repeat !== false,
    sellback_pct: b.sellback_pct,
    base_card_cost: b.base_card_cost,
    notes: b.notes || "",
    promos: (b.promos || []) as Promo[],
    early_sp: b.early_sp || 0,
    early_price: b.early_price || 0,
    early_stack: !!b.early_stack,
  });
  const [prizes, setPrizes] = useState(data.prizes.map((p) => ({ ...p })));
  const [removed, setRemoved] = useState<number[]>([]);
  const drawnPrizeIds = new Set(
    ((data as { draws?: { prize_id: number | null; voided: boolean }[] }).draws || []).filter((d) => !d.voided && d.prize_id).map((d) => d.prize_id!)
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmed, setConfirmed] = useState("");
  const corrections = prizes.flatMap(p => {
    const old = data.prizes.find(x => x.id === p.id);
    if (!old || !p.number || old.number === p.number) return [];
    return (data.draws || []).filter(d => !d.voided && d.kind === "draw" && d.number === p.number)
      .map(d => ({ p, d, old }));
  });
  const correction = corrections[0];
  const key = JSON.stringify([corrections, form.sellback_pct]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (correction && (corrections.length !== 1 || confirmed !== key || correction.d.resolution !== "buyback" ||
          correction.d.prize_id != null || correction.old.value !== correction.p.value || correction.old.name !== correction.p.name ||
          form.sellback_pct !== b.sellback_pct || removed.length || prizes.some(p => p !== correction.p && JSON.stringify(p) !== JSON.stringify(data.prizes.find(x => x.id === p.id)))))
        throw new Error("ต้องยืนยันการแก้เลขรางวัลเดียวที่ตรงกับซอง Buyback เพียงซองเดียว โดยไม่เปลี่ยนรางวัลอื่นหรืออัตราขายคืน");
      const d = await api(`/api/boards/${b.id}`, { method: "PATCH", json: form });
      for (const id of removed) await api(`/api/prizes/${id}`, { method: "DELETE" });
      for (const p of prizes) {
        if (p.id < 0) {
          if (!p.name.trim() && !p.number) continue;
          await api(`/api/boards/${b.id}/prizes`, { method: "POST", json: { number: p.number, name: p.name, value: p.value } });
          continue;
        }
        const orig = data.prizes.find((x) => x.id === p.id)!;
        if (orig.value !== p.value || orig.name !== p.name || orig.number !== p.number)
          await api(`/api/prizes/${p.id}`, { method: "PATCH", json: { name: p.name, value: p.value, number: p.number,
            correctBuyback: correction && { id: correction.d.id, player: correction.d.player_id, payout: correction.d.payout, from: correction.old.number, pct: b.sellback_pct } } });
      }
      onSaved(d);
      await reload();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async () => {
    const closing = b.status === "open";
    if (!confirm(closing ? "ปิดกระดานนี้? จะบันทึกการจุ่มเพิ่มไม่ได้จนกว่าจะเปิดใหม่" : "เปิดกระดานนี้อีกครั้ง?")) return;
    setBusy(true);
    try {
      onSaved(await api(`/api/boards/${b.id}`, { method: "PATCH", json: { status: closing ? "closed" : "open" } }));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeBoard = async () => {
    const typed = prompt(`ลบกระดาน "${b.name}" ทั้งหมด รวมรายการจุ่ม ยอดเครดิต และการชำระของกระดานนี้ ลบแล้วกู้คืนไม่ได้\n\nพิมพ์ชื่อกระดานเพื่อยืนยัน:`);
    if (typed == null) return;
    if (typed.trim() !== b.name.trim()) return setError("ชื่อกระดานไม่ตรง ยังไม่ได้ลบ");
    setBusy(true);
    try {
      await api(`/api/boards/${b.id}`, { method: "DELETE" });
      router.push("/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const F = ({ label, k, suffix }: { label: string; k: "total_sp" | "price_per_sp" | "buyback_amount" | "sellback_pct" | "base_card_cost" | "slots_per_row"; suffix: string }) => (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input className="field num pr-8" value={form[k].toLocaleString("en-US")} onChange={(e) => setForm({ ...form, [k]: n(e.target.value) })} />
        <span className="absolute right-3 top-2 text-xs text-muted">{suffix}</span>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4" onClick={onClose}>
      <div className="card my-8 w-full max-w-2xl space-y-4 p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">ตั้งค่ากระดาน</h2>
          <button className="text-muted" onClick={onClose}>
            ✕
          </button>
        </div>
        <div>
          <label className="label">ชื่อกระดาน</label>
          <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {F({ label: "ราคาต่อ SP", k: "price_per_sp", suffix: "฿" })}
          {F({ label: "จำนวนซองทั้งกระดาน", k: "total_sp", suffix: "SP" })}
          {F({ label: "Buyback ใบที่ไม่โดน", k: "buyback_amount", suffix: "฿" })}
          {F({ label: "รับซื้อคืนรางวัล (ค่าเริ่มต้น)", k: "sellback_pct", suffix: "%" })}
          {F({ label: "ต้นทุนการ์ดใบไม่โดน (เฉลี่ย)", k: "base_card_cost", suffix: "฿" })}
          {F({ label: "ซองต่อแถว", k: "slots_per_row", suffix: "ซอง" })}
        </div>
        <label className="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 accent-[var(--color-gold)]"
            checked={form.allow_repeat}
            onChange={(e) => setForm({ ...form, allow_repeat: e.target.checked })}
          />
          <span>
            ใส่ซองหรือเลขซ้ำได้ (เติมซองกลับ)
            <span className="block text-xs text-muted">
              เปิดไว้: ซองที่เปิดแล้วเติมเลขเดิมกลับเข้าไปขายต่อได้ ขายเกินจำนวนซองได้ ถ้าเลขรางวัลออกซ้ำจะนับเป็นโดนรางวัลอีกครั้ง · ปิดไว้: ระบบกันเลขกับซองซ้ำให้
            </span>
          </span>
        </label>
        <p className="text-xs text-muted">การเปลี่ยนค่าเหล่านี้มีผลกับรายการใหม่เท่านั้น รายการที่บันทึกไปแล้วคงยอดเดิมไว้</p>
        <div>
          <label className="label">โปรโมชัน</label>
          {form.promos.map((p, i) => (
            <div key={i} className="mb-2 flex items-center gap-2">
              <input className="field num w-16" value={p.sp} onChange={(e) => setForm({ ...form, promos: form.promos.map((x, j) => (j === i ? { ...x, sp: n(e.target.value) } : x)) })} />
              <span className="text-xs text-muted">SP</span>
              <input className="field num w-32" value={p.price.toLocaleString("en-US")} onChange={(e) => setForm({ ...form, promos: form.promos.map((x, j) => (j === i ? { ...x, price: n(e.target.value) } : x)) })} />
              <input className="field" value={p.label || ""} placeholder="ชื่อโปร" onChange={(e) => setForm({ ...form, promos: form.promos.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <button className="text-xs text-hit" onClick={() => setForm({ ...form, promos: form.promos.filter((_, j) => j !== i) })}>
                ลบ
              </button>
            </div>
          ))}
          <button className="btn-ghost text-xs" onClick={() => setForm({ ...form, promos: [...form.promos, { sp: 3, price: 0, label: "3 SP DEAL" }] })}>
            + เพิ่มโปร
          </button>
        </div>
        <div className="rounded-xl border border-gold/40 bg-gold/5 p-3">
          <label className="label">โปรเปิดกระดาน (ลดราคา SP แรกๆ ของกระดาน)</label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>SP แรก</span>
            <input
              className="field num w-20 text-center"
              inputMode="numeric"
              placeholder="10"
              value={form.early_sp || ""}
              onChange={(e) => setForm({ ...form, early_sp: n(e.target.value) })}
            />
            <span>ของกระดาน ราคา</span>
            <input
              className="field num w-32 text-center"
              inputMode="numeric"
              placeholder={String(Math.max(0, form.price_per_sp - 2000))}
              value={form.early_price ? form.early_price.toLocaleString("en-US") : ""}
              onChange={(e) => setForm({ ...form, early_price: n(e.target.value) })}
            />
            <span>บาท / SP</span>
            {!!(form.early_sp || form.early_price) && (
              <button type="button" className="text-xs text-hit" onClick={() => setForm({ ...form, early_sp: 0, early_price: 0 })}>
                ยกเลิกโปรนี้
              </button>
            )}
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={form.early_stack} onChange={(e) => setForm({ ...form, early_stack: e.target.checked })} />
            ลดซ้อนกับโปร SP DEAL ได้
          </label>
          <p className="mt-1 text-xs text-muted">
            นับตามลำดับที่ขายบนกระดาน ใครซื้อได้ SP ที่ 1-{form.early_sp || "N"} จะได้ราคานี้ · ไม่ติ๊กลดซ้อน = ลูกค้าได้ราคาที่ถูกกว่าระหว่างโปรนี้กับ SP DEAL ·
            เปลี่ยนค่านี้แล้วระบบคิดราคาใหม่ให้ทุกคนในกระดานนี้ทันที (ใช้กับกระดานที่ขายไปแล้วได้)
          </p>
        </div>
        <div>
          <label className="label">หมายเหตุ</label>
          <input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div>
          <label className="label">รางวัล (เลข · ชื่อ · มูลค่า) แก้เลข เพิ่ม หรือลบได้ ถ้ายังไม่มีคนได้</label>
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {prizes.map((p, i) => {
              const drawn = drawnPrizeIds.has(p.id);
              return (
                <div key={p.id} className="flex items-center gap-2">
                  {p.is_last_one ? (
                    <span className="num w-16 text-center text-xs font-bold text-gold">LAST ONE</span>
                  ) : (
                    <input
                      className="field num w-16 text-center"
                      title={drawn ? "มีคนได้รางวัลนี้แล้ว เปลี่ยนเลขไม่ได้" : "เลขรางวัล"}
                      disabled={drawn}
                      value={p.number ?? ""}
                      onChange={(e) => setPrizes(prizes.map((x, j) => (j === i ? { ...x, number: n(e.target.value) || null } : x)))}
                    />
                  )}
                  <input className="field" placeholder="ชื่อการ์ด" value={p.name} onChange={(e) => setPrizes(prizes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <input className="field num w-32" value={p.value.toLocaleString("en-US")} onChange={(e) => setPrizes(prizes.map((x, j) => (j === i ? { ...x, value: n(e.target.value) } : x)))} />
                  <button
                    className="w-6 text-sm text-muted hover:text-hit disabled:opacity-30"
                    title={drawn ? "มีคนได้รางวัลนี้แล้ว ลบไม่ได้" : "ลบรางวัล"}
                    disabled={drawn || p.is_last_one}
                    onClick={() => {
                      if (p.id > 0) setRemoved([...removed, p.id]);
                      setPrizes(prizes.filter((_, j) => j !== i));
                    }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          <button
            className="btn-ghost mt-2 text-xs"
            onClick={() => setPrizes([...prizes, { id: -Date.now(), board_id: b.id, number: null, name: "", value: 0, is_last_one: false, sort: 999 } as Prize])}
          >
            + เพิ่มรางวัล
          </button>
        </div>
        {correction && <label className="block text-gold">
          <input type="checkbox" checked={confirmed === key} onChange={e => setConfirmed(e.target.checked ? key : "")} />
          ยืนยันแก้ {correction.p.name} เลข {correction.old.number} → {correction.p.number} ซอง #{correction.d.id} จาก Buyback {correction.d.payout.toLocaleString()} เป็นขายคืน {b.sellback_pct}% ยอด {Math.round(correction.p.value * b.sellback_pct / 100).toLocaleString()} บาท
        </label>}
        <ErrorBox error={error} />
        <div className="flex flex-wrap justify-between gap-2">
          <div className="flex gap-2">
            <button className={b.status === "open" ? "btn-danger" : "btn-ghost"} onClick={toggleStatus} disabled={busy}>
              {b.status === "open" ? "ปิดกระดาน" : b.status === "draft" ? "▶ เปิดขายกระดานนี้" : "เปิดกระดานอีกครั้ง"}
            </button>
            <button className="btn-ghost text-hit" onClick={removeBoard} disabled={busy}>
              ลบกระดาน
            </button>
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={onClose}>
              ยกเลิก
            </button>
            <button className="btn-gold" onClick={save} disabled={busy}>
              บันทึก
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
