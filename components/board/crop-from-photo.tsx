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

type Box = { x: number; y: number; w: number; h: number }; // in the photo's own pixels
type P = {
  id: number;
  name: string;
  number: number | null;
  is_last_one: boolean;
  photo_id?: number | null;
};

/** The card window of a PSA slab: drops the label band at the top and the clear edge. */
const CARD_WINDOW = { top: 0.255, bottom: 0.965, left: 0.075, right: 0.925 };

function cropData(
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
    if (!b || sel == null || b.w < 12 || b.h < 12) return;
    setBoxes((x) => ({ ...x, [sel]: b }));
    // Move on to the next prize that has no box yet.
    const i = list.findIndex((p) => p.id === sel);
    const next = [...list.slice(i + 1), ...list.slice(0, i)].find(
      (p) => !boxes[p.id] && p.id !== sel,
    );
    setSel(next?.id ?? null);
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
                      className={`pointer-events-none absolute border-2 ${p.id === sel ? "border-gold" : "border-emerald-400"}`}
                      style={pct(boxes[p.id])}
                    >
                      <span className="absolute left-0 top-0 bg-black/75 px-1 text-[10px] font-bold text-white">
                        {label(p)}
                      </span>
                    </div>
                  ) : null,
                )}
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
                  {boxes[p.id] ? "✓ " : ""}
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
