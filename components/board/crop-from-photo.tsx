"use client";
// Cut every prize's picture out of ONE photo of all the slabs (the photo the shop already takes for the post).
// The shop picks a prize, drags a box around its slab, and the next prize is selected automatically.
// Used for cards the database does not have (old Japanese promos, half decks...) and for the shop's real slabs.
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from "react";
import { api } from "@/components/ui";
import { Modal } from "@/components/board/card-db-dialogs";

export type Box = { x: number; y: number; w: number; h: number }; // in the photo's own pixels
type P = {
  id: number;
  name: string;
  number: number | null;
  is_last_one: boolean;
  photo_id?: number | null;
};

/** The card window of a PSA slab: drops the label band at the top and the clear edge. */
const CARD_WINDOW = { top: 0.255, bottom: 0.965, left: 0.075, right: 0.925 };

export function cropData(
  img: HTMLImageElement,
  b: Box,
  cardOnly: boolean,
  maxSide = 900,
) {
  let { x, y, w, h } = b;
  if (cardOnly) {
    x += w * CARD_WINDOW.left;
    y += h * CARD_WINDOW.top;
    w *= CARD_WINDOW.right - CARD_WINDOW.left;
    h *= CARD_WINDOW.bottom - CARD_WINDOW.top;
  }
  const s = Math.min(1, maxSide / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * s));
  cv.height = Math.max(1, Math.round(h * s));
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, x, y, w, h, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.9);
}

