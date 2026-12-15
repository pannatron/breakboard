// Find a clean picture of one card for a poster, the way the shop would:
// 1. the free card database (only when the set era and card number both match),
// 2. a web image search with the Japanese name + card number (full card, big enough, background trimmed).
// Runs in the browser. Returns null when nothing good enough was found: the shop is told.
import { cardImageData, numberOf, sameCardNumber, searchCards, yearGap, type CardLang } from "@/lib/carddb";
import { searchTextFor, shrinkImage } from "@/components/board/card-db-dialogs";
import { trimCard } from "@/lib/card-trim";

export type CardToFind = { name: string; searchJa: string; searchEn: string; cardNumber: string; year: number | null; cardLang: string };
export type Found = { data: string; from: "db" | "web"; note: string };

export async function findPicture(c: CardToFind): Promise<Found | null> {
  return (await fromDatabase(c).catch(() => null)) || (await fromWeb(c).catch(() => null));
}

async function fromDatabase(c: CardToFind): Promise<Found | null> {
  const lang: CardLang = c.cardLang === "en" ? "en" : "ja";
  const num = numberOf(c.name) || c.cardNumber.replace(/\/.*$/, "").replace(/^\D*0*/, "") || null;
  if (!num) return null; // without a number we can't be sure it's the same printing
  for (const q of [searchTextFor(c.name), c.searchEn].filter(Boolean)) {
    const found = await searchCards(q, lang, 12, { year: c.year });
    const hit = found.find((o) => o.full && o.source !== "official" && o.lang === lang && sameCardNumber(o, num) && (!c.year || yearGap(o, c.year) === 0));
    if (hit) return { data: await cardImageData(hit), from: "db", note: `${hit.setName || hit.setId} #${hit.localId}` };
  }
  return null;
}

type Hit = { title: string; source: string; thumb: string; image: string; fit?: string; small?: boolean };

async function fromWeb(c: CardToFind): Promise<Found | null> {
  const q = (c.searchJa || `${c.searchEn} ${c.cardNumber}`).trim();
  if (!q) return null;
  const r = await fetch(`/api/card-db/web-search?q=${encodeURIComponent(q)}`);
  if (!r.ok) return null;
  const j = (await r.json()) as { enabled?: boolean; results?: Hit[] };
  if (j.enabled === false) return null;
  // Best-ranked first; skip pictures already known to be small or not card-shaped.
  const tries = (j.results || []).filter((h) => h.fit !== "bg" && !h.small).slice(0, 6);
  for (const h of tries) {
    for (const u of [h.image, h.thumb]) {
      const g = await fetch(`/api/card-db/web-image?u=${encodeURIComponent(u)}`).catch(() => null);
      if (!g?.ok) continue;
      const b = await g.blob();
      if (!b.type.startsWith("image/")) continue;
      const t = await trimCard(b).catch(() => null);
      if (t && t.fit === "full" && !t.small) return { data: await shrinkImage(t.blob), from: "web", note: h.source };
      break; // the preview is smaller still: try the next result
    }
  }
  return null;
}
