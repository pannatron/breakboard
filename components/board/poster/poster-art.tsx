"use client";
// The board poster itself, drawn as HTML at its real pixel size (e.g. 1920x1080) so it can be
// previewed scaled down and exported to PNG as-is. Layout adapts to however many prizes a board has:
// featured prizes go big along the top, the rest sit in grids beside or below the price ball,
// and the LAST ONE gets its own gold slab.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { fmt, prizeFallbackName } from "@/lib/calc";
import { posterLayout, stickerPair, stickerUrl, type PosterSettings, type Theme } from "./themes";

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
const pirateLabel = '"Barlow Condensed","Kanit",sans-serif';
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

function Burst({ text, d, style, theme }: { theme: Theme; text: string; d: number; style?: CSSProperties }) {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const r = 50 * (i % 2 ? 0.8 : 1);
    return `${(50 + r * Math.cos((i * Math.PI) / 12)).toFixed(1)},${(50 + r * Math.sin((i * Math.PI) / 12)).toFixed(1)}`;
  }).join(" ");
  return (
    <div style={{ position: "absolute", width: d, height: d, zIndex: 9, transform: "rotate(-8deg)", filter: "drop-shadow(0 4px 8px rgba(0,0,0,.5))", ...style }}>
      {theme.artwork ? (
        <img alt="" src={`/poster-themes/${theme.trim ?? theme.kit}/price-badge.svg`} width={d} height={d} />
      ) : <svg width={d} height={d} viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
        <defs>
          <radialGradient id="bbBurst" cx=".4" cy=".35" r=".7">
            <stop offset="0" stopColor="#ff7a7a" />
            <stop offset=".6" stopColor="#e0202f" />
            <stop offset="1" stopColor="#9c0f1b" />
          </radialGradient>
        </defs>
        <polygon points={pts} fill="url(#bbBurst)" stroke="#ffcb05" strokeWidth="3.5" />
      </svg>}
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: d * (theme.kit ? Math.min(0.32, 1.8 / text.length) : text.length <= 6 ? 0.27 : 0.22), textShadow: "0 2px 0 rgba(0,0,0,.35)", whiteSpace: "nowrap" }}>
        {text}
      </div>
    </div>
  );
}

function CardArt({ item, w, h, last, theme }: { theme: Theme; item: PosterItem; w: number; h: number; last?: boolean }) {
  const r = Math.max(4, w * 0.04);
  const name = item.name === prizeFallbackName(item.number, !!last) ? "" : item.name;
  if (item.photo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.photo} alt="" crossOrigin="anonymous" style={{ display: "block", width: w, height: h, objectFit: "cover", borderRadius: r }} />;
  if (theme.artwork) return (
    <div style={{ position: "relative", width: w, height: h, color: "#281e3a" }}>
      <img src={`/poster-themes/${theme.id}/card-back.webp`} alt="" style={{ width: w, height: h, borderRadius: r }} />
      <div style={{ position: "absolute", bottom: "6%", width: "100%", textAlign: "center", padding: "0 5%", fontSize: w * 0.08, fontWeight: 800, maxHeight: "24%", overflow: "hidden", overflowWrap: "anywhere" }}>{name}</div>
    </div>
  );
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
        {name}
      </div>
    </div>
  );
}

/**
 * One prize in a PSA-style frame. w = the width of a one-card frame. A prize with several cards (a
 * prize group, or all the LAST ONE cards) gets one wider frame with the cards side by side, each at
 * full size: n cards take the room of n one-card frames plus the gaps between them (gap), so it can
 * span grid columns exactly.
 */