export function CropFromPhoto({
  prizes,
  onClose,
  onDone,
}: {
  prizes: P[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(true);
  const list = prizes.filter((p) => !onlyMissing || !p.photo_id);
  const [sel, setSel] = useState<number | null>(list[0]?.id ?? null);
  const [boxes, setBoxes] = useState<Record<number, Box>>({});
  const [drag, setDrag] = useState<Box | null>(null);
  const [cardOnly, setCardOnly] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  // AI: the shop's note, slabs the AI found but couldn't match, and the matches it isn't sure of.
  const [hint, setHint] = useState("");
  const [spare, setSpare] = useState<(Box & { label: string })[]>([]);
  const [unsure, setUnsure] = useState<Record<number, string>>({});
  const [aiMsg, setAiMsg] = useState("");

  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  const label = (p: P) =>
    p.is_last_one ? "LAST ONE" : p.number != null ? `No.${p.number}` : "-";
  const toPhoto = (e: RPointerEvent) => {
    const im = imgRef.current!;
    const r = im.getBoundingClientRect();
    const k = im.naturalWidth / r.width;
    return {
      x: Math.max(0, Math.min(im.naturalWidth, (e.clientX - r.left) * k)),
      y: Math.max(0, Math.min(im.naturalHeight, (e.clientY - r.top) * k)),
    };
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (sel == null) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    start.current = toPhoto(e);
    setDrag({ ...start.current, w: 0, h: 0 });
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const p = toPhoto(e),
      s = start.current;
    setDrag({
      x: Math.min(s.x, p.x),
      y: Math.min(s.y, p.y),
      w: Math.abs(p.x - s.x),
      h: Math.abs(p.y - s.y),
    });
  };
  const up = () => {
    const b = drag;
    start.current = null;
    setDrag(null);
    if (!b || sel == null) return;
    let box: Box = b;
    if (b.w < 12 || b.h < 12) {
      // A click on a slab the AI found but couldn't match gives it to the selected prize.
      const hit = spare.find((s) => b.x >= s.x && b.x <= s.x + s.w && b.y >= s.y && b.y <= s.y + s.h);
      if (!hit) return;
      box = { x: hit.x, y: hit.y, w: hit.w, h: hit.h };
      setSpare((x) => x.filter((s) => s !== hit));
    }
    setBoxes((x) => ({ ...x, [sel]: box }));
    setUnsure((u) => {
      const n = { ...u };
      delete n[sel];
      return n;
    });
    // Move on to the next prize that has no box yet.
    const i = list.findIndex((p) => p.id === sel);
    const next = [...list.slice(i + 1), ...list.slice(0, i)].find(
      (p) => !boxes[p.id] && p.id !== sel,
    );
    setSel(next?.id ?? null);
  };

  const findWithAi = async () => {
    const im = imgRef.current;
    if (!im) return;
    setErr("");
    setAiMsg("");
    setBusy("🤖 AI กำลังหาการ์ดในรูปและอ่านป้าย... (ราว 10-30 วินาที)");
    try {
      // A smaller copy is plenty for finding slabs and reading labels.
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
      const cv = document.createElement("canvas");
      cv.width = Math.round(im.naturalWidth * k);
      cv.height = Math.round(im.naturalHeight * k);
      cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
      const r = await api<{ cards: { box: number[]; label: string; prize: string | null; sure: boolean }[] }>(`/api/card-db/locate`, {
        method: "POST",
        json: {
          image: cv.toDataURL("image/jpeg", 0.88),
          hint,
          prizes: list.map((p) => ({ key: `p${p.id}`, label: label(p), name: p.name })),
        },
      });
      const W = im.naturalWidth;
      const H = im.naturalHeight;
      const nb: Record<number, Box> = {};
      const ns: Record<number, string> = {};
      const sp: (Box & { label: string })[] = [];
      for (const c of r.cards) {
        const [y0, x0, y1, x1] = c.box;
        const b = { x: (x0 / 1000) * W, y: (y0 / 1000) * H, w: ((x1 - x0) / 1000) * W, h: ((y1 - y0) / 1000) * H };
        const id = c.prize ? Number(c.prize.slice(1)) : NaN;
        if (Number.isFinite(id)) {
          nb[id] = b;
          if (!c.sure) ns[id] = c.label;
        } else sp.push({ ...b, label: c.label });
      }
      setBoxes(nb);
      setUnsure(ns);
      setSpare(sp);
      const matched = Object.keys(nb).length;
      setAiMsg(
        `AI เจอการ์ด ${r.cards.length} ใบ จับคู่กับรางวัลได้ ${matched} ใบ` +
          (Object.keys(ns).length ? ` · ไม่แน่ใจ ${Object.keys(ns).length} ใบ (กรอบสีส้ม)` : "") +
          (sp.length ? ` · จับคู่ไม่ได้ ${sp.length} ใบ (กรอบเทา: เลือกรางวัลแล้วคลิกกรอบนั้น)` : "") +
          " · ตรวจกรอบให้ถูกก่อนกดใส่รูป ใบไหนผิดให้กดชื่อรางวัลแล้วลากกรอบใหม่",
      );
      setSel(list.find((p) => !nb[p.id])?.id ?? null);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy("");
  };

  const save = async () => {
    const im = imgRef.current;
    if (!im) return;
    setErr("");
    const todo = list.filter((p) => boxes[p.id]);
    let n = 0;
    for (const p of todo) {
      setBusy(`กำลังบันทึก ${++n}/${todo.length}: ${p.name}`);
      try {
        const data = cropData(im, boxes[p.id], cardOnly);
        const ph = await api<{ id: number }>(`/api/card-photos`, {
          method: "POST",
          json: { name: `${p.name} (รูปร้าน)`, data },
        });
        await api(`/api/prizes/${p.id}`, {
          method: "PATCH",
          json: { photo_id: ph.id },
        });
      } catch (e) {
        setErr(`${p.name}: ${(e as Error).message}`);
        setBusy("");
        return;
      }
    }
    setBusy("");
    onDone();
  };

  const im = imgRef.current;
  const pct = (b: Box) =>
    im
      ? {
          left: `${(b.x / im.naturalWidth) * 100}%`,
          top: `${(b.y / im.naturalHeight) * 100}%`,
          width: `${(b.w / im.naturalWidth) * 100}%`,
          height: `${(b.h / im.naturalHeight) * 100}%`,
        }
      : {};
  const selected = list.find((p) => p.id === sel);
  const count = list.filter((p) => boxes[p.id]).length;

  return (
    <Modal title="✂️ ตัดรูปจากรูปถ่ายรวมของร้าน" onClose={onClose}>
      <div className="select-none space-y-3">
        {!src ? (
          <label className="grid cursor-pointer place-items-center gap-2 rounded-xl border-2 border-dashed border-line p-8 text-center hover:border-gold">
            <span className="text-3xl">📸</span>
            <span className="font-semibold">
              เลือกรูปที่ถ่าย slab ทั้งหมดไว้ในรูปเดียว
            </span>
            <span className="text-xs text-muted">
              ใช้ไฟล์ต้นฉบับจากกล้องจะคมที่สุด (รูปที่ส่งผ่าน LINE/Facebook จะถูกบีบ)
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setSrc(URL.createObjectURL(f));
              }}
            />
          </label>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={cardOnly}
                  onChange={(e) => setCardOnly(e.target.checked)}
                />
                เอาเฉพาะตัวการ์ด (ตัดป้าย PSA ออก)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={onlyMissing}
                  onChange={(e) => setOnlyMissing(e.target.checked)}
                />
                แสดงเฉพาะรางวัลที่ยังไม่มีรูป
              </label>
            </div>
            <div className="space-y-2 rounded-lg border border-gold/40 bg-gold/5 p-2.5">
              <textarea
                className="field min-h-[3.2rem] w-full text-sm"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="บอก AI ได้ (ไม่บังคับ) เช่น แถวบนซ้ายไปขวาคือเบอร์ 1-5 · ใบล่างสุดตรงกลางคือ LAST ONE"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-gold" disabled={!!busy || !list.length} onClick={findWithAi}>
                  🤖 ให้ AI หาการ์ดและจับคู่รางวัล
                </button>
                <span className="text-xs text-muted">AI อ่านป้าย PSA แล้ววางกรอบให้ ตรวจ/แก้ก่อนบันทึก</span>
              </div>
              {aiMsg && <p className="text-xs text-gold">{aiMsg}</p>}
            </div>
            <p className="text-sm">
              {selected ? (
                <>
                  ลากกรอบรอบ slab ของ{" "}
                  <b className="text-gold">
                    {label(selected)} · {selected.name}
                  </b>
                </>
              ) : (
                <span className="text-muted">
                  กดชื่อรางวัลด้านล่างเพื่อเลือกใบที่จะตัด หรือกดบันทึกได้เลย
                </span>
              )}
            </p>
            <div className="flex justify-center rounded-lg border border-line bg-black/40">
              {/* The frame hugs the photo exactly, so pointer positions map straight onto photo pixels. */}
              <div
                className="relative inline-block touch-none select-none"
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                style={{ cursor: sel != null ? "crosshair" : "default" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgRef}
                  src={src}
                  alt=""
                  className="block h-auto max-h-[55vh] w-auto max-w-full"
                  draggable={false}
                  onLoad={() => setBoxes((b) => ({ ...b }))}
                />
                {list.map((p) =>
                  boxes[p.id] ? (
                    <div
                      key={p.id}
                      className={`pointer-events-none absolute border-2 ${p.id === sel ? "border-gold" : unsure[p.id] != null ? "border-orange-400" : "border-emerald-400"}`}
                      style={pct(boxes[p.id])}
                      title={unsure[p.id] || undefined}
                    >
                      <span className="absolute left-0 top-0 bg-black/75 px-1 text-[10px] font-bold text-white">
                        {label(p)}
                      </span>
                    </div>
                  ) : null,
                )}
                {spare.map((b, i) => (
                  <div key={`s${i}`} className="pointer-events-none absolute border-2 border-dashed border-slate-400/80" style={pct(b)}>
                    <span className="absolute left-0 top-0 bg-black/75 px-1 text-[10px] font-bold text-slate-200">?</span>
                  </div>
                ))}
                {drag && (
                  <div
                    className="pointer-events-none absolute border-2 border-dashed border-gold bg-gold/10"
                    style={pct(drag)}
                  />
                )}
              </div>
            </div>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {list.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSel(p.id)}
                  className={`rounded-full border px-2.5 py-1 text-xs ${p.id === sel ? "border-gold bg-gold/15 text-gold" : boxes[p.id] ? "border-emerald-400/70 text-emerald-300" : "border-line"}`}
                  title={p.name}
                >
                  {boxes[p.id] ? (unsure[p.id] != null ? "? " : "✓ ") : ""}
                  {label(p)}{" "}
                  <span className="text-muted">{p.name.slice(0, 18)}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {err && <p className="text-sm text-hit">{err}</p>}
        {busy && <p className="text-sm text-gold">{busy}</p>}
        <div className="flex justify-end gap-2">
          {src && (
            <button
              className="btn-ghost mr-auto"
              onClick={() => {
                setSrc(null);
                setBoxes({});
                setSpare([]);
                setUnsure({});
                setAiMsg("");
              }}
            >
              เปลี่ยนรูป
            </button>
          )}
          <button className="btn-ghost" onClick={onClose}>
            ปิด
          </button>
          <button
            className="btn-gold"
            disabled={!!busy || !count}
            onClick={save}
          >
            ใส่รูป ({count} ใบ)
          </button>
        </div>
      </div>
    </Modal>
  );
}
