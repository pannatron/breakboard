// Start a poster from what the shop actually has: photos of the real cards and/or a typed list,
// plus an optional note ("top row is No.1-5, Mew is 190,000, Pikachu is the LAST ONE, 14,900/SP").
// Gemini lists every card (with its box in the photo), names it the way shops write prize names,
// gives search words for finding a clean picture, and takes numbers and prices ONLY from the shop's
// words: it never guesses a price. The shop checks everything on the next screen. Admin only.
import { docPart, geminiStream, imagePart, partialJson, type Part } from "@/lib/gemini";
import { toBox } from "@/lib/box";

export const maxDuration = 60;

const num = { type: ["number", "null"] };
const SCHEMA = {
  type: "object",
  properties: {
    settings: {
      type: "object",
      properties: { price_per_sp: num, total_sp: num, buyback: num, deal_sp: num, deal_price: num },
    },
    cards: {
      type: "array",
      items: {
        type: "object",
        properties: {
          photo: num,
          box_2d: { type: ["array", "null"], items: { type: "number" } },
          name: { type: "string" },
          search_ja: { type: "string" },
          search_en: { type: "string" },
          set_en: { type: "string" },
          card_number: { type: "string" },
          year: num,
          card_lang: { type: "string" },
          prize_number: num,
          prize_group: num,
          value: num,
          is_last_one: { type: "boolean" },
        },
        required: ["name", "search_ja", "search_en", "is_last_one"],
      },
    },
  },
  required: ["cards"],
};

