"use client";
import { useEffect, useRef, useState } from "react";

// Where each photo sits on the page: scattered and tilted, like cards tossed on a table.
// z = depth: nearer cards move more with the mouse and the scroll (parallax).
const SLOTS = [
  { left: "-3%", top: "6%", w: 21, rot: -12, d: 0, z: 1 },
  { left: "17%", top: "-6%", w: 17, rot: 8, d: 1.2, z: 0.5 },
  { left: "36%", top: "10%", w: 19, rot: -5, d: 2.1, z: 0.8 },
  { left: "57%", top: "-3%", w: 18, rot: 11, d: 0.6, z: 0.6 },
  { left: "78%", top: "8%", w: 21, rot: -8, d: 1.7, z: 1 },
  { left: "4%", top: "50%", w: 19, rot: 7, d: 2.6, z: 0.7 },
  { left: "26%", top: "58%", w: 18, rot: -13, d: 0.9, z: 1 },
  { left: "48%", top: "50%", w: 20, rot: 5, d: 1.4, z: 0.55 },
  { left: "71%", top: "56%", w: 18, rot: -6, d: 2.3, z: 0.9 },
  { left: "88%", top: "44%", w: 16, rot: 13, d: 0.3, z: 0.6 },
];
// Phones: two staggered columns from top to bottom, so the whole tall screen is covered.
const SLOTS_PHONE = [
  { left: "-7%", top: "1%", w: 46, rot: -10, d: 0, z: 1 },
  { left: "50%", top: "-4%", w: 44, rot: 9, d: 1.2, z: 0.6 },
  { left: "16%", top: "23%", w: 42, rot: 4, d: 2.1, z: 0.8 },
  { left: "60%", top: "28%", w: 44, rot: -8, d: 0.6, z: 1 },
  { left: "-9%", top: "47%", w: 44, rot: 8, d: 1.7, z: 0.7 },
  { left: "42%", top: "55%", w: 46, rot: -6, d: 2.6, z: 0.9 },
  { left: "-3%", top: "74%", w: 42, rot: -12, d: 0.9, z: 1 },
  { left: "56%", top: "79%", w: 44, rot: 10, d: 1.4, z: 0.6 },
];
// A few faint twinkling sparkles; fixed positions so the page doesn't jump between loads.
const SPARKS = [
  [8, 22], [21, 70], [33, 35], [46, 82], [52, 18], [63, 64], [74, 30], [86, 78], [92, 15], [14, 48], [40, 55], [80, 48],
].map(([x, y], i) => ({ x, y, d: (i * 0.73) % 4, s: 3 + (i % 3) }));

