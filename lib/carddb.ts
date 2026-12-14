// Pokémon card database search, used to put real card pictures (and names) on boards.
// Source: TCGdex (https://tcgdex.dev), free, no key, with Japanese, English, Thai and Chinese cards.
// Japanese cards that TCGdex has no picture for fall back to the Limitless TCG image CDN (through our proxy).
// Runs in the browser: TCGdex allows cross-origin requests.

export type CardLang = "ja" | "en" | "th" | "zh-tw" | "zh-cn";
export const CARD_LANGS: { id: CardLang; name: string }[] = [
  { id: "ja", name: "ญี่ปุ่น" },
  { id: "en", name: "อังกฤษ" },
  { id: "th", name: "ไทย" },
  { id: "zh-tw", name: "จีนตัวเต็ม" },
  { id: "zh-cn", name: "จีนตัวย่อ" },
];

export type DbCard = {
  id: string;
  lang: CardLang;
  name: string;
  localId: string;
  setId: string;
  setName?: string;
  /** Picture to show in lists (small). */
  thumb: string | null;
  /** Picture to save (large). */
  full: string | null;
  /** true when the picture comes from the fallback source and may not exist. */
  fallback?: boolean;
  /** Where the card came from: TCGdex (default) or the official Japanese site (no number or prices). */
  source?: "tcgdex" | "official";
  /** Which card era the set belongs to (see ERAS). */
  era: EraId;
  /** Numbered past the set's official count: SR / SAR / AR / UR / HR and other secret rares. */
  secret: boolean;
  /** Higher = newer set. */
  order: number;
};

export type EraId = "mega" | "sv" | "swsh" | "sm" | "xy" | "bw" | "dp" | "old" | "other";
/** Card eras, newest first, with the years they cover. */
export const ERAS: { id: EraId; name: string; ja: RegExp; en: RegExp }[] = [
  { id: "mega", name: "เมก้า (2025–)", ja: /^(M\d|MC|MF|MBG|M-P)/, en: /^(me|30th)/ },
  { id: "sv", name: "สการ์เล็ต&ไวโอเล็ต (2023–25)", ja: /^SV/, en: /^(sv|20(23|24)sv|mfb)/ },
  { id: "swsh", name: "ซอร์ด&ชีลด์ (2020–22)", ja: /^(S\d|S-P|SC|SH|SP)/, en: /^(swsh|cel25|fut2020|20(21|22)swsh)/ },
  { id: "sm", name: "ซัน&มูน (2017–19)", ja: /^(SM|sm)/, en: /^(sm|20(17|18|19)sm|det1)/ },
  { id: "xy", name: "XY (2014–16)", ja: /^(XY|CP)/, en: /^(xy|g1|dc1|rc|20(14|15|16)xy|tk-xy)/ },
  { id: "bw", name: "BW (2011–13)", ja: /^(BW|EBB|DS|SC$)/, en: /^(bw|dv1|20(11|12)bw|tk-bw)/ },
  { id: "dp", name: "DP / HGSS (2007–10)", ja: /^(L\d|LL|DP|PT)/, en: /^(dp|pl\d|hgss|col|ru1|pop[6-9]|tk-(dp|hs))/ },
  { id: "old", name: "ยุคเก่า (ก่อน 2007)", ja: /^(PMCG|neo|VS|web|E\d|ADV|PCG)/, en: /^(base|basep|wp|jumbo|gym|neo|si1|lc|sp|ecard|bog|ex|np|pop[1-5]|tk-ex)/ },
];

