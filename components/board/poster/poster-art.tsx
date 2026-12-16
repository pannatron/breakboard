"use client";
// The board poster itself, drawn as HTML at its real pixel size (e.g. 1920x1080) so it can be
// previewed scaled down and exported to PNG as-is. Layout adapts to however many prizes a board has:
// featured prizes go big along the top, the rest sit in grids beside or below the price ball,
// and the LAST ONE gets its own gold slab.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { fmt, prizeFallbackName } from "@/lib/calc";
import type { PosterSettings, Theme } from "./themes";

export type PosterItem = {
  id: number;
  number: number | null;
  name: string;
  /** For a prize group: the value of all its cards together. */
  value: number;
  photo?: string | null;
  pop?: string;
  /** The other cards won with the same number (a prize group), fanned beside this one. */
  extra?: PosterItem[];
};
export type PosterData = {
  w: number;
  h: number;
  theme: Theme;
  s: PosterSettings;
  pricePerSp: number;
  totalSp: number;
  buyback: number;
  deal: { n: number; old: number; now: number; save: number } | null;
  hits: number;
  top: PosterItem[];
  small: PosterItem[];
  /** LAST ONE prizes (usually one; all go to whoever buys the final SP). */
  lasts: PosterItem[];
};

const M = `"Montserrat","Kanit",sans-serif`;
const F = `"Fredoka","Kanit",sans-serif`;

/* ---------- helpers ---------- */

function rng(seed: number) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

/** Shrinks (or grows, up to `max`) its content to fit a w x h box, keeping it centred. */
function Fit({ w, h, max = 1.25, style, children }: { w: number; h: number; max?: number; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const nw = el.offsetWidth, nh = el.offsetHeight;
      if (nw && nh) setK(Math.min(max, w / nw, h / nh));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [w, h, max]);
  return (
    <div style={{ position: "absolute", width: w, height: h, display: "flex", alignItems: "center", justifyContent: "center", ...style }}>
      <div ref={ref} style={{ transform: `scale(${k})`, transformOrigin: "center", flex: "none" }}>
        {children}
      </div>
    </div>
  );
}

const yellowText: CSSProperties = {
  fontFamily: F,
  fontWeight: 700,
  color: "#ffcb05",
  filter:
    "drop-shadow(3px 0 0 #1a1a1a) drop-shadow(-3px 0 0 #1a1a1a) drop-shadow(0 3px 0 #1a1a1a) drop-shadow(0 -3px 0 #1a1a1a) drop-shadow(0 6px 0 #000)",
};

function Burst({ text, d, style }: { text: string; d: number; style?: CSSProperties }) {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const r = 50 * (i % 2 ? 0.8 : 1);
    return `${(50 + r * Math.cos((i * Math.PI) / 12)).toFixed(1)},${(50 + r * Math.sin((i * Math.PI) / 12)).toFixed(1)}`;
  }).join(" ");
  return (
    <div style={{ position: "absolute", width: d, height: d, zIndex: 9, transform: "rotate(-8deg)", filter: "drop-shadow(0 4px 8px rgba(0,0,0,.5))", ...style }}>
      <svg width={d} height={d} viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
        <defs>
          <radialGradient id="bbBurst" cx=".4" cy=".35" r=".7">
            <stop offset="0" stopColor="#ff7a7a" />
            <stop offset=".6" stopColor="#e0202f" />
            <stop offset="1" stopColor="#9c0f1b" />
          </radialGradient>
        </defs>
        <polygon points={pts} fill="url(#bbBurst)" stroke="#ffcb05" strokeWidth="3.5" />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontFamily: F, fontWeight: 700, fontSize: d * (text.length <= 6 ? 0.27 : 0.22), textShadow: "0 2px 0 rgba(0,0,0,.35)", whiteSpace: "nowrap" }}>
        {text}
      </div>
    </div>
  );
}

