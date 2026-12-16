// Find a clean picture of one card for a poster, the way the shop would:
// 1. the free card database (only when the set era and card number both match),
// 2. a web image search with the Japanese name + card number (full card, big enough, background trimmed).
// Runs in the browser. Returns null when nothing good enough was found: the shop is told.
import { cardImageData, numberOf, sameCardNumber, searchCards, searchOfficialJa, yearGap, type CardLang } from "@/lib/carddb";
import { searchTextFor, shrinkImage } from "@/components/board/card-db-dialogs";
import { trimCard } from "@/lib/card-trim";

export type CardToFind = { name: string; searchJa: string; searchEn: string; setEn?: string; cardNumber: string; year: number | null; cardLang: string };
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
  const lang = dbLang(c.cardLang);
  const num = numberOf(c.name) || c.cardNumber.replace(/\/.*$/, "").replace(/^\D*0*/, "") || null;
  if (!num) return null; // without a number we can't be sure it's the same printing
  for (const q of [searchTextFor(c.name), c.searchEn].filter(Boolean)) {
    const found = await searchCards(q, lang, 12, { year: c.year });
    const hit = found.find((o) => o.full && o.source !== "official" && o.lang === lang && sameCardNumber(o, num) && (!c.year || yearGap(o, c.year) === 0));
    if (hit) {
      const data = await cardImageData(hit);
      // Same number and years can still be another print (a reprint, another promo): one AI look.
      if ((await checkClean(describe(c), data)) === false) continue;
      return { data, from: "db", note: `${hit.setName || hit.setId} #${hit.localId}` };
    }
  }
  return null;
}

type Hit = { title: string; source: string; thumb: string; image: string; fit?: string; small?: boolean; h?: number; score?: number };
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

/**
 * The card number we can trust. PSA labels show only "#022": a "/092" after it was the AI's guess
 * (and a wrong one finds nothing and rejects the right picture), so a "/total" is dropped. A promo
 * code ("050/XY-P", "143/S-P") is printed on the label and kept.
 */
export function sureNumber(cardNumber: string): string {
  const n = (cardNumber || "").trim();
  return /\/\s*\d+\s*$/.test(n) ? n.replace(/\s*\/.*$/, "") : n;
}

