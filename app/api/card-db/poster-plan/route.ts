// Start a poster from what the shop actually has: photos of the real cards and/or a typed list,
// plus an optional note ("top row is No.1-5, Mew is 190,000, Pikachu is the LAST ONE, 14,900/SP").
// Gemini lists every card (with its box in the photo), names it the way shops write prize names,
// gives search words for finding a clean picture, and takes numbers and prices ONLY from the shop's
// words: it never guesses a price. The shop checks everything on the next screen. Admin only.
import { geminiJson, imagePart, type Part } from "@/lib/gemini";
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
          card_number: { type: "string" },
          year: num,
          card_lang: { type: "string" },
          prize_number: num,
          value: num,
          is_last_one: { type: "boolean" },
        },
        required: ["name", "search_ja", "search_en", "is_last_one"],
      },
    },
  },
  required: ["cards"],
};

function prompt(photos: number, list: string, note: string) {
  return `You help a Thai Pokémon card shop make a poster for a "mystery pack / break" board.
${photos ? `There ${photos === 1 ? "is 1 photo" : `are ${photos} photos`} (photo 0${photos > 1 ? `..${photos - 1}` : ""}) of the shop's REAL cards, usually PSA/BGS/CGC slabs laid out in rows.` : "There are no photos."}

Return every prize card, once each:
- From the photos: every slab or card. "photo" = which photo, "box_2d" = [ymin, xmin, ymax, xmax] on a 0-1000 scale covering the WHOLE slab (label + card), tight to the plastic edge. Read the grading label for the card.
- From the shop's typed list: every line that is a card. If a listed card is also in a photo, output it ONCE with its photo box.
- If the same card appears in two photos, output it once.

For each card:
- "name": the prize name the way Thai shops write it, in English capitals: Pokémon + variant + extras + year + #number, e.g. "CHARIZARD G LV.X 2009 #002", "FA/MEW EX 1ST ED. 2013 #024", "PIKACHU ART RARE 2025 #170", "UMBREON ex SAR 2024 #217". Use what the label says.
- "search_ja": Japanese search words to find a picture of THIS printing on Japanese shop sites: the Japanese card name + the card number as printed (e.g. "リザードンG LV.X 002/016", "ミュウEX 024/020", "日本代表のピカチュウ 050/XY-P"). For non-Japanese cards use that language's name + number.
- "search_en": English card name + variant only, no number or year (e.g. "Charizard G LV.X", "Mew EX").
- "card_number": the number printed on the card ("002", "024", "050/XY-P"), "" if unknown. "year": the year on the label, null if unknown. "card_lang": "ja", "en", "zh", "ko"... from the label or artwork.
- "prize_number": the winning number ONLY if the shop's note or list says it. Positions like "top row left to right is No.37, 29, 99" refer to the photo layout. Otherwise null.
- "value": the price in THB ONLY if the shop's note or list says it. NEVER guess or estimate a price: null when not given.
- "is_last_one": true for the card(s) the shop calls the LAST ONE. A board may have more than one LAST ONE when the shop says so (e.g. "the 2 cards on the right are LAST ONE"). Otherwise false.

"settings": price per SP, total SP, buyback, and a bundle deal (deal_sp SP for deal_price THB), ONLY from the shop's words; null when not said.
List cards in the photo's reading order (top row left to right, then the next row), then typed-only cards in list order.

Shop's typed list:
${list.trim() || "(none)"}

Shop's note:
${note.trim() || "(none)"}`;
}

export async function POST(req: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await req.json().catch(() => null);
  const photos = (Array.isArray(body?.photos) ? body.photos : []).slice(0, 4).map(imagePart);
  if (photos.some((p: Part | null) => !p)) return Response.json({ error: "รูปไม่ถูกต้องหรือใหญ่เกินไป" }, { status: 400 });
  const list = String(body?.list || "").slice(0, 4000);
  const note = String(body?.note || "").slice(0, 1500);
  if (!photos.length && !list.trim()) return Response.json({ error: "ใส่รูปการ์ดหรือพิมพ์รายการการ์ดก่อน" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let raw: any, model: string;
  try {
    ({ model, data: raw } = await geminiJson([...(photos as Part[]), { text: prompt(photos.length, list, note) }], SCHEMA, "poster-plan"));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);
  const cards = (Array.isArray(raw?.cards) ? raw.cards : [])
    .slice(0, 120)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((c: any) => {
      const photo = Number.isInteger(c.photo) && c.photo >= 0 && c.photo < photos.length ? c.photo : null;
      const box = photo != null ? toBox(c.box_2d) : null;
      const last = !!c.is_last_one;
      return {
        photo: box ? photo : null,
        box,
        name: String(c.name || "").trim().slice(0, 120),
        searchJa: String(c.search_ja || "").slice(0, 120),
        searchEn: String(c.search_en || "").slice(0, 80),
        cardNumber: String(c.card_number || "").slice(0, 20),
        year: n(c.year),
        cardLang: String(c.card_lang || "").slice(0, 5),
        number: last ? null : n(c.prize_number),
        value: n(c.value),
        last,
      };
    })
    .filter((c: { name: string }) => c.name);
  const st = raw?.settings || {};
  return Response.json({
    model,
    settings: { price_per_sp: n(st.price_per_sp), total_sp: n(st.total_sp), buyback: n(st.buyback), deal_sp: n(st.deal_sp), deal_price: n(st.deal_price) },
    cards,
  });
}