function eraOf(setId: string, lang: CardLang): EraId {
  // Chinese gem packs (CS…) sit beside the Scarlet & Violet sets.
  if (/^CS/.test(setId)) return "sv";
  for (const e of ERAS) if ((lang === "en" ? e.en : e.ja).test(setId)) return e.id;
  return "other";
}
const ERA_RANK: Record<EraId, number> = { mega: 9, sv: 8, swsh: 7, sm: 6, xy: 5, bw: 4, dp: 3, old: 1, other: 0 };
/** Years each era's cards came out (promos of an era can run a year past it). */
const ERA_YEARS: Record<EraId, [number, number]> = {
  mega: [2025, 2099], sv: [2023, 2025], swsh: [2019, 2022], sm: [2016, 2019], xy: [2013, 2016],
  bw: [2010, 2013], dp: [2006, 2010], old: [1996, 2006], other: [0, 0], // unknown sets: never "the right era"
};
/** Finer years for the old sets (one "vintage" era would cover ten years). */
const OLD_YEARS: [RegExp, [number, number]][] = [
  [/^PMCG|^base|^jumbo|^wp|^gym|^lc|^si1/, [1996, 2000]],
  [/^neo|^VS|^web/, [1999, 2001]],
  [/^E\d|^ecard|^sp$/, [2001, 2003]],
  [/^ADV|^PCG|^ex|^np|^pop[1-5]|^tk-ex|^bog/, [2003, 2007]],
];
function yearsOf(c: Pick<DbCard, "era" | "setId">): [number, number] {
  if (c.era === "old") for (const [re, y] of OLD_YEARS) if (re.test(c.setId)) return y;
  return ERA_YEARS[c.era];
}
/** How far (in years) a card's set is from a given year: 0 when the year falls inside its era. */
export function yearGap(c: Pick<DbCard, "era" | "setId">, year?: number | null) {
  if (!year) return 0;
  const [a, b] = yearsOf(c);
  return year < a ? a - year : year > b ? year - b : 0;
}
/** The card number written in a shop's prize name ("... #002" → "2"). */
export function numberOf(text: string): string | null {
  const m = text.match(/#\s*0*(\d{1,3})\b/);
  return m ? m[1] : null;
}
export const sameCardNumber = (c: DbCard, n?: string | null) => !!n && c.localId.replace(/^\D*0*/, "") === n;
/** The year written in a shop's prize name ("CHARIZARD G LV.X 2009 #002" → 2009). */
export function yearOf(text: string): number | null {
  const m = text.match(/\b(199[6-9]|20[0-4]\d)\b/);
  return m ? Number(m[1]) : null;
}

export type DbCardDetail = DbCard & {
  rarity?: string;
  illustrator?: string;
  hp?: number;
  dexId?: number[];
  /** Market prices from TCGdex (Cardmarket in EUR, TCGplayer in USD), when known. */
  prices: { label: string; value: string }[];
};

const API = "https://api.tcgdex.net/v2";
const LIMITLESS = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpc";

type Brief = { id: string; localId: string; name: string; image?: string };

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`ค้นฐานข้อมูลการ์ดไม่สำเร็จ (${r.status})`);
  return r.json() as Promise<T>;
}

type SetInfo = { name: string; official?: number; index: number };
const setNames = new Map<CardLang, Promise<Map<string, SetInfo>>>();
/** Set id → name, official card count and list position for a language (loaded once per page). */
function sets(lang: CardLang) {
  if (!setNames.has(lang))
    setNames.set(
      lang,
      get<{ id: string; name: string; cardCount?: { official?: number } }[]>(`${API}/${lang}/sets`)
        .then((l) => new Map(l.map((s, index) => [s.id, { name: s.name, official: s.cardCount?.official, index }])))
        .catch(() => new Map())
    );
  return setNames.get(lang)!;
}

/** Newer sets get bigger numbers. The English set list is in release order; other languages go by set number. */
function setOrder(setId: string, lang: CardLang, info?: SetInfo) {
  const era = ERA_RANK[eraOf(setId, lang)] * 100000;
  if (lang === "en") return era + (info?.index ?? 0);
  const m = setId.match(/(\d+(?:\.\d+)?)([a-zA-Z+]*)$/);
  if (!m) return era + (/-P$/.test(setId) ? 500 : 0);
  return era + Number(m[1]) * 100 + (m[2] ? 50 : 0);
}

const setOf = (id: string) => id.slice(0, id.lastIndexOf("-"));

/** Our own route that fetches pictures from the hosts we trust (for sites that block cross-origin use). */
export const proxied = (url: string) => `/api/card-db/image?u=${encodeURIComponent(url)}`;