/** Faint collage of the shop's photos behind the page; one card at a time swaps to the next photo. */
export function BgRotator({ images, opacity, interval }: { images: string[]; opacity: number; interval: number }) {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const slots = phone ? SLOTS_PHONE : SLOTS;
  // shown[k] = index into images for slot k
  const [shown, setShown] = useState(() => SLOTS.map((_, k) => k % images.length));
  const [tick, setTick] = useState(0);
  useEffect(() => setShown(SLOTS.map((_, k) => k % images.length)), [images.length]);
  useEffect(() => {
    if (images.length < 2 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setTick((x) => x + 1), interval * 1000);
    return () => clearInterval(t);
  }, [images.length, interval]);
  useEffect(() => {
    if (!tick) return;
    // Swap one card (walking across the slots) to the photo that has waited longest.
    setShown((s) => {
      const slot = (tick * 3) % SLOTS.length;
      const next = [...s];
      next[slot] = (Math.max(...s) + 1 + tick) % images.length;
      return next;
    });
  }, [tick, images.length]);
  // Mouse and scroll position feed CSS variables; cards read them by depth (no React re-render).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, mx = 0, my = 0;
    const apply = () => {
      raf = 0;
      el.style.setProperty("--mx", mx.toFixed(3));
      el.style.setProperty("--my", my.toFixed(3));
      el.style.setProperty("--sy", String(Math.min(window.scrollY, 2000)));
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const move = (e: PointerEvent) => {
      mx = e.clientX / window.innerWidth - 0.5;
      my = e.clientY / window.innerHeight - 0.5;
      ask();
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", ask, { passive: true });
    // Touch screens have no mouse to follow: let the cards sway slowly on their own instead.
    let sway = 0;
    if (window.matchMedia("(pointer: coarse)").matches) {
      const t0 = performance.now();
      let last = 0;
      const loop = (t: number) => {
        sway = requestAnimationFrame(loop);
        if (t - last < 50) return;
        last = t;
        const k = (t - t0) / 1000;
        mx = Math.sin(k / 3.1) * 0.45;
        my = Math.cos(k / 4.3) * 0.35;
        apply();
      };
      sway = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(sway);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", ask);
      cancelAnimationFrame(raf);
    };
  }, []);
  // The cards sit behind the page, so they can't take the mouse themselves. Instead we watch the
  // pointer: where it is over empty background (not over a box, button or field) and over a card,
  // that card lifts toward you and tilts after the pointer; a tap or click opens it large.
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const ids = useRef<string[]>([]);
  ids.current = slots.map((_, k) => images[shown[k] % images.length]);
  const [zoom, setZoom] = useState<string | null>(null);
  useEffect(() => {
    const BLOCK = '.card, a, button, input, select, textarea, label, [role="dialog"], .bg-zoom, header';
    let hot: HTMLDivElement | null = null;
    let down: { x: number; y: number } | null = null;
    const hit = (x: number, y: number) => {
      const top = document.elementFromPoint(x, y);
      if (!top || top.closest(BLOCK)) return -1;
      for (let k = cards.current.length - 1; k >= 0; k--) {
        const c = cards.current[k];
        if (!c) continue;
        const r = c.getBoundingClientRect();
        if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return k;
      }
      return -1;
    };
    const setHot = (k: number, x: number, y: number) => {
      const c = k >= 0 ? cards.current[k] : null;
      if (hot && hot !== c) hot.classList.remove("is-hot");
      hot = c;
      document.body.style.cursor = c ? "pointer" : "";
      if (c) {
        const r = c.getBoundingClientRect();
        c.style.setProperty("--tx", ((x - r.left) / r.width - 0.5).toFixed(3));
        c.style.setProperty("--ty", ((y - r.top) / r.height - 0.5).toFixed(3));
        c.classList.add("is-hot");
      }
    };
    const move = (e: PointerEvent) => setHot(hit(e.clientX, e.clientY), e.clientX, e.clientY);
    const press = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      if (e.pointerType !== "mouse") setHot(hit(e.clientX, e.clientY), e.clientX, e.clientY);
    };
    const release = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) return;
      const k = hit(e.clientX, e.clientY);
      if (k >= 0) setZoom(ids.current[k]);
      if (e.pointerType !== "mouse") window.setTimeout(() => setHot(-1, 0, 0), 250);
    };
    const leave = () => setHot(-1, 0, 0);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    window.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("mouseleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      document.removeEventListener("mouseleave", leave);
      document.body.style.cursor = "";
    };
  }, []);
  useEffect(() => {
    if (!zoom) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [zoom]);
  const alpha = Math.min(0.75, (opacity / 100) * 2.2);
  return (
    <>
    <div aria-hidden ref={root} className="app-bg overflow-hidden">
      <div className="bg-glow" />
      <div className="absolute inset-0">
        {slots.map((s, k) => {
          const id = images[shown[k] % images.length];
          return (
            <div
              key={k}
              className="bg-depth"
              style={{ left: s.left, top: s.top, width: `${s.w}vw`, ["--z" as string]: s.z }}
            >
              <div
                ref={(el) => {
                  cards.current[k] = el;
                }}
                className="bg-card"
                style={{ ["--rot" as string]: `${s.rot}deg`, ["--a" as string]: alpha, animationDelay: `${-s.d * 3}s` }}
              >
                <img key={id} src={`/api/bg?id=${id}`} alt="" loading="lazy" decoding="async" />
                <span className="bg-holo" style={{ animationDelay: `${s.d * 2.7}s` }} />
              </div>
            </div>
          );
        })}
      </div>
      {SPARKS.map((p, i) => (
        <span key={i} className="bg-spark" style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDelay: `${p.d}s` }} />
      ))}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,var(--color-ink)_95%)]" />
    </div>
    {zoom && (
      <div className="bg-zoom fixed inset-0 z-[60] grid place-items-center bg-black/80 p-6 backdrop-blur-sm" onClick={() => setZoom(null)}>
        <div className="bg-zoom-card">
          <img src={`/api/bg?id=${zoom}`} alt="" />
          <span className="bg-holo" />
        </div>
        <button className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1 text-lg text-white hover:bg-white/25" aria-label="ปิด">
          ✕
        </button>
      </div>
    )}
    </>
  );
}
