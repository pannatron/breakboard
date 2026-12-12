"use client";
import { useEffect, useState } from "react";

/** Faint full-page background that fades from one shop photo to the next. */
export function BgRotator({ images, opacity, interval }: { images: string[]; opacity: number; interval: number }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (images.length < 2) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const t = setInterval(() => setI((x) => (x + 1) % images.length), interval * 1000);
    return () => clearInterval(t);
  }, [images.length, interval]);
  // Preload the next photo so the fade never shows a blank frame.
  useEffect(() => {
    if (images.length > 1) new Image().src = `/api/bg?id=${images[(i + 1) % images.length]}`;
  }, [i, images]);
  return (
    <>
      {images.map((id, k) => (
        <div
          key={id}
          aria-hidden
          className="app-bg app-bg-photo"
          style={{
            // Only the photo fading out, the one showing and the next one are loaded.
            backgroundImage:
              k === i || k === (i + 1) % images.length || k === (i - 1 + images.length) % images.length ? `url(/api/bg?id=${id})` : undefined,
            opacity: k === i ? opacity / 100 : 0,
            transition: "opacity 1.6s ease-in-out",
          }}
        />
      ))}
    </>
  );
}
