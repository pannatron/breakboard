"use client";
import { useState } from "react";
import type { Board, Prize, Promo } from "@/lib/calc";
import { api, ErrorBox } from "./ui";

const n = (v: string) => Number(v.replace(/,/g, "")) || 0;

export function BoardSettings({
  data,
  onClose,
  onSaved,
  reload,
}: {
  data: { board: Board; prizes: Prize[] };
  onClose: () => void;
  onSaved: (d: unknown) => void;
  reload: () => Promise<void>;
}) {
  const b = data.board;
  const [form, setForm] = useState({
    name: b.name,
    price_per_sp: b.price_per_sp,
    buyback_amount: b.buyback_amount,
    slots_per_row: b.slots_per_row || 10,
    sellback_pct: b.sellback_pct,
    base_card_cost: b.base_card_cost,
    notes: b.notes || "",
    promos: (b.promos || []) as Promo[],
  });
  const [prizes, setPrizes] = useState(data.prizes.map((p) => ({ ...p })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const d = await api(`/api/boards/${b.id}`, { method: "PATCH", json: form });
      for (const p of prizes) {
        const orig = data.prizes.find((x) => x.id === p.id)!;
        if (orig.value !== p.value || orig.name !== p.name)
          await api(`/api/prizes/${p.id}`, { method: "PATCH", json: { name: p.name, value: p.value } });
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

  const F = ({ label, k, suffix }: { label: string; k: "price_per_sp" | "buyback_amount" | "sellback_pct" | "base_card_cost" | "slots_per_row"; suffix: string }) => (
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
          {F({ label: "Buyback ใบที่ไม่โดน", k: "buyback_amount", suffix: "฿" })}
          {F({ label: "รับซื้อคืนรางวัล (ค่าเริ่มต้น)", k: "sellback_pct", suffix: "%" })}
          {F({ label: "ต้นทุนการ์ดใบไม่โดน (เฉลี่ย)", k: "base_card_cost", suffix: "฿" })}
          {F({ label: "ซองต่อแถว", k: "slots_per_row", suffix: "ซอง" })}
        </div>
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
        <div>
          <label className="label">หมายเหตุ</label>
          <input className="field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div>
          <label className="label">มูลค่าการ์ดรางวัล (ใช้คำนวณความเสี่ยงและยอดขายคืน)</label>
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {prizes.map((p, i) => (
              <div key={p.id} className="flex items-center gap-2">
                <span className="num w-14 text-xs text-gold">{p.is_last_one ? "LAST" : `No.${p.number}`}</span>
                <input className="field" value={p.name} onChange={(e) => setPrizes(prizes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input className="field num w-36" value={p.value.toLocaleString("en-US")} onChange={(e) => setPrizes(prizes.map((x, j) => (j === i ? { ...x, value: n(e.target.value) } : x)))} />
              </div>
            ))}
          </div>
        </div>
        <ErrorBox error={error} />
        <div className="flex justify-between gap-2">
          <button className={b.status === "open" ? "btn-danger" : "btn-ghost"} onClick={toggleStatus} disabled={busy}>
            {b.status === "open" ? "ปิดกระดาน" : "เปิดกระดานอีกครั้ง"}
          </button>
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