function toCard(b: Brief, lang: CardLang, names: Map<string, SetInfo>): DbCard {
  const setId = setOf(b.id);
  let thumb: string | null = null, full: string | null = null, fallback = false;
  if (b.image) {
    thumb = `${b.image}/low.webp`;
    full = `${b.image}/high.webp`;
  } else if (lang === "ja" && /^\d+[a-z]?$/i.test(b.localId)) {
    const n = String(Number(b.localId.replace(/\D/g, "")));
    const u = `${LIMITLESS}/${setId}/${setId}_${n}_R_JP_LG.png`;
    thumb = full = proxied(u);
    fallback = true;
  }
  const info = names.get(setId);
  const n = Number(b.localId.replace(/\D/g, ""));
  const secret = !!info?.official && /^\d+$/.test(b.localId) && n > info.official;
  return {
    id: b.id, lang, name: b.name, localId: b.localId, setId, setName: info?.name, thumb, full, fallback,
    era: eraOf(setId, lang), secret, order: setOrder(setId, lang, info),
  };
}

/** Which language a search text is written in. */
export function scriptOf(q: string): CardLang | "han" | null {
  if (/[\u0E00-\u0E7F]/.test(q)) return "th";
  if (/[\u3040-\u30FF]/.test(q)) return "ja";
  if (/[\u4E00-\u9FFF]/.test(q)) return "han"; // kanji only: Japanese or Chinese
  if (/[A-Za-z]/.test(q)) return "en";
  return null;
}

const SUFFIX = /\b(VMAX|VSTAR|V-UNION|GX|EX|ex|V|LV\.?X|BREAK|TAG TEAM|δ|◇|☆)\b/i;