function CardArt({ item, w, h, last }: { item: PosterItem; w: number; h: number; last?: boolean }) {
  const r = Math.max(4, w * 0.04);
  if (item.photo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.photo} alt="" crossOrigin="anonymous" style={{ display: "block", width: w, height: h, objectFit: "cover", borderRadius: r }} />;
  // No photo yet: a tidy placeholder with the number and name, so the board still looks finished.
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: r,
        background: last ? "linear-gradient(160deg,#fff3c4,#f0c64a)" : "linear-gradient(160deg,#e9eefb,#b9c6ea)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: h * 0.04,
        padding: w * 0.08,
        textAlign: "center",
        color: "#1b2a55",
        boxSizing: "border-box",
      }}
    >
      <div style={{ fontFamily: F, fontWeight: 700, fontSize: w * 0.34, lineHeight: 1, opacity: 0.35 }}>{last ? "★" : item.number ?? "?"}</div>
      <div style={{ fontFamily: M, fontWeight: 800, fontSize: Math.max(9, w * 0.085), lineHeight: 1.2, overflow: "hidden", maxHeight: h * 0.45 }}>
        {/* A prize saved without a name shows only its number here. */}
        {item.name === prizeFallbackName(item.number, !!last) ? "" : item.name}
      </div>
    </div>
  );
}

/**
 * Several cards of one prize in the space of one card: smaller, side by side, overlapping a little
 * and tilted apart like a hand of cards, so each one is still easy to see. A "2 ใบ" tag on top.
 */
