"use client";
// A player's board summary drawn as a picture (PNG) to send in LINE: save, copy or share it.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fmt, fromSlot } from "@/lib/calc";
import type { LedgerPlayer } from "./types";

const C = {
  ink: "#0a1022",
  panel: "#121a33",
  panel2: "#1a2446",
  line: "#2e3b66",
  gold: "#ffcf24",
  muted: "#cdd5ec",
  hit: "#ff5a6c",
  good: "#43e594",
  red: "#e3293b",
  ball: "#1f56d6",
  white: "#ffffff",
};
const W = 1080;
const PAD = 64;
const DISPLAY = '"Kanit", "IBM Plex Sans Thai", sans-serif';
const BODY = '"IBM Plex Sans Thai", "Kanit", sans-serif';

type SlipInput = {
  boardName: string;
  pricePerSp: number;
  buyback: number;
  perRow: number;
  player: LedgerPlayer;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}

/** Lay out the slip; with draw=false it only measures the height. */
function layout(ctx: CanvasRenderingContext2D, s: SlipInput, draw: boolean) {
  const p = s.player;
  const inner = W - PAD * 2;
  let y = 0;
  const text = (t: string, x: number, yy: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    if (!draw) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(t, x, yy);
  };

  // Header: Great-Ball style blue band with red patches.
  const headH = 250;
  if (draw) {
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, 99999);
    const g = ctx.createLinearGradient(0, 0, 0, headH);
    g.addColorStop(0, "#2a64e6");
    g.addColorStop(1, "#1745b5");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, headH);
    ctx.fillStyle = C.red;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(210, 0);
    ctx.lineTo(150, headH);
    ctx.lineTo(0, headH);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, 0);
    ctx.lineTo(W - 210, 0);
    ctx.lineTo(W - 150, headH);
    ctx.lineTo(W, headH);
    ctx.fill();
    // black / white / black band
    ctx.fillStyle = "#000";
    ctx.fillRect(0, headH, W, 10);
    ctx.fillStyle = C.white;
    ctx.fillRect(0, headH + 10, W, 8);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, headH + 18, W, 10);
  }
  text("สรุปยอดจุ่ม", W / 2, 78, `700 34px ${BODY}`, "rgba(255,255,255,0.85)", "center");
  // Long board names get a smaller title before anything is cut off.
  let size = 58;
  ctx.font = `800 ${size}px ${DISPLAY}`;
  while (size > 36 && ctx.measureText(s.boardName).width > inner - 200) ctx.font = `800 ${--size}px ${DISPLAY}`;
  text(fit(ctx, s.boardName, inner - 200), W / 2, 150, `800 ${size}px ${DISPLAY}`, C.white, "center");
  const today = new Date().toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" });
  text(`${fmt(s.pricePerSp)} บาท / SP · ${today}`, W / 2, 205, `500 30px ${BODY}`, "rgba(255,255,255,0.8)", "center");
  y = headH + 28 + 70;

  // Player
  text("ผู้เล่น", PAD, y, `500 30px ${BODY}`, C.muted);
  if (draw) ctx.font = `800 64px ${DISPLAY}`;
  text(fit(ctx, p.name, inner - 260), PAD, y + 70, `800 64px ${DISPLAY}`, C.gold);
  text(`${p.sp} SP`, W - PAD, y + 70, `800 64px ${DISPLAY}`, C.white, "right");
  y += 120;

  // Numbers as chips (prize numbers in red).
  text("เลขที่ได้", PAD, y, `600 30px ${BODY}`, C.muted);
  y += 22;
  const chipH = 74;
  let x = PAD;
  let rowY = y;
  ctx.font = `700 34px ${DISPLAY}`;
  const subFont = `500 20px ${BODY}`;
  const keyed = p.numbers.filter((n) => n.number != null);
  for (const n of keyed) {
    const main = String(n.number);
    const pos = n.slot != null ? (s.perRow > 1 ? `แถว ${fromSlot(n.slot, s.perRow).row} ซอง ${fromSlot(n.slot, s.perRow).env}` : `ซอง ${n.slot}`) : "";
    ctx.font = `700 34px ${DISPLAY}`;
    const mw = ctx.measureText(main).width;
    ctx.font = subFont;
    const sw = ctx.measureText(pos).width;
    const w = Math.max(mw, sw) + 40;
    if (x + w > W - PAD) {
      x = PAD;
      rowY += chipH + 12;
    }
    if (draw) {
      roundRect(ctx, x, rowY, w, chipH, 14);
      ctx.fillStyle = n.prize ? "rgba(255,90,108,0.18)" : C.panel2;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = n.prize ? C.hit : C.line;
      ctx.stroke();
    }
    text(main, x + w / 2, rowY + 40, `700 34px ${DISPLAY}`, n.prize ? C.hit : C.white, "center");
    text(pos, x + w / 2, rowY + 64, subFont, C.muted, "center");
    x += w + 12;
  }
  if (!keyed.length) text("ยังไม่ได้คีย์เลข", PAD, rowY + 44, `500 30px ${BODY}`, C.muted);
  y = rowY + chipH + 30;
  const waiting = p.sp - keyed.length;
  if (waiting > 0) {
    text(`รอคีย์เลขอีก ${waiting} ซอง`, PAD, y + 10, `500 26px ${BODY}`, C.gold);
    y += 46;
  }

  // Prize hits
  if (p.hits.length) {
    y += 10;
    const boxH = 30 + p.hits.length * 56 + 20;
    if (draw) {
      roundRect(ctx, PAD, y, inner, boxH, 18);
      ctx.fillStyle = "rgba(255,207,36,0.10)";
      ctx.fill();
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    let hy = y + 62;
    for (const h of p.hits) {
      const tag = h.kind === "last_one" ? "LAST ONE" : `No.${h.number}`;
      const how = h.resolution === "sellback" ? `ขายคืน ${fmt(h.payout)}` : "รับการ์ด";
      text(`★ ${tag}`, PAD + 28, hy, `800 32px ${DISPLAY}`, C.gold);
      if (draw) ctx.font = `600 32px ${BODY}`;
      text(fit(ctx, h.prize_name, inner - 520), PAD + 230, hy, `600 32px ${BODY}`, C.white);
      text(how, W - PAD - 28, hy, `500 28px ${BODY}`, C.muted, "right");
      hy += 56;
    }
    y += boxH + 30;
  }

  // Money lines
  const lines: [string, string, string?][] = [];
  lines.push(["ราคาเต็ม", fmt(p.list)]);
  if (p.saved > 0) lines.push(["ส่วนลดโปร", `−${fmt(p.saved)}`, C.good]);
  if (p.discount > 0) lines.push(["ส่วนลดพิเศษ", `−${fmt(p.discount)}`, C.good]);
  lines.push(["ค่าจุ่ม", fmt(p.charges)]);
  if (p.buybacks) lines.push([`Buyback ${p.buybacks} ใบ × ${fmt(s.buyback)}`, `−${fmt(p.buybacks * s.buyback)}`, C.good]);
  const sell = p.payouts - p.buybacks * s.buyback;
  if (sell > 0) lines.push(["ขายรางวัลคืนร้าน", `−${fmt(sell)}`, C.good]);
  if (p.paid) lines.push(["ชำระแล้ว", `−${fmt(p.paid)}`, C.good]);
  y += 10;
  for (const [label, val, color] of lines) {
    text(label, PAD, y + 34, `500 32px ${BODY}`, C.muted);
    text(val, W - PAD, y + 34, `700 34px ${DISPLAY}`, color || C.white, "right");
    if (draw) {
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD, y + 56, inner, 2);
    }
    y += 64;
  }

  // Bottom line
  y += 26;
  const owe = p.owed > 0, back = p.owed < 0;
  const boxH = 170;
  if (draw) {
    roundRect(ctx, PAD, y, inner, boxH, 22);
    ctx.fillStyle = owe ? C.gold : back ? C.good : C.panel2;
    ctx.fill();
  }
  const ink = owe || back ? C.ink : C.white;
  text(owe ? "ยอดที่ต้องชำระให้ร้าน" : back ? "ร้านจะโอนคืนให้คุณ" : "ยอดเคลียร์แล้ว", W / 2, y + 62, `600 34px ${BODY}`, ink, "center");
  text(owe || back ? `${fmt(Math.abs(p.owed))} บาท` : "✓", W / 2, y + 138, `800 70px ${DISPLAY}`, ink, "center");
  y += boxH + 50;
  text("ขอบคุณที่ร่วมสนุกครับ", W / 2, y, `500 26px ${BODY}`, C.muted, "center");
  y += 50;
  return y;
}