function Slab({ item, w, kind, price, theme, gap = 18 }: { item: PosterItem; w: number; kind: "hero" | "top" | "small" | "last"; price?: string; theme: Theme; gap?: number }) {
  const k = w / 200;
  const cards = [item, ...(item.extra || [])];
  const n = cards.length;
  const cw = w - 14 * k;
  const innerGap = (gap + 14 * k) * 0.55; // between cards inside the frame
  const fw = n * cw + (n - 1) * innerGap + 14 * k; // the frame's width
  const ch = (cw * 940) / 674;
  const last = kind === "last";
  const gold = kind === "hero" || last;
  const ring = kind === "hero" ? theme.hero : last ? "0 0 0 4px #ffcb05,0 0 0 8px #8a5a12,0 0 0 11px #ffcb05,0 0 60px rgba(255,210,60,.95),0 16px 30px rgba(0,0,0,.55)" : theme.slab;
  return (
    <div style={{ position: "relative", width: fw, flex: "none" }}>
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
            fontFamily: theme.kit ? pirateLabel : M,
            fontWeight: 900,
            fontSize: w * 0.13,
            letterSpacing: w * 0.008,
            color: "#b5141f",
            ...sign(theme, "last", theme.kit === "onepiece"
              ? `${w * 0.155}px ${w * 0.22}px ${w * 0.063}px`
              : `${w * 0.103}px ${w * 0.28}px ${w * 0.084}px`),
            ...(theme.kit && { top: -w * 0.32 }),
          }}
        >
          LAST ONE
        </div>
      )}
      <div
        style={{
          position: "relative",
          width: fw,
          padding: `${7 * k}px ${7 * k}px ${9 * k}px`,
          borderRadius: 10 * k > 12 ? 12 : 10,
          background: theme.frame ?? (theme.artwork ? (theme.kit === "onepiece" ? "linear-gradient(120deg,#b7652e,#ffdfa2,#a64a1d)" : "linear-gradient(120deg,#633a95,#fed67c,#421562)") : gold ? "linear-gradient(165deg,#fffbe6 0%,#fff1b8 40%,#f0cf6a 100%)" : "linear-gradient(165deg,#ffffff 0%,#f1f2f6 40%,#d5d8e1 100%)"),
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
              background: theme.artwork ? "#fff1cf" : "#fff",
              border: `${2 * k}px solid #d9232c`,
              borderRadius: 3,
              fontFamily: theme.kit ? pirateLabel : M,
              fontWeight: 900,
              fontStyle: "italic",
              fontSize: (last ? 17 : theme.kit ? 15 : 11) * k,
              lineHeight: 1.05,
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ color: "#1b3ea6" }}>PSA</span>&nbsp;<span style={{ color: theme.kit ? "#961422" : "#d9232c" }}>10</span>
          </div>
          {!last && (
            <div
              style={{
                flex: 1,
                display: "flex",
                alignItems: "baseline",
                justifyContent: "center",
                gap: 3 * k,
                background: theme.artwork ? "#fff1cf" : "#fff",
                border: `${2 * k}px solid #1a1a1a`,
                borderRadius: 3,
                color: "#111",
                fontFamily: theme.kit ? pirateLabel : M,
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
        <div style={{ display: "flex", gap: innerGap }}>
          {cards.map((c) => (
            <CardArt theme={theme} key={c.id} item={c} w={cw} h={ch} last={last} />
          ))}
        </div>
      </div>
      {price && (kind === "hero" ? <Burst theme={theme} text={price} d={w * 0.5} style={{ right: -w * 0.12, bottom: w * 0.18 }} /> : <Burst theme={theme} text={price} d={w * 0.44} style={{ right: -w * 0.1, bottom: -w * 0.1 }} />)}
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
          <span style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 800, fontSize: w * (theme.kit ? 0.052 : 0.042), letterSpacing: w * 0.006, color: "#ffd34d", whiteSpace: "nowrap" }}>PSA 10 POP</span>
          <span style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: w * (theme.kit ? 0.115 : 0.1), color: "#fff", marginTop: w * 0.008 }}>{item.pop}</span>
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

type SignKind = "hits" | "psa" | "last" | "buyback" | "subtitle" | "deal";

function sign(theme: Theme, kind: SignKind, padding: string): CSSProperties | undefined {
  if (!theme.kit) return;
  const src = kind === "deal"
    ? `/poster-themes/${theme.trim ?? theme.kit}/ribbon.svg`
    : `/poster-themes/signs/${theme.id}/${kind}.webp`;
  const dark = kind === "buyback" || kind === "subtitle";
  return {
    background: `url(${src}) center / 100% 100% no-repeat`,
    padding, border: 0, borderRadius: 0, boxShadow: "none",
    color: dark ? "#fff4ce" : "#391706",
    textShadow: dark ? "0 2px 2px #000" : "none",
  };
}