function CardFan({ items, w, h, k }: { items: PosterItem[]; w: number; h: number; k: number }) {
  const n = Math.min(items.length, 3);
  const pad = w * 0.035; // keeps the tilted corners inside the slab
  const cw = n === 2 ? w * 0.6 : w * 0.47; // each card
  const chh = (cw * 940) / 674;
  const step = n > 1 ? (w - 2 * pad - cw) / (n - 1) : 0; // 2 cards: they overlap by about a sixth
  const tilt = n === 2 ? 4 : 6;
  return (
    <div style={{ position: "relative", width: w, height: h }}>
      {items.slice(0, n).map((it, i) => {
        const a = n === 1 ? 0 : -tilt + (2 * tilt * i) / (n - 1);
        return (
          <div
            key={it.id}
            style={{
              position: "absolute",
              left: pad + step * i,
              top: (h - chh) * 0.62 + Math.abs(a) * k * 0.6,
              transform: `rotate(${a}deg)`,
              transformOrigin: "50% 90%",
              zIndex: i + 1,
              boxShadow: "0 4px 10px rgba(0,0,0,.45)",
              borderRadius: Math.max(4, cw * 0.04),
            }}
          >
            <CardArt item={it} w={cw} h={chh} />
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          zIndex: 9,
          padding: `${2 * k}px ${8 * k}px`,
          borderRadius: 999,
          background: "linear-gradient(180deg,#fff6b0,#ffcb05)",
          border: `${1.5 * k}px solid #1b1b1b`,
          fontFamily: M,
          fontWeight: 900,
          fontSize: 13 * k,
          color: "#b5141f",
          lineHeight: 1.1,
        }}
      >
        {items.length} ใบ
      </div>
    </div>
  );
}

function Slab({ item, w, kind, price, theme }: { item: PosterItem; w: number; kind: "hero" | "top" | "small" | "last"; price?: string; theme: Theme }) {
  const k = w / 200;
  const cw = w - 14 * k;
  const ch = (cw * 940) / 674;
  const last = kind === "last";
  const gold = kind === "hero" || last;
  const ring = kind === "hero" ? theme.hero : last ? "0 0 0 4px #ffcb05,0 0 0 8px #8a5a12,0 0 0 11px #ffcb05,0 0 60px rgba(255,210,60,.95),0 16px 30px rgba(0,0,0,.55)" : theme.slab;
  return (
    <div style={{ position: "relative", width: w, flex: "none" }}>
      {last && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: -w * 0.19,
            transform: "translateX(-50%) rotate(-4deg)",
            zIndex: 10,
            whiteSpace: "nowrap",
            padding: `${w * 0.02}px ${w * 0.08}px ${w * 0.03}px`,
            borderRadius: 999,
            lineHeight: 1,
            background: "linear-gradient(180deg,#fff6b0,#ffcb05 55%,#d99a00)",
            border: `${3 * k}px solid #1b1b1b`,
            boxShadow: `0 0 0 ${2 * k}px #fff3c4,0 0 26px rgba(255,210,60,.95),0 6px 14px rgba(0,0,0,.45)`,
            fontFamily: M,
            fontWeight: 900,
            fontSize: w * 0.13,
            letterSpacing: w * 0.008,
            color: "#b5141f",
          }}
        >
          LAST ONE
        </div>
      )}
      <div
        style={{
          position: "relative",
          width: w,
          padding: `${7 * k}px ${7 * k}px ${9 * k}px`,
          borderRadius: 10 * k > 12 ? 12 : 10,
          background: gold ? "linear-gradient(165deg,#fffbe6 0%,#fff1b8 40%,#f0cf6a 100%)" : "linear-gradient(165deg,#ffffff 0%,#f1f2f6 40%,#d5d8e1 100%)",
          boxShadow: ring,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", gap: 5 * k, alignItems: "stretch", marginBottom: 6 * k }}>
          <div
            style={{
              flex: last ? 1 : "0 0 auto",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: `${2 * k}px ${5 * k}px`,
              background: "#fff",
              border: `${2 * k}px solid #d9232c`,
              borderRadius: 3,
              fontFamily: M,
              fontWeight: 900,
              fontStyle: "italic",
              fontSize: (last ? 17 : 11) * k,
              lineHeight: 1.05,
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ color: "#1b3ea6" }}>PSA</span>&nbsp;<span style={{ color: "#d9232c" }}>10</span>
          </div>
          {!last && (
            <div
              style={{
                flex: 1,
                display: "flex",
                alignItems: "baseline",
                justifyContent: "center",
                gap: 3 * k,
                background: "#fff",
                border: `${2 * k}px solid #1a1a1a`,
                borderRadius: 3,
                color: "#111",
                fontFamily: M,
                fontWeight: 900,
                fontSize: (kind === "small" ? 34 : 26) * k,
                lineHeight: 1,
                padding: `${1 * k}px ${4 * k}px ${2 * k}px`,
                letterSpacing: -0.5,
                whiteSpace: "nowrap",
              }}
            >
              <span style={{ fontSize: 12 * k, fontWeight: 800 }}>No.</span>
              {item.number ?? "-"}
            </div>
          )}
        </div>
        {item.extra?.length ? <CardFan items={[item, ...item.extra]} w={cw} h={ch} k={k} /> : <CardArt item={item} w={cw} h={ch} last={last} />}
      </div>
      {price && (kind === "hero" ? <Burst text={price} d={w * 0.5} style={{ right: -w * 0.12, bottom: w * 0.18 }} /> : <Burst text={price} d={w * 0.44} style={{ right: -w * 0.1, bottom: -w * 0.1 }} />)}
      {item.pop && (
        <div
          style={{
            position: "absolute",
            left: -w * 0.07,
            bottom: w * 0.1,
            zIndex: 11,
            transform: "rotate(-6deg)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            lineHeight: 1,
            padding: `${w * 0.022}px ${w * 0.05}px ${w * 0.026}px`,
            borderRadius: w * 0.05,
            background: "linear-gradient(180deg,#2a2a2a,#050505)",
            border: `${2.5 * k}px solid #ffd34d`,
            boxShadow: "0 0 14px rgba(255,200,60,.55),0 6px 12px rgba(0,0,0,.6)",
          }}
        >
          <span style={{ fontFamily: M, fontWeight: 800, fontSize: w * 0.042, letterSpacing: w * 0.006, color: "#ffd34d", whiteSpace: "nowrap" }}>PSA 10 POP</span>
          <span style={{ fontFamily: F, fontWeight: 700, fontSize: w * 0.1, color: "#fff", marginTop: w * 0.008 }}>{item.pop}</span>
        </div>
      )}
    </div>
  );
}

function Icon({ kind, x, y, s, rot }: { kind: Theme["icon"]; x: number; y: number; s: number; rot: number }) {
  const base: CSSProperties = { position: "absolute", left: x, top: y, transform: `rotate(${rot}deg)`, opacity: 0.9 };
  if (kind === "flame")
    return (
      <svg width={s} height={s * 1.5} viewBox="0 0 60 90" style={{ ...base, filter: "drop-shadow(0 0 12px rgba(255,120,30,.9))" }}>
        <defs>
          <linearGradient id="bbFl" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#c4161c" />
            <stop offset=".45" stopColor="#ff6a1a" />
            <stop offset="1" stopColor="#ffd34d" />
          </linearGradient>
        </defs>
        <path d="M30 88 C8 84 2 62 12 46 C16 56 22 58 24 54 C18 38 26 20 38 4 C38 22 52 30 54 48 C58 66 48 86 30 88 Z" fill="url(#bbFl)" stroke="#2a0505" strokeWidth="3" strokeLinejoin="round" />
        <path d="M30 82 C20 80 16 70 22 60 C26 66 30 64 30 58 C38 64 42 76 30 82 Z" fill="#ffe680" />
      </svg>
    );
  if (kind === "star")
    return (
      <svg width={s * 1.2} height={s * 1.2} viewBox="0 0 100 100" style={{ ...base, filter: "drop-shadow(0 0 12px rgba(255,180,240,.9))" }}>
        <polygon points="50,4 62,38 98,38 69,60 80,95 50,74 20,95 31,60 2,38 38,38" fill="#ffd34d" stroke="#2a0d5c" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    );
  if (kind === "moon")
    return (
      <svg width={s * 1.2} height={s * 1.2} viewBox="0 0 100 100" style={{ ...base, filter: "drop-shadow(0 0 14px rgba(255,220,120,.8))" }}>
        <path d="M60 6 A44 44 0 1 0 94 64 A36 36 0 1 1 60 6 Z" fill="#ffd34d" stroke="#0b1430" strokeWidth="4" />
      </svg>
    );
  return (
    <svg width={s} height={s * 1.6} viewBox="0 0 50 80" style={{ ...base, filter: "drop-shadow(0 0 10px rgba(255,220,60,.8))" }}>
      <polygon points="30,0 4,44 22,44 14,80 46,30 28,30 38,0" fill="#ffcb05" stroke="#1a1a1a" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function Backdrop({ w, h, theme, rayY }: { w: number; h: number; theme: Theme; rayY: number }) {
  const r = rng(7);
  const balls = Array.from({ length: 14 }, () => ({ s: 120 + r() * 180, x: -60 + r() * (w + 60), y: -60 + r() * (h + 60), o: 0.05 + r() * 0.05 }));
  const R = w * 1.2;
  const rays = Array.from({ length: 36 }, (_, i) => {
    const a1 = (i * 10 * Math.PI) / 180, a2 = ((i * 10 + 5) * Math.PI) / 180;
    return `${w / 2},${rayY} ${(w / 2 + R * Math.cos(a1)).toFixed(0)},${(rayY + R * Math.sin(a1)).toFixed(0)} ${(w / 2 + R * Math.cos(a2)).toFixed(0)},${(rayY + R * Math.sin(a2)).toFixed(0)}`;
  });
  const p = rng(21);
  const dots =
    theme.particles === "none"
      ? []
      : Array.from({ length: theme.particles === "embers" ? 90 : 60 }, () => ({ r: 2 + p() * 4, x: p() * w, y: (theme.particles === "embers" ? h * 0.25 : 0) + p() * h * (theme.particles === "embers" ? 0.75 : 1), o: 0.35 + p() * 0.6 }));
  const f = rng(9);
  const flames =
    theme.particles === "embers"
      ? Array.from({ length: 26 }, (_, i) => {
          const fw = 120 + f() * 140, fh = fw * (1.6 + f()), fx = (i * w) / 25 - fw / 2 + (f() - 0.5) * 60;
          return { fw, fh, fx };
        })
      : [];
  return (
    <>
      <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
        {rays.map((pt, i) => (
          <polygon key={i} points={pt} fill={theme.rays} opacity={0.07} />
        ))}
      </svg>
      {balls.map((b, i) => (
        <svg key={i} width={b.s} height={b.s} viewBox="0 0 100 100" style={{ position: "absolute", left: b.x, top: b.y, opacity: b.o }}>
          <circle cx="50" cy="50" r="45" fill="none" stroke="#fff" strokeWidth="5" />
          <rect x="5" y="47" width="90" height="6" fill="#fff" />
          <circle cx="50" cy="50" r="14" fill="none" stroke="#fff" strokeWidth="5" />
        </svg>
      ))}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: h * 0.4, background: theme.glow }} />
      {flames.map((fl, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: fl.fx,
            bottom: -fl.fh * 0.35,
            width: fl.fw,
            height: fl.fh,
            borderRadius: "50% 50% 45% 45% / 70% 70% 30% 30%",
            background: "radial-gradient(ellipse at 50% 80%,rgba(255,200,80,.55),rgba(255,90,20,.35) 40%,rgba(180,20,10,0) 72%)",
            filter: "blur(14px)",
          }}
        />
      ))}
      {dots.map((d, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: d.x,
            top: d.y,
            width: d.r,
            height: d.r,
            borderRadius: "50%",
            background: theme.particles === "embers" ? "#ffd27a" : "#ffffff",
            boxShadow: theme.particles === "embers" ? `0 0 ${d.r * 3}px ${d.r}px rgba(255,120,30,.8)` : `0 0 ${d.r * 3}px ${d.r * 0.6}px rgba(255,255,255,.7)`,
            opacity: d.o,
          }}
        />
      ))}
    </>
  );
}