export async function renderSlip(s: SlipInput) {
  // Make sure the web fonts (Thai glyphs too) are ready before drawing.
  try {
    await Promise.all([
      document.fonts.load(`800 40px "Kanit"`, "กข0123"),
      document.fonts.load(`700 40px "Kanit"`, "กข0123"),
      document.fonts.load(`500 30px "IBM Plex Sans Thai"`, "กข0123"),
      document.fonts.load(`600 30px "IBM Plex Sans Thai"`, "กข0123"),
      document.fonts.load(`700 30px "IBM Plex Sans Thai"`, "กข0123"),
    ]);
  } catch {}
  const probe = document.createElement("canvas").getContext("2d")!;
  const h = Math.ceil(layout(probe, s, false));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.textBaseline = "alphabetic";
  layout(ctx, s, true);
  return canvas;
}

const fileName = (s: SlipInput) => `${s.boardName} ${s.player.name}`.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "_") + ".png";

/** "รูปสรุป" button: opens a preview with save / copy / share. */
export function SlipButton({ input, className, label = "รูปสรุป" }: { input: SlipInput; className?: string; label?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => void (urlRef.current && URL.revokeObjectURL(urlRef.current)), []);
  useEffect(() => {
    if (!url) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setUrl(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [url]);

  const open = async () => {
    setBusy(true);
    setMsg("");
    try {
      const canvas = await renderSlip(input);
      const b = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (!b) throw new Error("สร้างรูปไม่สำเร็จ");
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(b);
      setBlob(b);
      setUrl(urlRef.current);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const file = () => new File([blob!], fileName(input), { type: "image/png" });
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare && !!blob && navigator.canShare({ files: [file()] });
  const canCopy = typeof window !== "undefined" && "ClipboardItem" in window && !!navigator.clipboard?.write;

  const save = () => {
    const a = document.createElement("a");
    a.href = url!;
    a.download = fileName(input);
    a.click();
    setMsg("บันทึกรูปแล้ว");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob! })]);
      setMsg("คัดลอกรูปแล้ว ไปวางในแชท LINE ได้เลย");
    } catch {
      setMsg("คัดลอกรูปไม่ได้ในเบราว์เซอร์นี้ ใช้ปุ่มบันทึกรูปแทน");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ files: [file()], title: `สรุปยอด ${input.player.name}` });
    } catch {}
  };

  return (
    <>
      <button type="button" className={className || "btn-ghost px-2 py-1 text-xs"} disabled={busy} onClick={open}>
        {busy ? "กำลังสร้างรูป..." : label}
      </button>
      {url &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/80 p-4" onClick={() => setUrl(null)}>
            <div className="card my-6 w-full max-w-md space-y-3 p-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">รูปสรุปของ {input.player.name}</h3>
                <button className="text-muted" onClick={() => setUrl(null)}>
                  ✕
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`สรุปยอด ${input.player.name}`} className="w-full rounded-lg border border-line" />
              <div className="flex flex-wrap gap-2">
                {canShare && (
                  <button className="btn-gold flex-1" onClick={share}>
                    ส่งเข้า LINE / แชร์
                  </button>
                )}
                {canCopy && (
                  <button className={canShare ? "btn-ghost flex-1" : "btn-gold flex-1"} onClick={copy}>
                    คัดลอกรูป
                  </button>
                )}
                <button className="btn-ghost flex-1" onClick={save}>
                  บันทึกรูป
                </button>
              </div>
              {msg && <p className="text-xs text-good">{msg}</p>}
              <p className="text-xs text-muted">บนมือถือกด "ส่งเข้า LINE / แชร์" แล้วเลือก LINE · บนคอมกด "คัดลอกรูป" แล้ววางในแชท หรือกดค้างที่รูปเพื่อบันทึก</p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
