"use client";
// The board's poster drawn from its data (prices, promos, prize tiles), with live status:
// prizes already won are stamped, and the header says how many SP are left.
import { fmt } from "@/lib/calc";
import { ImageButton } from "./player-slip";

const W = 1080;
const PAD = 56;
const DISPLAY = '"Kanit", "IBM Plex Sans Thai", sans-serif';
const BODY = '"IBM Plex Sans Thai", "Kanit", sans-serif';
const C = { ink: "#0a1022", panel: "#121a33", line: "#2e3b66", gold: "#ffcf24", red: "#e3293b", muted: "#cdd5ec", white: "#ffffff", good: "#43e594" };

export type PosterPrize = {
  number: number | null;
  name: string;
  value: number;
  isLastOne: boolean;
  drawn: boolean;
  winner?: string;
  /** Same-origin URL of the shop's own photo of this card, if any. */
  photo?: string | null;
};
export type PosterInput = {
  boardName: string;
  pricePerSp: number;
  promo: string;
  totalSp: number;
  soldSp: number;
  closed: boolean;
  prizes: PosterPrize[];
  /** false = clean poster for announcing a new board (no stamps, no counter). */
  live: boolean;
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function fit(ctx: CanvasRenderingContext2D, t: string, max: number) {
  if (ctx.measureText(t).width <= max) return t;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}
/** Wrap into at most `lines` lines (Thai has no spaces, so break by characters when needed). */
function wrap(ctx: CanvasRenderingContext2D, t: string, max: number, lines: number) {
  const out: string[] = [];
  let rest = t.trim();
  while (rest && out.length < lines) {
    if (ctx.measureText(rest).width <= max) {
      out.push(rest);
      rest = "";
      break;
    }
    let cut = rest.length;
    while (cut > 1 && ctx.measureText(rest.slice(0, cut)).width > max) cut--;
    const sp = rest.lastIndexOf(" ", cut);
    if (sp > cut * 0.5) cut = sp;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest && out.length) out[out.length - 1] = fit(ctx, out[out.length - 1] + " " + rest, max);
  return out;
}
function starburst(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const n = 18;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rad = i % 2 ? r * 0.8 : r;
    ctx.lineTo(cx + Math.cos(a) * rad * 1.3, cy + Math.sin(a) * rad * 0.95);
  }
  ctx.closePath();
}

