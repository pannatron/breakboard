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
export async function findPicture(c: CardToFind, reference?: string, onStep?: (text: string) => void): Promise<Found | null> {
  const step = (t: string) => onStep?.(t);
  // No name at all (the shop only has the picture): nothing to search for.
  if (![c.name, c.searchJa, c.searchEn].some((x) => x?.trim())) return null;
  step("ค้นฐานข้อมูล...");
  return (await fromDatabase(c).catch(() => null)) || (await fromWeb(c, reference, step).catch(() => null));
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
export type Verdict = { candidate: number; sameCard: boolean; fullCard: boolean; clean?: boolean; score: number; why: string };

async function search(q: string): Promise<Hit[] | null> {
  const r = await fetch(`/api/card-db/web-search?q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  const j = (await r.json()) as { enabled?: boolean; results?: Hit[] };
  if (j.enabled === false) return null;
  return j.results || [];
}

/** Ask the AI which of these pictures is the same card as the shop's slab, as a clean full-card picture. */
export async function judgePictures(name: string, hits: Hit[], reference?: string): Promise<Verdict[] | null> {
  const first = await judgeOnce(name, hits, reference);
  if (first) return first;
  // Usually "AI busy" while several cards are checked at once: wait a moment and try once more.
  await new Promise((r) => setTimeout(r, 1500));
  return judgeOnce(name, hits, reference);
}

async function judgeOnce(name: string, hits: Hit[], reference?: string): Promise<Verdict[] | null> {
  const r = await fetch(`/api/card-db/pick-picture`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, reference, candidates: hits.map((h) => ({ url: h.image, thumb: h.thumb, title: h.title, source: h.source })) }),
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

// Listings that show a sold-out picture instead of the card.
const SOLD = /sold\s*out|売り切れ|品切れ|在庫なし|在庫切れ|完売/i;

/** The search words to try, best first: each round costs one web search (and AI checks only while new pictures turn up). */
function queriesFor(c: CardToFind): string[] {
  const ja = c.searchJa.trim();
  const jaNoNum = ja.replace(/\b\d{1,3}\s*\/\s*[\w-]+|#?\b\d{3}\b/g, "").replace(/\s+/g, " ").trim();
  const num = c.cardNumber.trim();
  const enName = c.searchEn.trim();
  const en = [enName, num, c.year, c.cardLang === "ja" ? "japanese" : "", "pokemon card"].filter(Boolean).join(" ");
  const qs = [
    ja,
    ja && `${ja} ポケモンカード`,
    en,
    // Fewer words find more: the name with only the card number, in each language.
    jaNoNum && num ? `${jaNoNum} ${num}` : "",
    enName && num ? `${enName} ${num}` : "",
    jaNoNum && c.year ? `${jaNoNum} ${c.year} ポケモンカード` : "",
    // Last tries: the name alone (the AI still checks it is the same printing).
    jaNoNum && `${jaNoNum} ポケカ`,
    enName && `${enName} pokemon card scan`,
  ];
  return [...new Set(qs.map((q) => q.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 7);
}

/** Pictures from the card database that might be this card (the AI decides), as extra candidates. */
async function databaseHits(c: CardToFind): Promise<Hit[]> {
  const lang: CardLang = c.cardLang === "en" ? "en" : "ja";
  const found = await searchCards(searchTextFor(c.name), lang, 8, { year: c.year }).catch(() => []);
  return found
    .filter((o) => o.full && o.thumb && !o.full.startsWith("/") && !o.thumb.startsWith("/"))
    .slice(0, 4)
    .map((o) => ({ title: `${o.name} ${o.setName || o.setId} #${o.localId}`, source: o.source === "official" ? "pokemon-card.com" : DB_SOURCE, thumb: o.thumb!, image: o.full!, score: 100 }));
}

const DB_SOURCE = "ฐานข้อมูลการ์ด";
/** Card databases never put "SOLD OUT" on a picture; shop listings do. */
const fromDb = (h: Hit) => h.source === DB_SOURCE || h.source === "pokemon-card.com";

/**
 * Look closely at the one picture that would be used: anything over the card (a "SOLD OUT" stamp…)?
 * true = clean, false = covered, null = the AI could not answer.
 */
async function checkClean(name: string, data: string): Promise<boolean | null> {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`/api/card-db/check-clean`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, image: data }),
    }).catch(() => null);
    if (r?.ok) return !!((await r.json()) as { clean?: boolean }).clean;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return null;
}

async function fromWeb(c: CardToFind, reference: string | undefined, step: (t: string) => void): Promise<Found | null> {
  const queries = queriesFor(c);
  if (!queries.length) return null;
  const tried = new Set<string>();
  // Every picture found so far and not checked yet: a search returns up to 40, the AI looks at 10 a round.
  let pool: Hit[] = await databaseHits(c);
  let small: Found | null = null;
  let aiFails = 0;
  let round = 0;

  /** Download, trim and make sure nothing covers the card. Returns the picture, or null to try the next one. */
  const take = async (h: Hit, note: string): Promise<{ found: Found; full: boolean } | null> => {
    const t = await fetchCard(h);
    if (!t) return null;
    const data = await shrinkImage(t.blob);
    step("ตรวจว่ารูปไม่มี SOLD OUT...");
    const clean = await checkClean(c.name, data);
    // Without the AI's word, only trust card databases (shops are where SOLD OUT pictures come from).
    if (clean === false || (clean === null && !fromDb(h))) return null;
    return { found: { data, from: "web", note }, full: t.fit === "full" && !t.small };
  };

  const judgeRound = async (): Promise<Found | null> => {
    const batch = pool.filter((h) => !tried.has(h.image)).slice(0, 10);
    if (!batch.length) return null;
    batch.forEach((h) => tried.add(h.image));
    round++;
    step(`AI ตรวจรูป รอบ ${round}...`);
    const verdicts = aiFails < 2 ? await judgePictures(c.name, batch, reference) : null;
    if (!verdicts) {
      aiFails++;
      // Without the AI, only card-database pictures of the right shape are safe to use.
      for (const h of batch.filter(fromDb).slice(0, 4)) {
        const got = await take(h, h.source);
        if (got?.full) return got.found;
      }
      return null;
    }
    aiFails = 0;
    for (const v of verdicts.filter((x) => x.sameCard && x.fullCard).slice(0, 4)) {
      const h = batch[v.candidate];
      const got = h && (await take(h, `AI ✓ ${h.source}`));
      if (!got) continue;
      if (got.full) return got.found;
      small ||= { ...got.found, note: `${got.found.note} (รูปเล็ก)` };
    }
    return null;
  };

  // Search, let the AI look, and keep going with other wordings until a clean picture of the same card turns up.
  for (let qi = 0; qi < queries.length; qi++) {
    step(`ค้นเว็บ ${qi + 1}/${queries.length}...`);
    const res = await search(queries[qi]);
    if (res === null) break; // web search not set up
    const fresh = res.filter((h) => !h.small && !SOLD.test(h.title) && !tried.has(h.image) && !pool.some((p) => p.image === h.image));
    pool = [...pool, ...fresh].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const got = await judgeRound();
    if (got) return got;
  }
  // The searches are done: let the AI look through the rest of what they found (up to 3 more rounds).
  for (let extra = 0; extra < 3 && pool.some((h) => !tried.has(h.image)); extra++) {
    const got = await judgeRound();
    if (got) return got;
  }
  // Only a small picture of the right card: the shop's own photo is sharper, when there is one.
  return reference ? null : small;
}