function prompt(photos: number, docs: number, list: string, note: string) {
  return `You help a Thai Pokémon card shop make a poster for a "mystery pack / break" board.
${photos ? `The first ${photos === 1 ? "image is a photo" : `${photos} images are photos`} (photo 0${photos > 1 ? `..${photos - 1}` : ""}) of the shop's REAL cards, usually PSA/BGS/CGC slabs laid out in rows.` : "There are no photos of the cards."}
${docs ? `After the photos come ${docs} document(s) with the shop's CARD LIST (a price table, usually with card names, prices, the price per SP, deals and buyback). The list is the shop's own words: use its card names, prices and settings exactly.
- A list column like "No." is usually just a row/rank number, NOT the winning number. Use it as prize_number only if the shop's note says so.
- Rows that are filler (non-winning) cards, e.g. "PSA10 (เกลือ)" with a large quantity, are NOT prizes: leave them out.
- A remark like "LAST ONE" next to rows marks those cards as LAST ONE (there can be several).
- Match every list row to its slab in the photos (by name, year and #number on the PSA label) and give that photo box.` : ""}

Return every prize card, once each:
- From the photos: every slab or card. "photo" = which photo, "box_2d" = [ymin, xmin, ymax, xmax] on a 0-1000 scale covering the WHOLE slab (label + card), tight to the plastic edge. Read the grading label for the card.
- From the shop's typed list or list document: every row that is a prize card. If a listed card is also in a photo, output it ONCE with its photo box, using the list's name.
- If the same card appears in two photos, output it once.

For each card:
- "name": the name from the shop's list when there is one; otherwise the prize name the way Thai shops write it, in English capitals: Pokémon + variant + extras + year + #number, e.g. "CHARIZARD G LV.X 2009 #002", "FA/MEW EX 1ST ED. 2013 #024", "PIKACHU ART RARE 2025 #170", "UMBREON ex SAR 2024 #217". Use what the label says.
- "search_ja": Japanese search words to find a picture of THIS printing on Japanese shop sites: the Japanese card name + the card number as the label shows it (a "/total" only when the label shows it) (e.g. "リザードンG LV.X 002", "ミュウEX 024", "日本代表のピカチュウ 050/XY-P"). For non-Japanese cards use that language's name + number.
- Thai shops give cards nicknames in Thai (e.g. "จูมงชมพู", "จูมง", "ชุดกิโมโน"): keep them in "name", but never put Thai words in "search_ja" or "search_en"; use the card's real name, the set and the number from the label instead.
- "search_en": English card name + variant only, no number or year (e.g. "Charizard G LV.X", "Mew EX").
- "set_en": the English name of the set or product this printing came from, the way Bulbapedia and PSA labels name it, e.g. "Pokémon Song Best Collection CD promo" (PSA: CD PROMO), "Premium File 2 promo" (PSA: NEO 2 PROMO), "Charizard Half Deck", "S-P Promo" (PSA: S PROMO), "XY-P Promo", "SV-P Promo", "Shiny Treasure ex", "VMAX Climax". "" if unknown.
- "card_number": the card number exactly as the label or the shop's list shows it ("002", "#022" → "022", "050/XY-P", "143/S-P"), "" if unknown. Never add a "/total" the label doesn't show: a guessed total sends the search to the wrong card. "year": the year on the label, null if unknown. "card_lang": the card's printed language: "ja", "en", "zh-cn" (Simplified Chinese), "zh-tw" (Traditional Chinese), "ko", "th". Read it from the label: JAPANESE / JPN / JP, or a Japanese set code (M2a, SV8a, S-P, SM-P, XY…) → "ja"; the word CHINESE / SIMPLIFIED, or a Chinese set code starting with "CBB" or "CS" such as "CBB3 C", "CSV" → "zh-cn"; TRADITIONAL / T-CHINESE → "zh-tw"; KOREAN → "ko"; THAI → "th"; no language word → "en". Most cards here are Japanese: answer "zh-cn" only when the label really says so. Check the card's own text too: kana (ピカチュウ) means Japanese, Chinese has only hanzi (皮卡丘). For a Chinese, Korean or Thai card, "search_ja" is that language's name + number, not Japanese.
- "prize_group": which prize this card belongs to, from the shop's list: the row's "No." (prize rank). When several rows share one No. (a merged cell, or a remark like "HIT 2 ใบ" / "x2"), the player who wins that prize gets ALL those cards, so give them the same prize_group. Without a No. column, number the prizes 1, 2, 3… in list order, with rows the shop groups together sharing one. LAST ONE cards: null. No list: null.
- "prize_number": the winning number ONLY if the shop's note or list says it. Positions like "top row left to right is No.37, 29, 99" refer to the photo layout. Otherwise null.
- "value": the price in THB ONLY if the shop's note, typed list or list document says it. NEVER guess or estimate a price: null when not given.
- "is_last_one": true for the card(s) the shop calls the LAST ONE. A board may have more than one LAST ONE when the shop says so (e.g. "the 2 cards on the right are LAST ONE"). Otherwise false.

"settings": price per SP, total SP, buyback, and a bundle deal (deal_sp SP for deal_price THB), ONLY from the shop's words (note, list or list document, e.g. "1 SP / 29,900", "3 SP / 85,500", "Buy Back 1,000", "100 SP"); null when not said.
Write "settings" first, then "cards".
List cards in the photo's reading order (top row left to right, then the next row), then typed-only cards in list order.

Shop's typed list:
${list.trim() || "(none)"}

Shop's note:
${note.trim() || "(none)"}`;
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cleanCard(c: any, photos: number) {
  const photo = Number.isInteger(c.photo) && c.photo >= 0 && c.photo < photos ? c.photo : null;
  const box = photo != null ? toBox(c.box_2d) : null;
  const last = !!c.is_last_one;
  return {
    photo: box ? photo : null,
    box,
    name: String(c.name || "").trim().slice(0, 120),
    searchJa: String(c.search_ja || "").slice(0, 120),
    searchEn: String(c.search_en || "").slice(0, 80),
    setEn: String(c.set_en || "").slice(0, 80),
    cardNumber: String(c.card_number || "").slice(0, 20),
    year: n(c.year),
    cardLang: String(c.card_lang || "").slice(0, 5),
    number: last ? null : n(c.prize_number),
    group: last ? null : n(c.prize_group),
    value: n(c.value),
    last,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cleanSettings = (st: any) => ({ price_per_sp: n(st?.price_per_sp), total_sp: n(st?.total_sp), buyback: n(st?.buyback), deal_sp: n(st?.deal_sp), deal_price: n(st?.deal_price) });

/**
 * Answers as a stream of JSON lines, so the page shows each card as soon as the AI has written it:
 * {"settings":{...}} once, {"card":{...}} per card, then {"done":true,"model":...} (or {"error":...}).
 */
export async function POST(req: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await req.json().catch(() => null);
  const photos = (Array.isArray(body?.photos) ? body.photos : []).slice(0, 4).map(imagePart);
  const docs = (Array.isArray(body?.docs) ? body.docs : []).slice(0, 3).map(docPart);
  if (photos.some((p: Part | null) => !p) || docs.some((p: Part | null) => !p))
    return Response.json({ error: "ไฟล์ไม่ถูกต้องหรือใหญ่เกินไป (รองรับรูป และ PDF)" }, { status: 400 });
  const list = String(body?.list || "").slice(0, 4000);
  const note = String(body?.note || "").slice(0, 1500);
  if (!photos.length && !docs.length && !list.trim()) return Response.json({ error: "ใส่รูปการ์ด ไฟล์รายการ หรือพิมพ์รายการการ์ดก่อน" }, { status: 400 });
  const parts = [...(photos as Part[]), ...(docs as Part[]), { text: prompt(photos.length, docs.length, list, note) }];

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      let sentSettings = false;
      let sent = 0;
      const flush = (text: string) => {
        const { obj, items } = partialJson(text, "settings", "cards");
        if (obj && !sentSettings) {
          sentSettings = true;
          send({ settings: cleanSettings(obj) });
        }
        for (; sent < items.length && sent < 120; sent++) {
          const c = cleanCard(items[sent], photos.length);
          if (c.name) send({ card: c });
        }
      };
      try {
        const { model, text } = await geminiStream(parts, SCHEMA, "poster-plan", flush);
        flush(text);
        if (!sentSettings) send({ settings: cleanSettings(null) });
        send({ done: true, model, count: sent });
      } catch (e) {
        send({ error: (e as Error).message });
      }
      ctrl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
