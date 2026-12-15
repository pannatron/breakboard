// Find a clean picture of one card for a poster, the way the shop would:
// 1. the free card database (only when the set era and card number both match),
// 2. a web image search with the Japanese name + card number (full card, big enough, background trimmed).
// Runs in the browser. Returns null when nothing good enough was found: the shop is told.
import { cardImageData, numberOf, sameCardNumber, searchCards, yearGap, type CardLang } from "@/lib/carddb";
import { searchTextFor, shrinkImage } from "@/components/board/card-db-dialogs";
import { trimCard } from "@/lib/card-trim";

export type CardToFind = { name: string; searchJa: string; searchEn: string; cardNumber: string; year: number | null; cardLang: string };
export type Found = { data: string; from: "db" | "web"; note: string };

/**
 * `reference`: the card cut from the shop's own slab photo (a data URL), so the AI can check that a
 * picture from the web is the same printing.
 */
export async function findPicture(c: CardToFind, reference?: string): Promise<Found | null> {
  return (await fromDatabase(c).catch(() => null)) || (await fromWeb(c, reference).catch(() => null));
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

type Hit = { title: string; source: string; thumb: string; image: string; fit?: string; small?: boolean; score?: number };
export type Verdict = { candidate: number; sameCard: boolean; fullCard: boolean; score: number; why: string };

async function search(q: string): Promise<Hit[] | null> {
  const r = await fetch(`/api/card-db/web-search?q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  const j = (await r.json()) as { enabled?: boolean; results?: Hit[] };
  if (j.enabled === false) return null;
  return j.results || [];
}

/** Ask the AI which of these pictures is the same card as the shop's slab, as a clean full-card picture. */
export async function judgePictures(name: string, hits: Hit[], reference?: string): Promise<Verdict[] | null> {
  const r = await fetch(`/api/card-db/pick-picture`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, reference, candidates: hits.map((h) => ({ url: h.thumb, title: h.title, source: h.source })) }),
  }).catch(() => null);
  if (!r?.ok) return null;
  return ((await r.json()) as { ranking?: Verdict[] }).ranking || null;
}

/** Download a picture through our server, trim the background and check it is a big, whole card. */
async function fetchCard(h: Hit) {
  for (const u of [h.image, h.thumb]) {
    const g = await fetch(`/api/card-db/web-image?u=${encodeURIComponent(u)}`).catch(() => null);
    if (!g?.ok) continue;
    const b = await g.blob();
    if (!b.type.startsWith("image/")) continue;
    const t = await trimCard(b).catch(() => null);
    if (t) return t;
  }
  return null;
}

async function fromWeb(c: CardToFind, reference?: string): Promise<Found | null> {
  const q1 = (c.searchJa || `${c.searchEn} ${c.cardNumber}`).trim();
  if (!q1) return null;
  const first = await search(q1);
  if (first === null) return null; // web search not set up
  // A second wording when the first finds few usable pictures (costs one more search).
  let hits = first.filter((h) => !h.small && h.fit !== "bg");
  const q2 = [c.searchEn, c.cardNumber, c.year, c.cardLang === "ja" ? "japanese" : ""].filter(Boolean).join(" ");
  if (hits.length < 8 && q2 && q2 !== q1) {
    const more = ((await search(q2)) || []).filter((h) => !h.small && h.fit !== "bg");
    const seen = new Set(hits.map((h) => h.image));
    hits = [...hits, ...more.filter((h) => !seen.has(h.image))];
  }
  hits = hits.slice(0, 12);
  if (!hits.length) return null;

  // The AI looks at the pictures; without it, fall back to the size/shape rules.
  const verdicts = await judgePictures(c.name, hits, reference);
  if (verdicts) {
    let small: Found | null = null;
    for (const v of verdicts.filter((x) => x.sameCard && x.fullCard).slice(0, 4)) {
      const h = hits[v.candidate];
      const t = h && (await fetchCard(h));
      if (!t) continue;
      const found: Found = { data: await shrinkImage(t.blob), from: "web", note: `AI ✓ ${h.source}` };
      if (t.fit === "full" && !t.small) return found;
      small ||= { ...found, note: `AI ✓ ${h.source} (รูปเล็ก)` };
    }
    // Only a small picture of the right card: the shop's own photo is sharper, when there is one.
    return reference ? null : small;
  }
  for (const h of hits.slice(0, 6)) {
    const t = await fetchCard(h);
    if (t && t.fit === "full" && !t.small) return { data: await shrinkImage(t.blob), from: "web", note: h.source };
  }
  return null;
}