function Title({ d, ts }: { d: PosterData; ts: number }) {
  const { s, theme } = d;
  return (
    <div style={{ textAlign: "center", lineHeight: 1 }}>
      <div style={{ ...yellowText, fontSize: ts, letterSpacing: 4 }}>{s.title || " "}</div>
      <div
        style={{
          fontFamily: M,
          fontWeight: 800,
          fontSize: ts * 0.24,
          color: "#fff",
          marginTop: ts * 0.12,
          letterSpacing: ts * 0.08,
          textShadow: "0 3px 0 #000",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: ts * 0.18,
          whiteSpace: "nowrap",
        }}
      >
        {d.hits > 0 && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "baseline",
              gap: 6,
              padding: `${ts * 0.04}px ${ts * 0.2}px ${ts * 0.06}px`,
              borderRadius: 999,
              letterSpacing: 1,
              transform: "rotate(-3deg)",
              background: theme.badge,
              border: `3px solid ${theme.badgeBorder}`,
              boxShadow: "0 0 0 2px #000,0 0 18px rgba(255,255,255,.25)",
            }}
          >
            <span style={{ fontFamily: F, fontWeight: 700, fontSize: ts * 0.46, lineHeight: 1 }}>{d.hits}</span>
            <span style={{ fontFamily: M, fontWeight: 900, fontSize: ts * 0.26 }}>HITS</span>
          </span>
        )}
        {s.subtitle}
        {s.allPsa10 && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "baseline",
              gap: ts * 0.08,
              padding: `${ts * 0.04}px ${ts * 0.18}px ${ts * 0.06}px`,
              borderRadius: 999,
              letterSpacing: 1,
              transform: "rotate(3deg)",
              background: "linear-gradient(180deg,#fff6b0,#ffcb05 60%,#e0a800)",
              border: "3px solid #1a1a1a",
              boxShadow: "0 0 0 2px #ffcb05,0 0 18px rgba(255,220,60,.6)",
              textShadow: "none",
            }}
          >
            <span style={{ fontFamily: M, fontWeight: 900, fontSize: ts * 0.26, color: "#1a1a1a" }}>ALL</span>
            <span style={{ fontFamily: M, fontWeight: 900, fontStyle: "italic", fontSize: ts * 0.4, lineHeight: 1, color: "#1b3ea6" }}>
              PSA <span style={{ color: "#d9232c" }}>10</span>
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

