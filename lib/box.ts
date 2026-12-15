/** A Gemini box [ymin, xmin, ymax, xmax] on a 0-1000 scale, clamped; null when it isn't one. */
export function toBox(v: unknown): [number, number, number, number] | null {
  const b = (Array.isArray(v) ? v : []).map(Number);
  if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) return null;
  const [y0, x0, y1, x1] = b.map((x) => Math.max(0, Math.min(1000, x)));
  if (y1 - y0 < 15 || x1 - x0 < 10) return null;
  return [y0, x0, y1, x1];
}