function Title({ d, ts, edition }: { d: PosterData; ts: number; edition?: string }) {
  const { s, theme } = d;
  return (
    <div style={{ textAlign: "center", lineHeight: 1 }}>
      {theme.heading ? (
        <div style={{
          ...yellowText, fontFamily: `"${theme.heading}", "Chonburi", serif`,
          color: theme.headingColor ?? "#ffda6b", fontWeight: theme.trim ? 900 : 400,
          fontSize: ts * Math.min(1.1, (d.w > d.h ? 17 : 11) / Math.max(1, s.title.length)),
          letterSpacing: 1, textTransform: "uppercase", whiteSpace: "nowrap",
          textShadow: "0 3px 0 #8c4316",
        }}>{s.title || " "}</div>
      ) : (
        <div style={{ ...yellowText, fontSize: ts, letterSpacing: 4 }}>{s.title || " "}</div>
      )}
      {edition && <div style={{
        fontFamily: F, fontWeight: 700, fontSize: ts * 0.53, margin: "8px 0",
        color: "#fff9e8", textShadow: "0 3px 0 #85091c,0 0 6px #510417",
        WebkitTextStroke: "4px #a21027", paintOrder: "stroke fill", whiteSpace: "nowrap",
      }}>{edition}</div>}
      <div
        style={{
          fontFamily: theme.kit ? pirateLabel : M,
          fontWeight: 800,
          fontSize: ts * 0.24,
          color: "#fff",
          marginTop: ts * (theme.kit ? 0.06 : 0.12),
          letterSpacing: ts * 0.08,
          textShadow: theme.kit ? "0 2px 2px #000,0 0 6px #000,0 0 10px #000" : "0 3px 0 #000",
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
              ...sign(theme, "hits", `${ts * 0.23}px ${ts * 0.64}px ${ts * 0.17}px`),
            }}
          >
            <span style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: ts * 0.46, lineHeight: 1 }}>{d.hits}</span>
            <span style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontSize: ts * 0.26 }}>HITS</span>
          </span>
        )}
        {theme.kit && s.subtitle ? (
          <span style={{
            ...sign(theme, "subtitle", theme.kit === "onepiece" ? "1.42em 4.5em 0.65em" : "1.1em 5.6em"),
            fontSize: "1.28em", letterSpacing: "0.09em",
            ...(theme.kit === "onepiece" && { marginTop: "-0.65em" }),
          }}>{s.subtitle}</span>
        ) : s.subtitle}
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
              ...sign(theme, "psa", `${ts * 0.21}px ${ts * 0.61}px`),
            }}
          >
            <span style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontSize: ts * 0.26, color: "#1a1a1a" }}>ALL</span>
            <span style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontStyle: "italic", fontSize: ts * 0.4, lineHeight: 1, color: "#1b3ea6" }}>
              PSA <span style={{ color: theme.kit ? "#961422" : "#d9232c" }}>10</span>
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
        background: theme.artwork ? "#fff0cf" : "#fff",
        border: "6px solid #1b1b1b",
        boxShadow: theme.ballRing,
        ...(theme.artwork && { background: "transparent", border: 0, boxShadow: "none" }),
        boxSizing: "border-box",
        flex: "none",
      }}
    >
      {theme.artwork ? (
        <img alt="" src={`/poster-themes/${theme.trim ?? theme.kit}/price-panel.webp`} style={{ position: "absolute", inset: 0, width: p, height: p }} />
      ) : (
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
      )}
      <div style={{ position: "relative", height: "47%", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: p * 0.01, paddingTop: p * 0.08, paddingBottom: d.deal ? p * 0.06 : 0 }}>
        <div style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 800, letterSpacing: theme.kit ? 2 : 4, fontSize: p * (theme.kit ? 0.045 : 0.04), color: theme.priceLabel,
          ...(theme.kit && { background: "#130e1be8", borderRadius: p * 0.025, padding: "0.1em 0.6em", lineHeight: 1.1 }) }}>PRICE PER SP</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: p * 0.015 }}>
          <span style={{ ...yellowText, fontFamily: theme.kit ? pirateLabel : F, fontSize: p * (fmt(d.pricePerSp).length > 6 ? 0.13 : 0.155), lineHeight: 0.95 }}>{fmt(d.pricePerSp)}</span>
          <span style={{ ...yellowText, fontFamily: theme.kit ? pirateLabel : F, fontSize: p * 0.085 }}>/SP</span>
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
            ...sign(theme, "deal", `${p * 0.032}px ${p * 0.155}px`),
          }}
        >
          {s.showSave && d.deal.save > 0 && (
            <div style={{ position: "absolute", right: -p * 0.07, bottom: -p * 0.035, transform: "rotate(-8deg)", background: theme.kit ? "#a30c1e" : "#e3262f", color: "#fff", fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontSize: p * (theme.kit ? 0.036 : 0.03), letterSpacing: 1, padding: "5px 10px", borderRadius: 999, border: "2px solid #fff", boxShadow: "0 3px 8px rgba(0,0,0,.4)" }}>
              SAVE {fmt(d.deal.save)}
            </div>
          )}
          <div style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontSize: p * 0.036, letterSpacing: 4, color: "#1a1a1a" }}>{d.deal.n} SP DEAL</div>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: p * 0.025, marginTop: 4 }}>
            {d.deal.old > d.deal.now && (
              <span style={{ position: "relative", fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: p * 0.05, color: theme.kit ? "#493412" : "#6b5a1a" }}>
                {fmt(d.deal.old)}
                <span style={{ position: "absolute", left: "-8%", right: "-8%", top: "50%", height: 3, background: "#e3262f", transform: "rotate(-12deg)" }} />
              </span>
            )}
            <span style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: p * 0.11, color: theme.kit ? "#9b0818" : "#e3262f", textShadow: theme.kit ? "0 1px 0 #fff5cb" : "0 3px 0 #7a0a14" }}>{fmt(d.deal.now)}</span>
          </div>
        </div>
      )}
      <div style={{ position: "absolute", top: "53%", height: "47%", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: p * 0.012, paddingTop: d.deal ? p * 0.1 : 0, paddingBottom: p * (theme.artwork ? 0.13 : 0.06), color: "#1a1a1a" }}>
        <div style={{ display: "flex", alignItems: "center", gap: p * 0.05 }}>
          <div>
            <div style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 800, letterSpacing: theme.artwork ? 1 : 4, fontSize: p * (theme.kit ? 0.04 : 0.035), color: theme.kit ? "#901423" : "#d8232f" }}>ONLY</div>
            <div style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: p * (theme.artwork ? 0.076 : 0.095), lineHeight: 1 }}>{d.totalSp} SP</div>
          </div>
          <div style={{ width: 2, height: p * 0.1, background: "#c8cfdd" }} />
          <div>
            <div style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 800, letterSpacing: theme.artwork ? 1 : 4, fontSize: p * (theme.kit ? 0.04 : 0.035), color: theme.kit ? "#901423" : "#d8232f" }}>{s.allPsa10 ? "GUARANTEED" : "TOTAL"}</div>
            <div style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: p * (theme.artwork ? 0.076 : 0.095), lineHeight: 1 }}>{s.allPsa10 ? "PSA 10" : `${d.hits} HITS`}</div>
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
        ...sign(theme, "buyback", "0"),
        ...(theme.artwork && { height: size * (theme.kit === "yugioh" ? 0.94 : 0.78) }),
        boxSizing: "border-box",
      }}
    >
      <div style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontSize: size * (theme.artwork ? 0.115 : 0.13), letterSpacing: theme.artwork ? 0 : 3, color: "#fff", textShadow: "0 2px 0 #000" }}>BUYBACK</div>
      <div style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: size * (theme.artwork ? Math.min(theme.kit === "yugioh" ? 0.20 : 0.28, 1.05 / fmt(d.buyback).length) : fmt(d.buyback).length > 5 ? 0.26 : 0.32), color: "#ffcb05", marginTop: 4, textShadow: "0 4px 0 #000" }}>{fmt(d.buyback)}</div>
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
        ...sign(theme, "buyback", "35px 105px"),
      }}
    >
      <div style={{ fontFamily: theme.kit ? pirateLabel : M, fontWeight: 900, fontSize: theme.kit ? 32 : 40, lineHeight: 0.95, letterSpacing: 4, color: "#fff", textShadow: "0 3px 0 #000" }}>
        BUY
        <br />
        BACK
      </div>
      <div style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 700, fontSize: theme.kit ? 76 : 104, lineHeight: 1, color: "#ffcb05", textShadow: "0 6px 0 #000,0 0 18px rgba(255,240,120,.5)" }}>{fmt(d.buyback)}</div>
    </div>
  );
}