function Ball({ d, p }: { d: PosterData; p: number }) {
  const { theme, s } = d;
  return (
    <div
      style={{
        width: p,
        height: p,
        borderRadius: "50%",
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        background: "#fff",
        border: "6px solid #1b1b1b",
        boxShadow: theme.ballRing,
        boxSizing: "border-box",
        flex: "none",
      }}
    >
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: "47%", background: theme.ballTop }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <defs>
            <clipPath id="bbBall">
              <rect x="0" y="0" width="100" height="47" />
            </clipPath>
          </defs>
          <g clipPath="url(#bbBall)" dangerouslySetInnerHTML={{ __html: theme.ballShapes }} />
        </svg>
        <div style={{ position: "absolute", left: 0, right: 0, top: "47%", height: "6%", background: "#1b1b1b" }} />
      </div>
      <div style={{ position: "relative", height: "47%", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: p * 0.01, paddingTop: p * 0.08, paddingBottom: d.deal ? p * 0.06 : 0 }}>
        <div style={{ fontFamily: M, fontWeight: 800, letterSpacing: 4, fontSize: p * 0.04, color: theme.priceLabel }}>PRICE PER SP</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: p * 0.015 }}>
          <span style={{ ...yellowText, fontSize: p * (fmt(d.pricePerSp).length > 6 ? 0.13 : 0.155), lineHeight: 0.95 }}>{fmt(d.pricePerSp)}</span>
          <span style={{ ...yellowText, fontSize: p * 0.085 }}>/SP</span>
        </div>
      </div>
      {d.deal && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%,-50%) rotate(-3deg)",
            zIndex: 4,
            padding: `${p * 0.018}px ${p * 0.06}px ${p * 0.022}px`,
            borderRadius: 18,
            textAlign: "center",
            lineHeight: 1,
            whiteSpace: "nowrap",
            background: "radial-gradient(ellipse at 50% 30%,#ffe46b,#ffcb05 55%,#e0a800)",
            border: "4px solid #1b1b1b",
            boxShadow: "0 0 0 3px #fff,0 0 30px rgba(255,220,60,.7),0 10px 20px rgba(0,0,0,.45)",
          }}
        >
          {s.showSave && d.deal.save > 0 && (
            <div style={{ position: "absolute", right: -p * 0.07, bottom: -p * 0.035, transform: "rotate(-8deg)", background: "#e3262f", color: "#fff", fontFamily: M, fontWeight: 900, fontSize: p * 0.03, letterSpacing: 1, padding: "5px 10px", borderRadius: 999, border: "2px solid #fff", boxShadow: "0 3px 8px rgba(0,0,0,.4)" }}>
              SAVE {fmt(d.deal.save)}
            </div>
          )}
          <div style={{ fontFamily: M, fontWeight: 900, fontSize: p * 0.036, letterSpacing: 4, color: "#1a1a1a" }}>{d.deal.n} SP DEAL</div>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: p * 0.025, marginTop: 4 }}>
            {d.deal.old > d.deal.now && (
              <span style={{ position: "relative", fontFamily: F, fontWeight: 700, fontSize: p * 0.05, color: "#6b5a1a" }}>
                {fmt(d.deal.old)}
                <span style={{ position: "absolute", left: "-8%", right: "-8%", top: "50%", height: 3, background: "#e3262f", transform: "rotate(-12deg)" }} />
              </span>
            )}
            <span style={{ fontFamily: F, fontWeight: 700, fontSize: p * 0.11, color: "#e3262f", textShadow: "0 3px 0 #7a0a14" }}>{fmt(d.deal.now)}</span>
          </div>
        </div>
      )}
      <div style={{ position: "absolute", top: "53%", height: "47%", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: p * 0.012, paddingTop: d.deal ? p * 0.1 : 0, paddingBottom: p * 0.06, color: "#1a1a1a" }}>
        <div style={{ display: "flex", alignItems: "center", gap: p * 0.05 }}>
          <div>
            <div style={{ fontFamily: M, fontWeight: 800, letterSpacing: 4, fontSize: p * 0.035, color: "#d8232f" }}>ONLY</div>
            <div style={{ fontFamily: F, fontWeight: 700, fontSize: p * 0.095, lineHeight: 1 }}>{d.totalSp} SP</div>
          </div>
          <div style={{ width: 2, height: p * 0.1, background: "#c8cfdd" }} />
          <div>
            <div style={{ fontFamily: M, fontWeight: 800, letterSpacing: 4, fontSize: p * 0.035, color: "#d8232f" }}>{s.allPsa10 ? "GUARANTEED" : "TOTAL"}</div>
            <div style={{ fontFamily: F, fontWeight: 700, fontSize: p * 0.095, lineHeight: 1 }}>{s.allPsa10 ? "PSA 10" : `${d.hits} HITS`}</div>
          </div>
        </div>
        {s.shop && <div style={{ fontFamily: `${M}`, fontWeight: 900, fontSize: p * 0.036, letterSpacing: 1, whiteSpace: "nowrap" }}>{s.shop}</div>}
      </div>
    </div>
  );
}

