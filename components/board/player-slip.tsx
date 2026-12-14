"use client";
// A player's board summary drawn as a picture (PNG) to send in LINE: save, copy or share it.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { discountLines, fmt, fromSlot } from "@/lib/calc";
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

export type SlipInput = {
  /** For naming the discounts ("3 SP DEAL", "10 SP แรก ×3"). */
  board?: { promos: { sp: number; price: number; label?: string }[]; early_sp?: number; early_price?: number };
  boardName: string;
  pricePerSp: number;
  /** The board's promotions in one line (shown under the price). */
  promo?: string;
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

/** A gold strip under the header naming the board's promotions; returns the new y. */
function promoStrip(ctx: CanvasRenderingContext2D, promo: string | undefined, y: number, draw: boolean) {
  if (!promo) return y;
  const h = 64;
  if (draw) {
    ctx.fillStyle = "rgba(255,207,36,0.14)";
    ctx.fillRect(0, y, W, h);
    ctx.fillStyle = C.gold;
    ctx.fillRect(0, y + h - 3, W, 3);
    ctx.font = `700 28px ${BODY}`;
    ctx.fillStyle = C.gold;
    ctx.textAlign = "center";
    ctx.fillText(fit(ctx, `โปร: ${promo}`, W - PAD * 2), W / 2, y + 42);
  }
  return y + h;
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
  y = headH + 28;
  y = promoStrip(ctx, s.promo, y, draw);
  y += 70;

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
  for (const [label, amt] of discountLines(s.board || { promos: [] }, p)) lines.push([label, `−${fmt(amt)}`, C.good]);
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

async function loadFonts() {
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
}

export async function renderSlip(s: SlipInput) {
  await loadFonts();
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

/** "รูปสรุป" button for one player. */
export function SlipButton({ input, className, label = "รูปสรุป" }: { input: SlipInput; className?: string; label?: string }) {
  return <ImageButton render={() => renderSlip(input)} name={fileName(input)} title={`รูปสรุปของ ${input.player.name}`} className={className} label={label} />;
}

/** A button that draws a picture, then opens a preview with share / copy / save. */
export function ImageButton({
  render,
  name,
  title,
  className,
  label,
}: {
  render: () => Promise<HTMLCanvasElement>;
  name: string;
  title: string;
  className?: string;
  label: string;
}) {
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
      const canvas = await render();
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

  const file = () => new File([blob!], name, { type: "image/png" });
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare && !!blob && navigator.canShare({ files: [file()] });
  const canCopy = typeof window !== "undefined" && "ClipboardItem" in window && !!navigator.clipboard?.write;

  const save = () => {
    const a = document.createElement("a");
    a.href = url!;
    a.download = name;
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
      await navigator.share({ files: [file()], title });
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
                <h3 className="font-semibold">{title}</h3>
                <button className="text-muted" onClick={() => setUrl(null)}>
                  ✕
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={title} className="w-full rounded-lg border border-line" />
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

/* ---------------- Whole-board summary for the shop owner ---------------- */

export type BoardSummaryInput = {
  boardName: string;
  pricePerSp: number;
  promo?: string;
  totalSp: number;
  status: string;
  stats: { soldSp: number; revenue: number; discounts: number; payouts: number; goodsOut: number; pnl: number };
  players: LedgerPlayer[];
  hits: { tag: string; prize: string; value: number; player: string; how: string }[];
};

function boardLayout(ctx: CanvasRenderingContext2D, s: BoardSummaryInput, draw: boolean) {
  const inner = W - PAD * 2;
  const text = (t: string, x: number, yy: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    if (!draw) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(t, x, yy);
  };
  const headH = 230;
  if (draw) {
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, 99999);
    const g = ctx.createLinearGradient(0, 0, 0, headH);
    g.addColorStop(0, "#2a64e6");
    g.addColorStop(1, "#1745b5");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, headH);
    ctx.fillStyle = C.red;
    for (const [a, b2, c2] of [
      [0, 210, 150],
      [W, W - 210, W - 150],
    ]) {
      ctx.beginPath();
      ctx.moveTo(a, 0);
      ctx.lineTo(b2, 0);
      ctx.lineTo(c2, headH);
      ctx.lineTo(a, headH);
      ctx.fill();
    }
    ctx.fillStyle = "#000";
    ctx.fillRect(0, headH, W, 10);
    ctx.fillStyle = C.white;
    ctx.fillRect(0, headH + 10, W, 8);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, headH + 18, W, 10);
  }
  text("สรุปยอดทั้งกระดาน", W / 2, 72, `700 34px ${BODY}`, "rgba(255,255,255,0.85)", "center");
  let size = 56;
  ctx.font = `800 ${size}px ${DISPLAY}`;
  while (size > 36 && ctx.measureText(s.boardName).width > inner - 200) ctx.font = `800 ${--size}px ${DISPLAY}`;
  text(fit(ctx, s.boardName, inner - 200), W / 2, 142, `800 ${size}px ${DISPLAY}`, C.white, "center");
  const now = new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  text(`${fmt(s.pricePerSp)} บาท / SP · ${s.status === "closed" ? "ปิดแล้ว" : "ยังเปิดอยู่"} · ${now}`, W / 2, 192, `500 28px ${BODY}`, "rgba(255,255,255,0.8)", "center");
  let y = headH + 28;
  y = promoStrip(ctx, s.promo, y, draw);
  y += 36;

  // Stat tiles: 3 per row.
  const owedSum = s.players.filter((p) => p.owed > 0).reduce((a, p) => a + p.owed, 0);
  const owedN = s.players.filter((p) => p.owed > 0).length;
  const backSum = s.players.filter((p) => p.owed < 0).reduce((a, p) => a - p.owed, 0);
  const tiles: [string, string, string, string?][] = [
    ["ขายได้", `${s.stats.soldSp}/${s.totalSp} SP`, `${s.players.length} คน`, C.gold],
    ["ยอดขาย", fmt(s.stats.revenue), s.stats.discounts ? `ส่วนลดโปร ${fmt(s.stats.discounts)}` : "บาท"],
    ["ร้านคืนเงิน", fmt(s.stats.payouts), "Buyback + ขายคืน"],
    ["การ์ดรางวัลออกไป", fmt(s.stats.goodsOut), `${s.hits.length} รางวัล`],
    ["กำไร", `${s.stats.pnl < 0 ? "−" : ""}${fmt(Math.abs(s.stats.pnl))}`, "บาท", s.stats.pnl >= 0 ? C.good : C.hit],
    ["ลูกค้าค้างจ่าย", fmt(owedSum), backSum ? `${owedN} คน · ร้านคืน ${fmt(backSum)}` : `${owedN} คน`, owedSum ? C.gold : C.good],
  ];
  const tw = (inner - 2 * 16) / 3, th = 138;
  tiles.forEach(([label, val, sub, color], i) => {
    const tx = PAD + (i % 3) * (tw + 16), ty = y + Math.floor(i / 3) * (th + 16);
    if (draw) {
      roundRect(ctx, tx, ty, tw, th, 16);
      ctx.fillStyle = C.panel;
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    text(label, tx + 22, ty + 40, `500 24px ${BODY}`, C.muted);
    if (draw) ctx.font = `800 40px ${DISPLAY}`;
    text(fit(ctx, val, tw - 44), tx + 22, ty + 90, `800 40px ${DISPLAY}`, color || C.white);
    if (draw) ctx.font = `500 21px ${BODY}`;
    text(fit(ctx, sub, tw - 44), tx + 22, ty + 122, `500 21px ${BODY}`, C.muted);
  });
  y += 2 * th + 16 + 50;

  // Player table
  text("ยอดรายคน", PAD, y, `800 36px ${DISPLAY}`, C.white);
  y += 26;
  const col = { sp: 420, charge: 580, back: 720, paid: 850, bal: W - PAD };
  const head = (yy: number) => {
    text("ผู้เล่น", PAD, yy, `600 22px ${BODY}`, C.muted);
    text("SP", col.sp, yy, `600 22px ${BODY}`, C.muted, "right");
    text("ค่าจุ่ม", col.charge, yy, `600 22px ${BODY}`, C.muted, "right");
    text("ร้านคืน", col.back, yy, `600 22px ${BODY}`, C.muted, "right");
    text("ชำระแล้ว", col.paid, yy, `600 22px ${BODY}`, C.muted, "right");
    text("ค้าง / คืน", col.bal, yy, `600 22px ${BODY}`, C.muted, "right");
  };
  head(y + 30);
  y += 46;
  if (draw) {
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, inner, 2);
  }
  const num = `700 28px ${DISPLAY}`;
  s.players.forEach((p, i) => {
    const hitLine = p.hits.map((h) => `${h.kind === "last_one" ? "LAST" : `No.${h.number}`} ${h.prize_name}`).join(", ");
    const rh = hitLine ? 96 : 66;
    if (draw && i % 2 === 0) {
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.fillRect(PAD, y + 2, inner, rh);
    }
    if (draw) ctx.font = `600 28px ${BODY}`;
    text(fit(ctx, p.name, col.sp - 70 - PAD), PAD + 8, y + 44, `600 28px ${BODY}`, C.white);
    text(String(p.sp), col.sp, y + 44, num, C.white, "right");
    text(fmt(p.charges), col.charge, y + 44, num, C.white, "right");
    text(p.payouts ? `−${fmt(p.payouts)}` : "-", col.back, y + 44, num, p.payouts ? C.good : C.muted, "right");
    text(p.paid ? fmt(p.paid) : "-", col.paid, y + 44, num, C.white, "right");
    text(p.owed > 0 ? fmt(p.owed) : p.owed < 0 ? `คืน ${fmt(-p.owed)}` : "✓ เคลียร์", col.bal, y + 44, num, p.owed > 0 ? C.gold : p.owed < 0 ? C.good : C.muted, "right");
    if (hitLine) {
      if (draw) ctx.font = `500 22px ${BODY}`;
      text(`★ ${fit(ctx, hitLine, inner - 60)}`, PAD + 8, y + 80, `500 22px ${BODY}`, C.hit);
    }
    y += rh;
    if (draw) {
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD, y + 2, inner, 1);
    }
  });
  if (!s.players.length) {
    text("ยังไม่มีผู้เล่น", W / 2, y + 50, `500 26px ${BODY}`, C.muted, "center");
    y += 70;
  }
  // Totals
  const sum = (f: (p: LedgerPlayer) => number) => s.players.reduce((a, p) => a + f(p), 0);
  y += 8;
  if (draw) {
    roundRect(ctx, PAD, y, inner, 70, 14);
    ctx.fillStyle = C.panel2;
    ctx.fill();
  }
  text("รวม", PAD + 16, y + 46, `800 30px ${DISPLAY}`, C.gold);
  text(String(sum((p) => p.sp)), col.sp, y + 46, num, C.white, "right");
  text(fmt(sum((p) => p.charges)), col.charge, y + 46, num, C.white, "right");
  const backAll = sum((p) => p.payouts), paidAll = sum((p) => p.paid);
  text(backAll ? `−${fmt(backAll)}` : "-", col.back, y + 46, num, backAll ? C.good : C.muted, "right");
  text(paidAll ? fmt(paidAll) : "-", col.paid, y + 46, num, paidAll ? C.white : C.muted, "right");
  text(fmt(owedSum), col.bal, y + 46, num, C.gold, "right");
  y += 70 + 50;

  // Prizes that came out
  if (s.hits.length) {
    text("รางวัลที่ออก", PAD, y, `800 36px ${DISPLAY}`, C.white);
    y += 20;
    for (const h of s.hits) {
      y += 50;
      text(h.tag, PAD + 8, y, `800 26px ${DISPLAY}`, C.gold);
      if (draw) ctx.font = `600 26px ${BODY}`;
      text(fit(ctx, h.prize, 330), PAD + 130, y, `600 26px ${BODY}`, C.white);
      const right = `${fmt(h.value)} · ${h.how}`;
      ctx.font = `500 24px ${BODY}`;
      const room = W - PAD - ctx.measureText(right).width - 24 - (PAD + 480);
      ctx.font = `600 26px ${BODY}`;
      text(`→ ${fit(ctx, h.player, Math.max(80, room - 30))}`, PAD + 480, y, `600 26px ${BODY}`, C.white);
      text(right, W - PAD, y, `500 24px ${BODY}`, C.muted, "right");
    }
    y += 50;
  }
  text("สร้างจากระบบ Breakboard", W / 2, y + 10, `500 22px ${BODY}`, C.muted, "center");
  return y + 50;
}

export async function renderBoardSummary(s: BoardSummaryInput) {
  await loadFonts();
  const probe = document.createElement("canvas").getContext("2d")!;
  const h = Math.ceil(boardLayout(probe, s, false));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = h;
  boardLayout(canvas.getContext("2d")!, s, true);
  return canvas;
}

export function BoardSummaryButton({ input, className }: { input: BoardSummaryInput; className?: string }) {
  const name = `สรุป ${input.boardName}`.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "_") + ".png";
  return <ImageButton render={() => renderBoardSummary(input)} name={name} title="รูปสรุปทั้งกระดาน" className={className} label="🖼 รูปสรุปทั้งกระดาน" />;
}