function parseQuery(q: string) {
  const text = q.trim();
  // "SV4a 349", "sv04.5-234", "SM8b/98"
  const code = text.match(/^([A-Za-z][A-Za-z0-9.]{1,9})\s*[-_ /]\s*0*(\d{1,3}[a-z]?)$/i);
  // A card number in the text, e.g. "リザードン 349" or "Charizard 4/102"
  const num = text.match(/(?:^|\s|#)0*(\d{1,3})(?:\s*\/\s*\d{1,3})?(?=\s|$)/);
  const name = text.replace(/(?:^|\s|#)0*\d{1,3}(?:\s*\/\s*\d{1,3})?(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  const suffix = name.match(SUFFIX)?.[1];
  return { code, number: num?.[1], name, suffix };
}

const sameNumber = (localId: string, n?: string) => !!n && localId.replace(/^0+/, "") === n.replace(/^0+/, "");

/**
 * The Pokédex number of the Pokémon named in `text` (written in `lang`). Shop names often carry extra
 * words ("Team Japan Pikachu", "Mewtwo LV.42"), so the whole text is tried first, then each word.
 */
async function dexNumber(text: string, lang: CardLang): Promise<number | null> {
  const clean = text
    .replace(SUFFIX, " ")
    .replace(/\bLV\.?\s*\d+\b/gi, " ")
    .replace(/[^\p{L}\p{N}' &-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = clean.split(" ").filter((w) => w.length >= 3).sort((a, b) => b.length - a.length);
  const tries = [...new Set([clean, ...words])].filter(Boolean).slice(0, 5);
  for (const t of tries) {
    const src = await get<Brief[]>(`${API}/${lang}/cards?name=${encodeURIComponent(t)}&pagination:itemsPerPage=8`).catch(() => [] as Brief[]);
    const lower = t.toLowerCase();
    const order = [...src].sort((a, b) => Number(b.name.toLowerCase() === lower) - Number(a.name.toLowerCase() === lower));
    for (const b of order.slice(0, 3)) {
      const d = await get<{ dexId?: number[] }>(`${API}/${lang}/cards/${encodeURIComponent(b.id)}`).catch(() => ({}) as { dexId?: number[] });
      if (d.dexId?.length) return d.dexId[0];
    }
  }
  return null;
}

/**
 * Search cards in one language. The text can be in Thai, English or Japanese: when it is in another
 * language, the Pokémon is looked up there first and its Pokédex number is used to find it in `lang`.
 */
export async function searchCards(q: string, lang: CardLang, limit = 60, opts: { year?: number | null } = {}): Promise<DbCard[]> {
  // A year in the text ("charizard 1999") ranks that era first instead of being searched as a name.
  const typedYear = yearOf(q);
  if (typedYear) q = q.replace(String(typedYear), " ").replace(/\s+/g, " ");
  opts = { ...opts, year: opts.year ?? typedYear };
  const { code, number, name, suffix } = parseQuery(q);
  if (!q.trim()) return [];
  const names = await sets(lang);
  const page = `pagination:itemsPerPage=${Math.min(250, Math.max(limit, 60))}`;

  // Set code + number: one exact card.
  if (code) {
    const [, setId, n] = code;
    const tries = [n, n.padStart(3, "0")];
    for (const id of tries) {
      const l = await get<Brief[]>(`${API}/${lang}/cards?set.id=eq:${encodeURIComponent(setId)}&localId=eq:${encodeURIComponent(id)}`).catch(() => []);
      if (l.length) return l.map((b) => toCard(b, lang, names));
    }
    // Set ids differ in case between languages (SV4a / sv4a): try a looser match.
    const l = await get<Brief[]>(`${API}/${lang}/cards?id=${encodeURIComponent(`${setId}-`)}&localId=${encodeURIComponent(n)}`).catch(() => []);
    if (l.length) return l.map((b) => toCard(b, lang, names));
  }

  let list: Brief[] = [];
  const script = scriptOf(name);
  const from: CardLang | null = script === "han" ? (lang.startsWith("zh") ? lang : "ja") : script;
  if (name && (!from || from === lang)) {
    // "ブラッキー ex" is stored as "ブラッキーex": try without spaces, then without the suffix (filtered below).
    const base = name.replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
    // English cards write "Mew-EX" / "Mewtwo-GX" before 2017 and "Mew ex" after: try the era's spelling first.
    const dashed = name.replace(/\s+(EX|GX)\b/gi, "-$1");
    const old = !!opts.year && opts.year < 2017;
    for (const t of [...new Set(old ? [dashed, name, name.replace(/\s+/g, ""), base] : [name, dashed, name.replace(/\s+/g, ""), base])].filter(Boolean)) {
      list = await get<Brief[]>(`${API}/${lang}/cards?name=${encodeURIComponent(t)}&${page}`).catch(() => []);
      if (list.length) break;
    }
  } else if (name && from) {
    // Different language: find the Pokémon in the language it was typed in, then by Pokédex number.
    const dex = await dexNumber(name, from);
    if (dex) {
      list = await get<Brief[]>(`${API}/${lang}/cards?dexId=eq:${dex}&pagination:itemsPerPage=250`).catch(() => []);
      // Some newer cards (e.g. ブラッキーex SV8a 217) have no Pokédex number in the database:
      // search again by the Pokémon's name in this language and add what was missing.
      const plain = list.map((b) => b.name).filter((n) => !/[\s&＆]/.test(n)).sort((a, b) => a.length - b.length)[0];
      if (plain) {
        const more = await get<Brief[]>(`${API}/${lang}/cards?name=${encodeURIComponent(plain.replace(SUFFIX, "").trim())}&pagination:itemsPerPage=250`).catch(() => []);
        const have = new Set(list.map((b) => b.id));
        list = [...list, ...more.filter((b) => !have.has(b.id))];
      }
    }
    // Trainers and items have no Pokédex number: try the text as is.
    if (!list.length) list = await get<Brief[]>(`${API}/${lang}/cards?name=${encodeURIComponent(name)}&${page}`).catch(() => []);
  } else if (number) {
    list = await get<Brief[]>(`${API}/${lang}/cards?localId=eq:${number}&${page}`).catch(() => []);
  }

  if (suffix) {
    const sfx = suffix.toLowerCase().replace(".", "");
    // "V" must not match "VSTAR"/"VMAX": the suffix has to end the word.
    const re = new RegExp(`${sfx.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`, "i");
    const withSfx = list.filter((b) => re.test(b.name.toLowerCase().replace(".", "")));
    if (withSfx.length) list = withSfx;
  }
  const cards = list.map((b) => toCard(b, lang, names));
  // Exact number first, then newest sets first (secret rares first within a set).
  // With a year: cards from that era first. Then the exact number, then newest sets (secret rares first).
  const gap = (c: DbCard) => yearGap(c, opts.year); // closest era to the year first
  const score = (c: DbCard) => (sameNumber(c.localId, number) ? 0 : 1);
  return cards
    .sort((a, b) => gap(a) - gap(b) || score(a) - score(b) || b.order - a.order || Number(b.secret) - Number(a.secret) || a.localId.localeCompare(b.localId))
    .slice(0, limit);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

/**
 * Search the official Japanese card site (through our server) with a Japanese keyword.
 * It has many cards the free database lacks (Japanese promos, BW/XY sets...), but no card numbers.
 */
export async function searchOfficialJa(keyword: string, opts: { year?: number | null; limit?: number } = {}): Promise<DbCard[]> {
  const r = await fetch(`/api/card-db/jp-official?q=${encodeURIComponent(keyword)}`);
  if (!r.ok) return [];
  const list = (await r.json()) as { id: string; name: string; set: string; image: string }[];
  if (!Array.isArray(list)) return [];
  const cards: DbCard[] = list.map((c) => {
    const era = eraOf(c.set, "ja");
    return {
      id: `pc-${c.id}`, lang: "ja", name: c.name, localId: "", setId: c.set, setName: "pokemon-card.com",
      thumb: proxied(c.image), full: proxied(c.image), era, secret: false, order: setOrder(c.set, "ja"), source: "official",
    };
  });
  const gap = (c: DbCard) => yearGap(c, opts.year); // closest era to the year first
  return cards.sort((a, b) => gap(a) - gap(b) || b.order - a.order).slice(0, opts.limit ?? 60);
}

/**
 * The Japanese keyword for the official site: the text itself when it is Japanese, otherwise the
 * Pokémon's Japanese name taken from Japanese cards already found, plus the suffix typed (EX, GX, V...).
 */
export function officialKeyword(query: string, jaCards: DbCard[]): string | null {
  const { name, suffix } = parseQuery(query.replace(/\b(19|20)\d{2}\b/g, " "));
  if (scriptOf(name) === "ja") return name.replace(/\s+/g, "");
  const base = jaCards
    .filter((c) => c.lang === "ja" && c.source !== "official")
    .map((c) => c.name.replace(SUFFIX, "").replace(/[\s&＆].*$/, "").trim())
    .filter((n) => n && /[\u3040-\u30FF]/.test(n))
    .sort((a, b) => a.length - b.length)[0];
  if (!base) return null;
  return base + (suffix && !/^(LV\.?X|BREAK|TAG TEAM|δ|◇|☆)$/i.test(suffix) ? suffix.toUpperCase() : "");
}

export async function cardDetail(card: DbCard): Promise<DbCardDetail> {
  if (card.source === "official") return { ...card, setName: "เว็บการ์ดทางการญี่ปุ่น (pokemon-card.com)", prices: [] };
  const d: Raw = await get(`${API}/${card.lang}/cards/${encodeURIComponent(card.id)}`);
  const prices: { label: string; value: string }[] = [];
  const cm = d.pricing?.cardmarket;
  if (cm?.avg) prices.push({ label: "Cardmarket เฉลี่ย", value: `€${cm.avg}` });
  if (cm?.trend) prices.push({ label: "Cardmarket แนวโน้ม", value: `€${cm.trend}` });
  if (cm?.avg30) prices.push({ label: "Cardmarket 30 วัน", value: `€${cm.avg30}` });
  const tp = d.pricing?.tcgplayer;
  if (tp && typeof tp === "object")
    for (const [k, v] of Object.entries(tp as Record<string, Raw>))
      if (v && typeof v === "object" && v.marketPrice) prices.push({ label: `TCGplayer ${k}`, value: `$${v.marketPrice}` });
  return {
    ...card,
    setName: d.set?.name || card.setName,
    rarity: d.rarity && d.rarity !== "None" ? d.rarity : undefined,
    illustrator: d.illustrator,
    hp: d.hp,
    dexId: d.dexId,
    prices,
  };
}

/** A tidy name for a card picked from the database, e.g. "リザードンex · シャイニートレジャーex 349". */
export const cardLabel = (c: DbCard) => `${c.name} · ${c.setName || c.setId} ${c.localId}`;

/** Load a card picture and shrink it to a JPEG data URL (max 800px), ready for the shop's photo library. */
export async function cardImageData(c: DbCard, maxSide = 800): Promise<string> {
  if (!c.full) throw new Error("การ์ดใบนี้ไม่มีรูปในฐานข้อมูล");
  let blob: Blob | null = null;
  for (const url of c.full.startsWith("/") ? [c.full] : [c.full, proxied(c.full)]) {
    try {
      const r = await fetch(url);
      if (r.ok) {
        blob = await r.blob();
        if (blob.type.startsWith("image/")) break;
      }
    } catch {}
    blob = null;
  }
  if (!blob) throw new Error("โหลดรูปการ์ดไม่สำเร็จ");
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * scale);
  cv.height = Math.round(bmp.height * scale);
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.86);
}