/* ---------- layouts ---------- */

/** All LAST ONE cards in one frame (they all go to whoever buys the final SP), with their total value. */
function lastGroup(lasts: PosterItem[]): PosterItem[] {
  if (lasts.length < 2) return lasts;
  return [{ ...lasts[0], extra: lasts.slice(1), value: lasts.reduce((t, x) => t + (x.value || 0), 0) }];
}

const priceOf = (d: PosterData, it: PosterItem) => (d.s.showPrices && it.value ? fmt(it.value) : undefined);

const span = (it: PosterItem) => 1 + (it.extra?.length ?? 0);

function grid(items: PosterItem[], bw: number, cols: number, d: PosterData, gap: number) {
  cols = Math.max(cols, ...items.map(span));
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${bw}px)`, gap, justifyContent: "center", padding: `${bw * 0.06}px ${bw * 0.1}px` }}>
      {items.map((it) => (
        <div key={it.id} style={{ gridColumn: it.extra?.length ? `span ${Math.min(cols, 1 + it.extra.length)}` : undefined }}>
          <Slab item={it} w={bw} kind="small" theme={d.theme} gap={gap} />
        </div>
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
  const inset = d.theme.artwork ? Math.round(w * 0.16) : 40;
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
        <Fit w={w - 2 * inset} h={465} style={{ left: inset, top: 120 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 46, padding: "20px 40px" }}>
            {top.map((it, i) => (
              <Slab key={it.id} item={it} w={i === 0 ? Math.round(tw * 1.08) : tw} kind={i === 0 ? "hero" : "top"} price={priceOf(d, it)} theme={d.theme} />
            ))}
          </div>
        </Fit>
      )}
      <div style={{ position: "absolute", left: "50%", top: top.length ? (d.theme.artwork ? 586 : 606) : 300, transform: "translateX(-50%)", zIndex: 6 }}>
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
          {lastGroup(lasts).map((it) => (
            <Slab key={it.id} item={it} w={loW} kind="last" gap={loGap} price={d.s.showLastPrice && it.value ? fmt(it.value) : undefined} theme={d.theme} />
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
  const bodyTop = d.theme.artwork ? 314 * k : titleH + 10 * k;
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
        {d.theme.kit ? (
          <Fit w={w - 24 * k} h={171 * k} max={1} style={{ left: 12 * k, top: 0 }}>
            <Title d={d} ts={ts} />
          </Fit>
        ) : <Title d={d} ts={ts} />}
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
              {lastGroup(lasts).map((it) => (
                <Slab key={it.id} item={it} w={Math.round(bw * (lasts.length > 1 ? 1.7 : 2.05))} kind="last" gap={26} price={d.s.showLastPrice && it.value ? fmt(it.value) : undefined} theme={d.theme} />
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

// A card-first poster with the offer and final prizes in a separate strip.
function Showcase({ d }: { d: PosterData }) {
  const { w, h, theme, s, top, small, lasts, deal } = d;
  const wide = w > h;
  const k = wide ? 1 : w / 1080;
  const edge = 32 * k;
  const width = w - 2 * edge;
  const edition = s.edition ?? (theme.id === "christmas" ? "Christmas Edition" : "");
  const header = wide ? (edition ? 204 : 174) : Math.min(290 * k, h * 0.18);
  const footer = (wide ? 170 : 200) * k;
  const bottom = h - footer - edge;
  const body = bottom - header - edge;
  const heroH = !top.length ? 0 : !small.length ? body : body * (wide ? 0.52 : h / w > 1.5 && small.length >= 10 ? 0.33 : 0.47);
  const gridH = body - heroH;
  const gold = theme.headingColor ?? "#ffdc85";
  const dark = "#071b39";
  const accent = theme.id === "christmas" ? "#9c1128" : theme.swatch[0];
  const buy = s.showBuyback && d.buyback > 0;
  const side = lasts.length || buy ? width * (wide ? 0.39 : 0.43) : 0;
  const ordered = top.slice(1);
  ordered.splice(Math.floor(top.length / 2), 0, ...top.slice(0, 1));
  // Measure rows without splitting a prize across columns.
  let cols = 1, best = 0;
  const count = small.reduce((sum, it) => sum + span(it), 0);
  for (let n = Math.max(1, ...small.map(span)); n <= count; n++) {
    let rows = 1, used = 0;
    for (const item of small) {
      if (used + span(item) > n) { rows++; used = 0; }
      used += span(item);
    }
    const size = Math.min(width / n, gridH / rows / 1.52);
    if (size > best) { best = size; cols = n; }
  }
  const card = (it: PosterItem, size: number, featured = false, last = false) => {
    const hero = it === top[0];
    const cards = [it, ...(it.extra ?? [])];
    const gap = featured ? 28 : 18;
    const cardWidth = size * (featured ? 0.854 : 0.9);
    const price = last ? s.showLastPrice && it.value ? fmt(it.value) : undefined : featured ? priceOf(d, it) : undefined;
    const label = last ? "PSA 10" : `No. ${it.number ?? "–"}`;
    return (
      <div key={it.id} style={{
        position: "relative", width: cards.length * size + (cards.length - 1) * gap,
        gridColumn: `span ${cards.length}`, padding: size * (featured ? 0.055 : 0.032),
        borderRadius: size * 0.075, background: featured ? (hero ? "#ad550f" : accent) : "#fff6dc",
        border: `${size * 0.018}px solid ${featured ? gold : "#fff"}`,
        boxShadow: `0 0 0 4px ${dark},0 9px 18px #0006`, textAlign: "center", lineHeight: 1.1,
        boxSizing: "border-box", flex: "none", fontWeight: 900,
      }}>
        {featured && <div style={{
          position: "absolute", top: 0, left: "50%", transform: "translate(-50%,-58%)",
          padding: "0.17em 0.85em", borderRadius: 99, background: gold, color: "#321704",
          fontSize: size * 0.105, border: "3px solid #612d0d", boxShadow: "0 4px 10px #0006", whiteSpace: "nowrap",
        }}>{label}</div>}
        <div style={{
          marginTop: featured ? size * 0.05 : 0, marginBottom: size * 0.028, borderRadius: size * 0.035,
          color: featured || last ? "#9d1424" : "white", background: featured || last ? "#fff" : dark,
          fontSize: size * (featured ? 0.088 : 0.125), padding: "0.12em", whiteSpace: "nowrap",
        }}>{featured ? "PSA 10" : label}</div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          {cards.map(c => <CardArt key={c.id} item={c} w={cardWidth} h={size * (featured ? 1.18 : 1.25)} last={last} theme={theme} />)}
        </div>
        {it.pop && <span style={{ position: "absolute", bottom: "9%", left: 0, background: dark, color: "#ffe697", padding: "0.24em 0.5em", fontSize: size * 0.067, borderRadius: 8 }}>POP {it.pop}</span>}
        {price && <div style={{
          position: "absolute", bottom: 0, left: "50%", transform: "translate(-50%,48%)",
          background: "linear-gradient(#bf1633,#760924)", color: "#fff8d3", padding: "0.1em 0.55em",
          borderRadius: 99, border: "4px solid #ffda86", whiteSpace: "nowrap", boxShadow: "0 5px 10px #0006",
          fontSize: size * Math.min(last ? 0.18 : 0.15, 1.24 / price.length),
        }}>{price}</div>}
      </div>
    );
  };
  return (
    <div style={{ fontFamily: theme.kit ? pirateLabel : F, fontWeight: 900 }}>
      <Fit w={w * 0.72} h={header - 14} max={1.5} style={{ left: w * 0.14, top: 5 }}>
        <div style={{ textAlign: "center" }}>
          {s.shop && <div style={{ color: "#ffecb9", background: "#07162ee8", borderRadius: 8, padding: "3px 18px", width: "fit-content", margin: "0 auto 5px", fontSize: 20, letterSpacing: 4 }}>{s.shop}</div>}
          <Title d={d} ts={70} edition={edition} />
        </div>
      </Fit>
      {top.length > 0 && (
        <Fit w={width * (wide ? 0.78 : 1)} h={heroH} max={3} style={{ top: header, left: edge + (wide ? width * 0.11 : 0) }}>
          <div style={{ display: "flex", gap: 28, alignItems: "center", padding: "48px 20px" }}>
            {ordered.map(it => card(it, it === top[0] ? 272 : 208, true))}
          </div>
        </Fit>
      )}
      {small.length > 0 && (
        <Fit w={width} h={gridH} max={4} style={{ top: header + heroH, left: edge }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 150px)`, gap: 18, padding: 14 }}>
            {small.map(it => card(it, 150))}
          </div>
        </Fit>
      )}
      <div style={{
        position: "absolute", top: bottom, left: edge, width, height: footer, borderRadius: 26,
        background: dark, boxShadow: `0 0 0 3px ${gold},0 8px 22px #0006`, color: "#fff7dd", textAlign: "center",
      }}>
        {!!side && <Fit w={side} h={footer - 12} max={2} style={{ left: 0, top: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "14px 20px", whiteSpace: "nowrap" }}>
            {lasts.length > 0 && <div style={{ fontSize: 26, color: gold, fontFamily: M, fontWeight: 900 }}>LAST ONE</div>}
            {lastGroup(lasts).map(it => card(it, 106, false, true))}
            {buy && <div style={{ fontSize: 25, lineHeight: 1.1 }}>BUYBACK<div style={{ color: gold, fontSize: 48 }}>{fmt(d.buyback)}</div></div>}
          </div>
        </Fit>}
        {!!side && <div style={{ position: "absolute", left: side, top: "14%", bottom: "14%", width: 2, background: gold }} />}
        <Fit w={width - side - 18} h={footer - 12} max={2} style={{ left: side + 9, top: 6 }}>
          <div style={{ lineHeight: 1.05, padding: "6px 16px", whiteSpace: "nowrap" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 38 }}>
              <div style={{ fontSize: 22, letterSpacing: 2 }}>PRICE PER SP<div style={{ color: gold, fontSize: 70 }}>{fmt(d.pricePerSp)}</div></div>
              {deal && <div style={{ padding: "7px 26px", background: "#ffe59a", color: "#501c10", borderRadius: 16, fontSize: 21 }}>
                {deal.n} SP DEAL {deal.old > deal.now && <s>{fmt(deal.old)}</s>}
                <div style={{ color: "#960b1a", fontSize: 50 }}>{fmt(deal.now)}</div>
                {s.showSave && deal.save > 0 && <div style={{ fontSize: 17 }}>SAVE {fmt(deal.save)}</div>}
              </div>}
            </div>
            <div style={{ marginTop: 8, paddingTop: 7, borderTop: `2px solid ${gold}`, fontSize: 24, letterSpacing: 1 }}>
              ONLY {d.totalSp} SP　✦　{s.allPsa10 ? "GUARANTEED PSA 10" : `${d.hits} HITS`}
            </div>
          </div>
        </Fit>
      </div>
    </div>
  );
}