function Seal({ d, size }: { d: PosterData; size: number }) {
  const { theme } = d;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        transform: "rotate(-8deg)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        lineHeight: 1,
        background: theme.badge,
        border: `6px solid ${theme.badgeBorder}`,
        boxShadow: theme.badgeGlow,
        boxSizing: "border-box",
      }}
    >
      <div style={{ fontFamily: M, fontWeight: 900, fontSize: size * 0.13, letterSpacing: 3, color: "#fff", textShadow: "0 2px 0 #000" }}>BUYBACK</div>
      <div style={{ fontFamily: F, fontWeight: 700, fontSize: size * (fmt(d.buyback).length > 5 ? 0.26 : 0.32), color: "#ffcb05", marginTop: 4, textShadow: "0 4px 0 #000" }}>{fmt(d.buyback)}</div>
    </div>
  );
}

function Banner({ d }: { d: PosterData }) {
  const { theme } = d;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 22,
        padding: "10px 46px 14px",
        borderRadius: 28,
        whiteSpace: "nowrap",
        transform: "rotate(-2deg)",
        background: theme.badge,
        border: `5px solid ${theme.badgeBorder}`,
        boxShadow: theme.badgeGlow,
      }}
    >
      <div style={{ fontFamily: M, fontWeight: 900, fontSize: 40, lineHeight: 0.95, letterSpacing: 4, color: "#fff", textShadow: "0 3px 0 #000" }}>
        BUY
        <br />
        BACK
      </div>
      <div style={{ fontFamily: F, fontWeight: 700, fontSize: 104, lineHeight: 1, color: "#ffcb05", textShadow: "0 6px 0 #000,0 0 18px rgba(255,240,120,.5)" }}>{fmt(d.buyback)}</div>
    </div>
  );
}