async function loadImg(src: string) {
  return new Promise<HTMLImageElement | null>((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

async function loadFonts() {
  try {
    await Promise.all(
      [`800 40px "Kanit"`, `700 40px "Kanit"`, `500 30px "IBM Plex Sans Thai"`, `600 30px "IBM Plex Sans Thai"`, `700 30px "IBM Plex Sans Thai"`].map((f) =>
        document.fonts.load(f, "กข0123")
      )
    );
  } catch {}
}

function layout(ctx: CanvasRenderingContext2D, s: PosterInput, imgs: (HTMLImageElement | null)[], draw: boolean) {
  const inner = W - PAD * 2;
  const text = (t: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    if (!draw) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(t, x, y);
  };

  // Header: Great-Ball top.
  const headH = 300;
  if (draw) {
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, 99999);
    const g = ctx.createLinearGradient(0, 0, 0, headH);
    g.addColorStop(0, "#2d6af0");
    g.addColorStop(1, "#1642b0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, headH);
    // light rays
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2, headH + 120);
      const a1 = Math.PI + (i * Math.PI) / 14, a2 = a1 + Math.PI / 28;
      ctx.lineTo(W / 2 + Math.cos(a1) * 1200, headH + 120 + Math.sin(a1) * 1200);
      ctx.lineTo(W / 2 + Math.cos(a2) * 1200, headH + 120 + Math.sin(a2) * 1200);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = C.red;
    for (const [a, b, c] of [
      [0, 230, 160],
      [W, W - 230, W - 160],
    ]) {
      ctx.beginPath();
      ctx.moveTo(a, 0);
      ctx.lineTo(b, 0);
      ctx.lineTo(c, headH);
      ctx.lineTo(a, headH);
      ctx.fill();
    }
    ctx.fillStyle = "#000";
    ctx.fillRect(0, headH, W, 12);
    ctx.fillStyle = C.white;
    ctx.fillRect(0, headH + 12, W, 10);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, headH + 22, W, 12);
  }
  // Board name, shrinking then wrapping to two lines if long.
  let size = 74;
  ctx.font = `800 ${size}px ${DISPLAY}`;
  while (size > 48 && ctx.measureText(s.boardName).width > inner - 260) ctx.font = `800 ${--size}px ${DISPLAY}`;
  const nameLines = wrap(ctx, s.boardName, inner - 260, 2);
  const ny = nameLines.length > 1 ? 100 : 130;
  nameLines.forEach((l, i) => text(l, W / 2, ny + i * (size + 6), `800 ${size}px ${DISPLAY}`, C.white, "center"));
  // Price pill
  const priceT = `${fmt(s.pricePerSp)} บาท / SP`;
  ctx.font = `800 40px ${DISPLAY}`;
  const pw = ctx.measureText(priceT).width + 60;
  const py = headH - 92;
  if (draw) {
    rr(ctx, W / 2 - pw / 2, py, pw, 64, 32);
    ctx.fillStyle = C.gold;
    ctx.fill();
  }
  text(priceT, W / 2, py + 46, `800 40px ${DISPLAY}`, C.ink, "center");
  let y = headH + 34;

  // Promos
  if (s.promo) {
    const h = 70;
    if (draw) {
      ctx.fillStyle = "rgba(255,207,36,0.16)";
      ctx.fillRect(0, y, W, h);
    }
    ctx.font = `700 32px ${BODY}`;
    text(fit(ctx, `โปร: ${s.promo}`, inner), W / 2, y + 47, `700 32px ${BODY}`, C.gold, "center");
    y += h;
  }

  // Live status: SP left + progress
  if (s.live) {
    y += 30;
    const left = Math.max(0, s.totalSp - s.soldSp);
    const prizesLeft = s.prizes.filter((p) => !p.isLastOne && !p.drawn).length;
    const all = s.prizes.filter((p) => !p.isLastOne).length;
    text(s.closed || left === 0 ? "SOLD OUT" : `เหลือ ${left} SP`, PAD, y + 50, `800 56px ${DISPLAY}`, s.closed || left === 0 ? C.red : C.gold);
    text(`จาก ${s.totalSp} SP · รางวัลเหลือ ${prizesLeft}/${all}`, W - PAD, y + 48, `600 30px ${BODY}`, C.muted, "right");
    y += 74;
    if (draw) {
      rr(ctx, PAD, y, inner, 22, 11);
      ctx.fillStyle = C.panel;
      ctx.fill();
      const f = s.totalSp ? Math.min(1, s.soldSp / s.totalSp) : 0;
      if (f > 0) {
        rr(ctx, PAD, y, Math.max(22, inner * f), 22, 11);
        ctx.fillStyle = C.red;
        ctx.fill();
      }
    }
    y += 22;
  } else {
    y += 10;
    text(`ทั้งหมด ${s.totalSp} SP · ${s.prizes.filter((p) => !p.isLastOne).length} รางวัล`, W / 2, y + 44, `600 32px ${BODY}`, C.muted, "center");
    y += 60;
  }
  y += 36;

  // Prize tiles
  const cols = s.prizes.length <= 4 ? 2 : s.prizes.length <= 9 ? 3 : 4;
  const gap = 20;
  const tw = (inner - gap * (cols - 1)) / cols;
  const hasPhotos = imgs.some(Boolean);
  const photoH = hasPhotos ? Math.round(tw * 1.25) : 0;
  const burstR = Math.min(62, tw / 4);
  const th = 84 + (hasPhotos ? photoH + 8 : 0) + 72 + burstR * 1.9 + 18;
  s.prizes.forEach((p, i) => {
    const x = PAD + (i % cols) * (tw + gap);
    const ty = y + Math.floor(i / cols) * (th + gap);
    if (!draw) return;
    // card
    rr(ctx, x, ty, tw, th, 18);
    ctx.fillStyle = p.isLastOne ? "#fff6d0" : C.white;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = p.isLastOne ? C.gold : C.red;
    ctx.stroke();
    // number
    ctx.textAlign = "left";
    if (p.isLastOne) text("LAST ONE", x + tw / 2, ty + 62, `800 ${tw < 260 ? 36 : 44}px ${DISPLAY}`, C.red, "center");
    else {
      ctx.font = `700 26px ${DISPLAY}`;
      const nw = ctx.measureText("No.").width;
      const numF = tw < 260 ? 50 : 58;
      ctx.font = `800 ${numF}px ${DISPLAY}`;
      const numW = ctx.measureText(String(p.number ?? "")).width;
      const sx = x + tw / 2 - (nw + 6 + numW) / 2;
      text("No.", sx, ty + 66, `700 26px ${DISPLAY}`, C.ink);
      text(String(p.number ?? ""), sx + nw + 6, ty + 68, `800 ${numF}px ${DISPLAY}`, C.ink);
    }
    let cy = ty + 84;
    // photo
    if (hasPhotos) {
      const im = imgs[i];
      const px = x + 18, pw2 = tw - 36;
      if (im) {
        const r = Math.min(pw2 / im.width, photoH / im.height);
        const dw = im.width * r, dh = im.height * r;
        ctx.drawImage(im, px + (pw2 - dw) / 2, cy + (photoH - dh) / 2, dw, dh);
      } else {
        // No photo yet: a plain slab-like card with the prize number, so the grid still looks finished.
        rr(ctx, px, cy, pw2, photoH, 12);
        const g2 = ctx.createLinearGradient(0, cy, 0, cy + photoH);
        g2.addColorStop(0, p.isLastOne ? "#fff0b3" : "#e9eefb");
        g2.addColorStop(1, p.isLastOne ? "#ffe07a" : "#c9d4f2");
        ctx.fillStyle = g2;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = p.isLastOne ? C.gold : "#9fb0dd";
        ctx.stroke();
        text(p.isLastOne ? "★" : String(p.number ?? ""), x + tw / 2, cy + photoH / 2 + 34, `800 ${Math.round(photoH / 3.2)}px ${DISPLAY}`, "rgba(22,66,176,0.25)", "center");
      }
      cy += photoH + 8;
    }
    // name (2 lines)
    const nf = tw < 260 ? 24 : 28;
    ctx.font = `700 ${nf}px ${BODY}`;
    wrap(ctx, p.name, tw - 30, 2).forEach((l, k) => text(l, x + tw / 2, cy + 34 + k * (nf + 8), `700 ${nf}px ${BODY}`, C.ink, "center"));
    // price starburst
    if (p.value) {
      const bx = x + tw / 2, by = ty + th - burstR * 0.95 - 14;
      starburst(ctx, bx, by, burstR);
      ctx.fillStyle = C.red;
      ctx.fill();
      let fs = Math.round(burstR * 0.62);
      ctx.font = `800 ${fs}px ${DISPLAY}`;
      while (fs > 16 && ctx.measureText(fmt(p.value)).width > burstR * 1.85) ctx.font = `800 ${--fs}px ${DISPLAY}`;
      text(fmt(p.value), bx, by + fs * 0.36, `800 ${fs}px ${DISPLAY}`, C.white, "center");
    }
    // won: dim + stamp
    if (s.live && p.drawn) {
      rr(ctx, x, ty, tw, th, 18);
      ctx.fillStyle = "rgba(10,16,34,0.62)";
      ctx.fill();
      ctx.save();
      ctx.translate(x + tw / 2, ty + th / 2 - 10);
      ctx.rotate(-0.22);
      const stf = tw < 260 ? 42 : 54;
      ctx.font = `800 ${stf}px ${DISPLAY}`;
      const sw = Math.min(tw - 20, ctx.measureText("ออกแล้ว").width + 40);
      rr(ctx, -sw / 2, -stf * 0.85, sw, stf * 1.5, 12);
      ctx.lineWidth = 7;
      ctx.strokeStyle = C.red;
      ctx.stroke();
      ctx.fillStyle = "rgba(227,41,59,0.18)";
      ctx.fill();
      ctx.fillStyle = "#ff5a6c";
      ctx.textAlign = "center";
      ctx.fillText("ออกแล้ว", 0, stf * 0.27);
      ctx.restore();
      if (p.winner) {
        ctx.font = `700 28px ${BODY}`;
        text(fit(ctx, p.winner, tw - 40), x + tw / 2, ty + th / 2 + 76, `700 28px ${BODY}`, C.white, "center");
      }
    }
  });
  y += Math.ceil(s.prizes.length / cols) * (th + gap) + 30;

  const total = s.prizes.reduce((a, p) => a + (p.value || 0), 0);
  const leftV = s.prizes.filter((p) => !p.drawn).reduce((a, p) => a + (p.value || 0), 0);
  text(
    s.live ? `มูลค่ารางวัลที่ยังไม่ออก ${fmt(leftV)} บาท` : `มูลค่ารางวัลรวม ${fmt(total)} บาท`,
    W / 2,
    y + 30,
    `700 34px ${BODY}`,
    C.gold,
    "center"
  );
  y += 60;
  if (s.live) {
    const now = new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    text(`อัปเดต ${now}`, W / 2, y + 20, `500 24px ${BODY}`, C.muted, "center");
    y += 40;
  }
  return y + 40;
}

export async function renderPoster(s: PosterInput) {
  await loadFonts();
  const imgs = await Promise.all(s.prizes.map((p) => (p.photo ? loadImg(p.photo) : Promise.resolve(null))));
  const probe = document.createElement("canvas").getContext("2d")!;
  const h = Math.ceil(layout(probe, s, imgs, false));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = h;
  layout(canvas.getContext("2d")!, s, imgs, true);
  return canvas;
}

export function PosterButtons({ input, className }: { input: Omit<PosterInput, "live">; className?: string }) {
  const base = input.boardName.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "_");
  return (
    <>
      <ImageButton
        className={className || "btn-ghost"}
        label="🖼 โปสเตอร์ + สถานะ"
        title="โปสเตอร์กระดาน (สถานะล่าสุด)"
        name={`${base}_สถานะ.png`}
        render={() => renderPoster({ ...input, live: true })}
      />
      <ImageButton
        className={className || "btn-ghost"}
        label="🖼 โปสเตอร์เปิดกระดาน"
        title="โปสเตอร์เปิดกระดาน"
        name={`${base}_โปสเตอร์.png`}
        render={() => renderPoster({ ...input, live: false })}
      />
    </>
  );
}
