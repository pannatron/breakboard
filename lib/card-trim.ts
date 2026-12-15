// Cut the plain background off a card picture found on the web (a card photographed on a
// black cloth, a shop scan with white margins) so only the card is left, then check its shape.
// Runs in the browser on a canvas: the picture comes through our own /api/card-db/web-image,
// so the canvas can read its pixels.

/** A Pokémon card is 63 × 88 mm. */
export const CARD_RATIO = 63 / 88;

/** How a picture's shape compares to a card: "full" = just the card, "bg" = extra background or cut off. */
export function cardFit(w: number, h: number): "full" | "bg" {
  const r = w / h;
  return r > 0.685 && r < 0.75 ? "full" : "bg";
}

export type Trimmed = { blob: Blob; w: number; h: number; trimmed: boolean; fit: "full" | "bg"; small: boolean };

const SMALL = 450; // pixels tall: below this a picture looks blurry on a poster

export async function trimCard(blob: Blob): Promise<Trimmed> {
  const bmp = await createImageBitmap(blob);
  const W = bmp.width;
  const H = bmp.height;
  const plain = (): Trimmed => ({ blob, w: W, h: H, trimmed: false, fit: cardFit(W, H), small: H < SMALL });
  if (cardFit(W, H) === "full") return plain();

  // Look at a small copy: enough to find the card's edges.
  const k = Math.min(1, 360 / Math.max(W, H));
  const w = Math.max(1, Math.round(W * k));
  const h = Math.max(1, Math.round(H * k));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(bmp, 0, 0, w, h);
  const px = cx.getImageData(0, 0, w, h).data;

  // The background colour is the middle value of the pixels round the edge.
  const ring: number[][] = [];
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) ring.push(at(x, y));
  for (let y = 0; y < h; y++) for (const x of [0, 1, w - 2, w - 1]) ring.push(at(x, y));
  const bg = [0, 1, 2].map((c) => median(ring.map((p) => p[c])));
  // A busy edge (a table, a hand) isn't a plain background: leave the picture as it is.
  const off = ring.filter((p) => diff(p, bg) > 60).length / ring.length;
  if (off > 0.35) return plain();

  const isCard = (x: number, y: number) => diff(at(x, y), bg) > 48;
  const rowHit = (y: number) => {
    let n = 0;
    for (let x = 0; x < w; x++) if (isCard(x, y)) n++;
    return n / w > 0.25;
  };
  const colHit = (x: number) => {
    let n = 0;
    for (let y = 0; y < h; y++) if (isCard(x, y)) n++;
    return n / h > 0.25;
  };
  let top = 0, bottom = h - 1, left = 0, right = w - 1;
  while (top < bottom && !rowHit(top)) top++;
  while (bottom > top && !rowHit(bottom)) bottom--;
  while (left < right && !colHit(left)) left++;
  while (right > left && !colHit(right)) right--;

  const sx = Math.max(0, Math.floor(left / k));
  const sy = Math.max(0, Math.floor(top / k));
  const sw = Math.min(W - sx, Math.ceil((right - left + 1) / k));
  const sh = Math.min(H - sy, Math.ceil((bottom - top + 1) / k));
  // Nothing found, or the "card" is a sliver: keep the original.
  if (sw < W * 0.3 || sh < H * 0.3 || (sw > W * 0.97 && sh > H * 0.97)) return plain();

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  out.getContext("2d")!.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  const cut = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/jpeg", 0.92));
  if (!cut) return plain();
  return { blob: cut, w: sw, h: sh, trimmed: true, fit: cardFit(sw, sh), small: sh < SMALL };

  function at(x: number, y: number) {
    const i = (y * w + x) * 4;
    return [px[i], px[i + 1], px[i + 2]];
  }
}

function diff(a: number[], b: number[]) {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}
function median(v: number[]) {
  const s = [...v].sort((a, b) => a - b);
  return s[s.length >> 1];
}
