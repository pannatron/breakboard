// Last check before a picture from the web goes on a poster: look at exactly the picture that
// will be used (after trimming) and say whether anything covers the card (e.g. a shop's
// "SOLD OUT" stamp) and whether it is a clean upright picture of the whole card (not a photo of
// it on a table). One picture per call, so the AI looks at it closely. Admin only (all of /api/card-db/ is).
import { geminiJson, imagePart } from "@/lib/gemini";

export const maxDuration = 60;

const SCHEMA = {
  type: "object",
  properties: {
    sold_out: { type: "boolean" },
    covered: { type: "boolean" },
    framed: { type: "boolean" },
    same: { type: "boolean" },
    why: { type: "string" },
  },
  required: ["sold_out", "covered", "framed", "same"],
};

export async function POST(req: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await req.json().catch(() => null);
  const img = imagePart(body?.image);
  if (!img) return Response.json({ error: "ไม่มีรูปให้ตรวจ" }, { status: 400 });
  const name = String(body?.name || "").slice(0, 300);
  try {
    const { data } = await geminiJson(
      [
        img,
        {
          text: `This picture of a trading card${name ? ` ("${name}")` : ""} will be printed on a shop poster. Look over the WHOLE picture carefully, including the edges and over the artwork.
- "sold_out": true if there is ANY sold-out mark anywhere: the words SOLD OUT, SOLDOUT, SOLD, 売り切れ, 売切, 品切れ, 在庫なし, 在庫切れ, 完売, 販売終了, in any font, colour, angle or size, as a stamp, banner, ribbon or text, even if it is small, semi-transparent or only partly visible.
- "covered": true if anything else that is not part of the printed card covers it: a big watermark or shop logo across the card, a price tag or text box over the art, a "NO IMAGE" / 画像準備中 placeholder, or the whole card whited-out, greyed-out or faded.
- "framed": true only if the picture shows just this one card, upright (portrait), straight-on, filling the picture edge to edge (a thin plain margin is fine). False if the card is tilted, turned sideways or upside down, photographed at an angle, lying on a table, cloth, wood or mat, held in a hand, inside a slab or sleeve with a label, next to other cards, or with any room, table or other background around it.
- "same": is this the card described above, the same printing? Compare what you can read: the Pokémon and variant, the card number printed at the bottom, the set symbol or promo mark, the era and card frame style (e.g. a 2002 e-Card or 1999 vintage card vs a modern full-art or illustration rare), and the language. False when the Pokémon, artwork, number, set or era clearly differs. The language given may be wrong: a different language alone, with everything else matching, is still true. When something can't be read, decide from the rest.
- "why": a few words.`
        },
      ],
      SCHEMA,
      "check-clean",
      // The deciding look (one picture per card): always regular Flash, the shop prefers accuracy here.
      "full",
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = data as any;
    const framed = d?.framed !== false;
    const same = d?.same !== false;
    const clean = d?.sold_out === false && d?.covered === false && framed && same;
    return Response.json({ clean, soldOut: !!d?.sold_out, framed, same, why: String(d?.why || "").slice(0, 120) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