export function PosterArt({ d, nodeRef }: { d: PosterData; nodeRef?: React.Ref<HTMLDivElement> }) {
  const horizontal = d.w > d.h;
  const showcase = posterLayout(d.s) === "showcase";
  // Keep the dragon faces clear of the featured cards on wide posters.
  const dragon = horizontal && (d.theme.id === "blue-eyes" || d.theme.id === "red-eyes");
  const k = d.w / 1080;
  return (
    <div ref={nodeRef} translate="no" style={{ position: "relative", width: d.w, height: d.h, overflow: "hidden", background: d.theme.stage, color: "#fff", fontFamily: M }}>
      {d.theme.artwork ? (
        <>
          <img alt="" src={d.theme.artwork} style={{
            position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
            transform: dragon ? "scale(1.135)" : undefined,
            transformOrigin: d.theme.id === "blue-eyes" ? "left center" : "right center",
          }} />
          {!horizontal && (
            <div style={{ position: "absolute", inset: 0, height: d.w * 0.56,
              maskImage: "linear-gradient(black 40%, transparent 99%)",
              background: `url(${d.theme.artwork}) center / cover` }} />
          )}
        </>
      ) : (
        <>
          <Backdrop w={d.w} h={d.h} theme={d.theme} rayY={horizontal ? 500 : d.h * 0.45} />
          <Icon kind={d.theme.icon} x={d.w * 0.04} y={horizontal ? 4 : 10 * k} s={(horizontal ? 37 : 40) * (horizontal ? 1 : k)} rot={-14} />
          <Icon kind={d.theme.icon} x={d.w * 0.92} y={horizontal ? 4 : 10 * k} s={(horizontal ? 37 : 40) * (horizontal ? 1 : k)} rot={14} />
        </>
      )}
      {d.theme.stickers && [0, 1].map((side) => {
        const src = stickerUrl(d.theme, stickerPair(d.s)[side]);
        const size = showcase ? (horizontal ? 144 : 120 * k) : horizontal ? 188 : 140 * k;
        return src && (
          <img key={side} src={src} alt="" style={{
            position: "absolute", width: size, height: size,
            top: showcase ? (horizontal ? 190 : 50 * k) : horizontal ? 453 : 172 * k,
            [side ? "right" : "left"]: horizontal ? 30 : 10 * k,
          }} />
        );
      })}
      {showcase ? <Showcase d={d} /> : horizontal ? <Horizontal d={d} /> : <Vertical d={d} />}
    </div>
  );
}
