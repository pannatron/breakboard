"use client";
import { useEffect, useState } from "react";

// Where each photo sits on the page: scattered and tilted, like cards tossed on a table.
const SLOTS = [
  { left: "-3%", top: "6%", w: 21, rot: -12, d: 0 },
  { left: "17%", top: "-6%", w: 17, rot: 8, d: 1.2 },
  { left: "36%", top: "10%", w: 19, rot: -5, d: 2.1 },
  { left: "57%", top: "-3%", w: 18, rot: 11, d: 0.6 },
  { left: "78%", top: "8%", w: 21, rot: -8, d: 1.7 },
  { left: "4%", top: "50%", w: 19, rot: 7, d: 2.6 },
  { left: "26%", top: "58%", w: 18, rot: -13, d: 0.9 },
  { left: "48%", top: "50%", w: 20, rot: 5, d: 1.4 },
  { left: "71%", top: "56%", w: 18, rot: -6, d: 2.3 },
  { left: "88%", top: "44%", w: 16, rot: 13, d: 0.3 },
];

/** Faint collage of the shop's photos behind the page; one card at a time swaps to the next photo. */
export function BgRotator({ images, opacity, interval }: { images: string[]; opacity: number; interval: number }) {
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
  const alpha = Math.min(0.75, (opacity / 100) * 2.2);
  return (
    <div aria-hidden className="app-bg overflow-hidden">
      <div className="absolute inset-0" style={{ opacity: alpha }}>
        {SLOTS.map((s, k) => {
          const id = images[shown[k] % images.length];
          return (
            <div
              key={k}
              className={`bg-card ${k >= 6 ? "max-md:hidden" : ""}`}
              style={{ left: s.left, top: s.top, width: `${s.w}vw`, ["--rot" as string]: `${s.rot}deg`, animationDelay: `${-s.d * 3}s` }}
            >
              <img key={id} src={`/api/bg?id=${id}`} alt="" loading="lazy" decoding="async" />
            </div>
          );
        })}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,var(--color-ink)_95%)]" />
    </div>
  );
}
