// Let the AI look at candidate pictures from a web search, the way a person would, and say which
// one shows the SAME card as the shop's real slab (same artwork, set mark and card number), as a
// clean picture of the whole card. The crop of the shop's own slab photo is the reference, when there
// is one. Admin only (all of /api/card-db/ is).
import { geminiJson, imagePart, picturePrefer, type Part } from "@/lib/gemini";
import { safeFetchImage } from "@/lib/safe-fetch";

export const maxDuration = 60;

const SCHEMA = {
  type: "object",
  properties: {
    ranking: {
      type: "array",
      items: {
        type: "object",
        properties: {
          candidate: { type: "number" },
          same_card: { type: "boolean" },
          full_card: { type: "boolean" },
          clean: { type: "boolean" },
          score: { type: "number" },
          why: { type: "string" },
        },
        required: ["candidate", "same_card", "full_card", "clean", "score"],
      },
    },
  },
  required: ["ranking"],
};

// url: the picture that would be saved (judged when small enough); thumb: the search's preview.
type Cand = { url: string; thumb?: string; title?: string; source?: string };

export async function POST(req: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await req.json().catch(() => null);
  const name = String(body?.name || "").slice(0, 160);
  const ref = body?.reference ? imagePart(body.reference) : null;
  const cands: Cand[] = (Array.isArray(body?.candidates) ? body.candidates : []).slice(0, 14).map((c: Cand) => ({
    url: String(c?.url || ""),
    thumb: String(c?.thumb || ""),
    title: String(c?.title || "").slice(0, 120),
    source: String(c?.source || "").slice(0, 60),
  }));
  if (!name || !cands.length) return Response.json({ error: "ไม่มีรูปให้ตรวจ" }, { status: 400 });

  const get = async (u: string) => {
    if (!u) return null;
    const r = await safeFetchImage(u, 9000);
    const type = r.ok ? r.type.split(";")[0].trim() : "";
    if (!r.ok || r.buf.byteLength > 2_500_000 || !/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(type)) return null;
    return { inlineData: { mimeType: type, data: Buffer.from(r.buf).toString("base64") } } as Part;
  };
  // The picture that would be saved, at its normal size: the AI needs the details (set mark, number,
  // era) to tell prints apart; the search preview only when the full picture can't be fetched.
  const imgs = await Promise.all(cands.map(async (c) => (await get(c.url)) || (await get(c.thumb || ""))));
  const parts: Part[] = [];
  if (ref)
    parts.push(
      {
        text: "REFERENCE: the shop's real card, cut automatically from a photo of its PSA slab. The cut can be poor: rotated, blurry, glare, only part of the card, or even the wrong spot. Use it only for what it clearly shows; where it is unclear, decide from the card details given below (name, set, number, year, language) instead, and never reject a picture just because the reference is unclear.",
      },
      ref,
    );
  const shown: number[] = [];
  imgs.forEach((p, i) => {
    if (!p) return;
    shown.push(i);
    parts.push({ text: `Candidate ${i} (from ${cands[i].source}: ${cands[i].title}):` }, p);
  });
  if (!shown.length) return Response.json({ ranking: [] });
  parts.push({
    text: `The shop needs a clean picture of this exact card for a poster: "${name}".
For every candidate, judge:
- "same_card": true only if it is the SAME printing as the card described above${ref ? " (and the REFERENCE, where it is clear)" : ""}: same Pokémon and artwork, same set mark/symbol, same card number and language. The candidate's title and file name help (e.g. a Bulbapedia file "CharizardSPromo143.jpg" is card 143/S-P). A different artwork, a reprint with a different number or set, or a different variant (e.g. non-holo vs holo, regular vs full art) is NOT the same card. A print in another language is not the same card either, but the language given above was read from a label and may be wrong: go by the REFERENCE's language when it is clear, and don't reject on language alone otherwise.
- "full_card": true only if the picture shows the whole card face, straight on, filling most of the picture: a scan or a clean flat photo. False for a slab photo with the label, a card on a table or in a hand, several cards, a cropped card, or a tiny/blurry picture.
- "clean": true only if the card's artwork and text are fully visible with nothing over them. False when the shop put anything on the card: a "SOLD OUT" / 売り切れ / 品切れ / 在庫なし / 完売 banner or stamp, a whited-out, greyed-out or faded card, a "NO IMAGE" / "画像準備中" placeholder, a big watermark or logo across the card, price tags or text boxes over the art.
- "score": 0-100, how good it is as the poster picture (same_card, full_card and clean matter most; then sharpness).
- "why": a few words.
Return every candidate number you were shown, best first.`,
  });
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await geminiJson(parts, SCHEMA, "pick-picture", picturePrefer());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ranking = (Array.isArray((data as any)?.ranking) ? (data as any).ranking : [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((r: any) => Number.isInteger(r?.candidate) && shown.includes(r.candidate))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((r: any) => ({
        candidate: r.candidate as number,
        sameCard: !!r.same_card,
        // A covered or faded card is no use on a poster even if it is the right one.
        fullCard: !!r.full_card && r.clean !== false,
        clean: r.clean !== false,
        score: Math.max(0, Math.min(100, Number(r.score) || 0)),
        why: String(r.why || "").slice(0, 120),
      }))
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score);
    return Response.json({ ranking, checked: shown.length });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