/* ---------- layouts ---------- */

const priceOf = (d: PosterData, it: PosterItem) => (d.s.showPrices && it.value ? fmt(it.value) : undefined);

function grid(items: PosterItem[], bw: number, cols: number, d: PosterData, gap: number) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${bw}px)`, gap, justifyContent: "center", padding: `${bw * 0.06}px ${bw * 0.1}px` }}>
      {items.map((it) => (
        <Slab key={it.id} item={it} w={bw} kind="small" theme={d.theme} />
      ))}
    </div>
  );
}

function Horizontal({ d }: { d: PosterData }) {
  const { w, h, top, small, lasts } = d;
  const tw = top.length <= 3 ? 300 : 246;
  const left = small.slice(0, Math.ceil(small.length / 2));
  const right = small.slice(left.length);
  const colsFor = (n: number) => (n <= 3 ? n : n <= 6 ? 3 : Math.ceil(n / 2));
  const showSeal = d.s.showBuyback && d.buyback > 0;
  // LAST ONE slabs sit side by side in the bottom-right corner; two or more get a little smaller.
  const loW = lasts.length > 1 ? 172 : 200;
  const loGap = 22;
  const loAll = lasts.length ? lasts.length * loW + (lasts.length - 1) * loGap : 0;
  const sideTop = 612, sideH = h - sideTop - 16;
  const leftX = showSeal ? 210 : 30;
  const leftW = w / 2 - 240 - 20 - leftX;
  const rightX = w / 2 + 240 + 20;
  const rightW = (lasts.length ? w - loAll - 70 : w - 30) - rightX;
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 14 }}>
        <Title d={d} ts={62} />
      </div>
      {top.length > 0 && (
        <Fit w={w - 80} h={465} style={{ left: 40, top: 120 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 46, padding: "20px 40px" }}>
            {top.map((it, i) => (
              <Slab key={it.id} item={it} w={i === 0 ? Math.round(tw * 1.08) : tw} kind={i === 0 ? "hero" : "top"} price={priceOf(d, it)} theme={d.theme} />
            ))}
          </div>
        </Fit>
      )}
      <div style={{ position: "absolute", left: "50%", top: top.length ? 606 : 300, transform: "translateX(-50%)", zIndex: 6 }}>
        <Ball d={d} p={470} />
      </div>
      {left.length > 0 && (
        <Fit w={leftW} h={sideH} max={1.4} style={{ left: leftX, top: sideTop }}>
          {grid(left, 132, colsFor(left.length), d, 18)}
        </Fit>
      )}
      {right.length > 0 && (
        <Fit w={rightW} h={sideH} max={1.4} style={{ left: rightX, top: sideTop }}>
          {grid(right, 132, colsFor(right.length), d, 18)}
        </Fit>
      )}
      {lasts.length > 0 && (
        <div style={{ position: "absolute", right: 34, bottom: 34, zIndex: 7, display: "flex", gap: loGap, alignItems: "flex-end" }}>
          {lasts.map((it) => (
            <Slab key={it.id} item={it} w={loW} kind="last" price={d.s.showLastPrice && it.value ? fmt(it.value) : undefined} theme={d.theme} />
          ))}
        </div>
      )}
      {showSeal && (
        <div style={{ position: "absolute", left: 14, bottom: 28, zIndex: 9 }}>
          <Seal d={d} size={186} />
        </div>
      )}
    </>
  );
}

function Vertical({ d }: { d: PosterData }) {
  const { w, h, top, small, lasts } = d;
  const k = w / 1080;
  const tall = h / w > 1.5;
  const ts = (tall ? 84 : 64) * k;
  const titleH = ts * 1.75 + 30 * k;
  const showBanner = d.s.showBuyback && d.buyback > 0;
  const bannerH = showBanner ? 150 * k : 0;
  const bodyTop = titleH + 10 * k;
  const bodyH = h - bodyTop - bannerH - 30 * k;

  const tw = 260, pw = 400, bw = 150;
  const row1 = top.slice(0, Math.min(3, top.length));
  const rest = top.slice(row1.length);
  const rows = Math.ceil(small.length / 5) || 1;
  const cols = small.length ? Math.ceil(small.length / rows) : 0;
  const slab = (it: PosterItem, i: number) => <Slab key={it.id} item={it} w={i === 0 ? Math.round(tw * 1.2) : tw} kind={i === 0 ? "hero" : "top"} price={priceOf(d, it)} theme={d.theme} />;
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 22 * k }}>
        <Title d={d} ts={ts} />
      </div>
      <Fit w={w - 40 * k} h={bodyH} max={3} style={{ left: 20 * k, top: bodyTop }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: tall ? 80 : 34, padding: "26px 40px 20px" }}>
          {row1.length > 0 && <div style={{ display: "flex", alignItems: "center", gap: 46 }}>{row1.map((it, i) => slab(it, i))}</div>}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 30 }}>
            {rest[0] && slab(rest[0], 1)}
            <div style={{ marginTop: rest.length ? 6 : 0 }}>
              <Ball d={d} p={pw} />
            </div>
            {rest[1] && slab(rest[1], 2)}
          </div>
          {(small.length > 0 || lasts.length > 0) && (
            <div style={{ display: "flex", alignItems: "center", gap: 26, marginTop: lasts.length ? 30 : 0 }}>
              {small.length > 0 && grid(small, bw, cols, d, 14)}
              {lasts.map((it) => (
                <Slab key={it.id} item={it} w={Math.round(bw * (lasts.length > 1 ? 1.7 : 2.05))} kind="last" price={d.s.showLastPrice && it.value ? fmt(it.value) : undefined} theme={d.theme} />
              ))}
            </div>
          )}
        </div>
      </Fit>
      {showBanner && (
        <div style={{ position: "absolute", left: "50%", bottom: 26 * k, transform: `translateX(-50%) scale(${0.82 * k})`, transformOrigin: "center bottom", zIndex: 9 }}>
          <Banner d={d} />
        </div>
      )}
    </>
  );
}

export function PosterArt({ d, nodeRef }: { d: PosterData; nodeRef?: React.Ref<HTMLDivElement> }) {
  const horizontal = d.w > d.h;
  const k = d.w / 1080;
  return (
    <div ref={nodeRef} translate="no" style={{ position: "relative", width: d.w, height: d.h, overflow: "hidden", background: d.theme.stage, color: "#fff", fontFamily: M }}>
      <Backdrop w={d.w} h={d.h} theme={d.theme} rayY={horizontal ? 500 : d.h * 0.45} />
      <Icon kind={d.theme.icon} x={d.w * 0.04} y={horizontal ? 4 : 10 * k} s={(horizontal ? 37 : 40) * (horizontal ? 1 : k)} rot={-14} />
      <Icon kind={d.theme.icon} x={d.w * 0.92} y={horizontal ? 4 : 10 * k} s={(horizontal ? 37 : 40) * (horizontal ? 1 : k)} rot={14} />
      {horizontal ? <Horizontal d={d} /> : <Vertical d={d} />}
    </div>
  );
}