/** The search words to try, best first: each round costs one web search (and AI checks only while new pictures turn up). */
function queriesFor(c: CardToFind): string[] {
  // Thai shop nicknames ("จูมงชมพู") are on no card site: leave them out of every search.
  const noThai = (s: string) => s.replace(/[\u0E00-\u0E7F]+/g, " ").replace(/\s+/g, " ").trim();
  const rawJa = noThai(c.searchJa);
  const jaNoNum = rawJa.replace(/\b\d{1,3}\s*\/\s*[\w-]+|#?\b\d{3}\b/g, "").replace(/\s+/g, " ").trim();
  const num = sureNumber(c.cardNumber);
  // The Japanese words with the number we trust, never a guessed total ("トサキント 022", not "022/087").
  const ja = [jaNoNum, num].filter(Boolean).join(" ") || rawJa;
  const enName = noThai(c.searchEn);
  const en = [enName, num, c.year, c.cardLang === "ja" ? "japanese" : "", "pokemon card"].filter(Boolean).join(" ");
  const qs = [
    ja,
    // The set's name finds old prints well ("Goldeen The Town on No Map 022").
    enName && c.setEn ? `${enName} ${c.setEn} ${num} ${c.cardLang === "ja" ? "japanese" : ""}` : "",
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
  const lang = dbLang(c.cardLang);
  const found = await searchCards(searchTextFor(c.name), lang, 8, { year: c.year }).catch(() => []);
  const num = numberOf(c.name) || c.cardNumber.replace(/\/.*$/, "").replace(/^\D*0*/, "") || null;
  return found
    .filter((o) => o.full && o.thumb && !o.full.startsWith("/") && !o.thumb.startsWith("/"))
    // Only prints that could be this card: same number when it is known, from about the same years.
    .filter((o) => (!num || sameCardNumber(o, num)) && (!c.year || yearGap(o, c.year) <= 1))
    .slice(0, 4)
    .map((o) => ({ title: `${o.name} ${o.setName || o.setId} #${o.localId}`, source: o.source === "official" ? "pokemon-card.com" : DB_SOURCE, thumb: o.thumb!, image: o.full!, score: 100 }));
}

/** The card database language for the card's printed language ("zh" alone means Simplified Chinese). */
function dbLang(l: string): CardLang {
  const v = (l || "").toLowerCase();
  if (v === "en") return "en";
  if (v === "th") return "th";
  if (v === "zh-tw") return "zh-tw";
  if (v.startsWith("zh")) return "zh-cn";
  return "ja";
}

const DB_SOURCE = "ฐานข้อมูลการ์ด";
/** Card databases and wikis never put "SOLD OUT" on a picture; shop listings do. */
const fromDb = (h: Hit) => h.source === DB_SOURCE || h.source === "pokemon-card.com" || h.source === "bulbapedia";

/** "/api/card-db/image?u=https%3A…" → the picture's own address (the AI's server fetches it directly). */
const unproxy = (u: string) => (u.startsWith("/api/card-db/image?u=") ? decodeURIComponent(u.slice("/api/card-db/image?u=".length)) : u);

/**
 * Bulbapedia scans: old Japanese promos (CD promo, Premium File), Half Decks, XY-P / S-P promos…
 * that the card databases and shop searches miss. Uses the English name + the set from the label.
 */
async function bulbapediaHits(c: CardToFind): Promise<Hit[]> {
  const name = c.searchEn.trim();
  if (!name || /^(zh|ko|th)/i.test(c.cardLang || "")) return []; // Bulbapedia has English and Japanese prints
  const q = new URLSearchParams({ name, set: c.setEn || "", num: sureNumber(c.cardNumber), year: c.year ? String(c.year) : "" });
  const r = await fetch(`/api/card-db/bulbapedia?${q}`).catch(() => null);
  if (!r?.ok) return [];
  return (((await r.json()) as { results?: Hit[] }).results || []).slice(0, 8);
}

/**
 * The official Japanese site (pokemon-card.com, about 2007 on): clean scans, including half decks and
 * promos. It lists no card numbers, so the Pokémon's Japanese name is searched and the AI picks the print.
 */
async function officialHits(c: CardToFind): Promise<Hit[]> {
  if (c.cardLang && c.cardLang !== "ja") return []; // the official site is Japanese cards only
  if (c.year && c.year < 2006) return []; // older cards aren't on the site
  const kana = (c.searchJa.match(/[\u30A0-\u30FF]{2,}/) || [])[0];
  if (!kana) return [];
  const found = await searchOfficialJa(kana, { year: c.year, limit: 60 }).catch(() => []);
  // The variant written in the name (G, LV.X, GX, V, ex…) ranks prints that have it first. Not a filter:
  // the site leaves some out of the name (both リザードンG and its LV.X are listed as "リザードンG[ギンガ]").
  const tags = (c.searchJa + " " + c.searchEn).toUpperCase().match(/\bLV\.?X\b|\bGX\b|\bVMAX\b|\bVSTAR\b|\bEX\b|\bV\b|\bBREAK\b|\bG\b/g) || [];
  const flat = (s: string) => s.toUpperCase().replace(/[\s.[\]［］ギンガ]/g, "");
  const want = [...new Set(tags.map((t) => t.replace(".", "")))];
  // Promo code from the number ("143/S-P" → "S-P"): its folder on the site first.
  const promo = (c.cardNumber.match(/\/\s*([A-Za-z]+-?P)\b/) || [])[1]?.toUpperCase().replace("-", "");
  const tagFit = (n: string) => want.filter((t) => flat(n).includes(t)).length;
  const inPromo = (setId: string) => Number(!!promo && setId.toUpperCase().replace("-", "").startsWith(promo));
  return found
    .filter((o) => o.full)
    .map((o, i) => ({ o, i }))
    .sort((a, b) => inPromo(b.o.setId) - inPromo(a.o.setId) || tagFit(b.o.name) - tagFit(a.o.name) || a.i - b.i)
    .slice(0, 6)
    .map(({ o }) => o)
    .map((o) => ({ title: `${o.name} (${o.setId})`, source: "pokemon-card.com", thumb: unproxy(o.thumb || o.full!), image: unproxy(o.full!), score: 85 }));
}

/** What the AI is told about the card: name, set, number and year from the label. */
const describe = (c: CardToFind) =>
  [
    c.name,
    c.setEn && `set/product: ${c.setEn} (may be a guess)`,
    sureNumber(c.cardNumber) && `card number starts with: ${sureNumber(c.cardNumber)} (the set total after "/" is not known)`,
    c.year && `year: ${c.year}`,
    c.cardLang && `language (read from the label, may be wrong): ${c.cardLang}`,
  ]
    .filter(Boolean)
    .join(" · ");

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
  step("ค้นฐานข้อมูล / Bulbapedia / เว็บทางการ...");
  const [db, bulba, official] = await Promise.all([databaseHits(c), bulbapediaHits(c).catch(() => []), officialHits(c).catch(() => [])]);
  let pool: Hit[] = [...db, ...bulba, ...official].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const desc = describe(c);
  // The right card in a smaller picture: used when no big picture of it turns up (better than nothing,
  // and the shop said it beats the slab photo). The tallest one is kept.
  let small: { found: Found; h: number } | null = null;
  let aiFails = 0;
  let round = 0;

  /** Download, trim and make sure nothing covers the card. Returns the picture, or null to try the next one. */
  const take = async (h: Hit, note: string): Promise<{ found: Found; full: boolean; h: number } | null> => {
    const t = await fetchCard(h);
    if (!t) return null;
    const data = await shrinkImage(t.blob);
    // One close look at the picture that would be used, at full resolution: the same card (number,
    // set, era, language), whole and upright, nothing over it. Database pictures too: a database
    // can hold a card with the same number from another set.
    step("ตรวจรูป: ใบเดียวกัน เต็มใบ ไม่มี SOLD OUT...");
    const clean = await checkClean(describe(c), data);
    // Without the AI's word, only trust card databases (shops are where SOLD OUT pictures come from).
    if (clean === false || (clean === null && !fromDb(h))) return null;
    return { found: { data, from: "web", note }, full: t.fit === "full" && !t.small, h: t.h };
  };

  // Each round is one AI call: at most 5 per card, so a long list doesn't use up the day's Gemini quota.
  const MAX_ROUNDS = 5;
  const judgeRound = async (): Promise<Found | null> => {
    if (round >= MAX_ROUNDS) return null;
    const batch = pool.filter((h) => !tried.has(h.image)).slice(0, 10);
    if (!batch.length) return null;
    batch.forEach((h) => tried.add(h.image));
    round++;
    step(`AI ตรวจรูป รอบ ${round}...`);
    const verdicts = aiFails < 2 ? await judgePictures(desc, batch, reference) : null;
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
      // Too tiny to print (under 260 px tall), or cut off: keep looking, but remember the best one.
      if (got.h >= 260 && (!small || got.h > small.h)) small = { found: { ...got.found, note: `${got.found.note} (รูปเล็ก)` }, h: got.h };
    }
    return null;
  };

  // Search, let the AI look, and keep going with other wordings until a clean picture of the same card turns up.
  for (let qi = 0; qi < queries.length && round < MAX_ROUNDS; qi++) {
    step(`ค้นเว็บ ${qi + 1}/${queries.length}...`);
    const res = await search(queries[qi]);
    if (res === null) break; // web search not set up
    // Small pictures stay in (lower down): the right card in a small picture beats the wrong card in a big one.
    const fresh = res.filter((h) => !(h.h && h.h < 260) && !SOLD.test(h.title) && !tried.has(h.image) && !pool.some((p) => p.image === h.image));
    pool = [...pool, ...fresh].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const got = await judgeRound();
    if (got) return got;
  }
  // The searches are done: let the AI look through the rest of what they found (up to 3 more rounds).
  for (let extra = 0; extra < 3 && round < MAX_ROUNDS && pool.some((h) => !tried.has(h.image)); extra++) {
    const got = await judgeRound();
    if (got) return got;
  }
  // Only a small picture of the right card turned up: use it (the shop can still switch to its slab photo).
  return (small as { found: Found } | null)?.found ?? null;
}
