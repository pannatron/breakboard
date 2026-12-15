// Find every slab (or raw card) in ONE photo of the shop's real cards and say which prize each one is.
// Gemini Flash returns a box per card (0-1000 scale) and reads the grading label to match it to a prize;
// the shop's own words ("top row left to right is No.1-5") win over guesses. The shop checks the boxes
// in the crop tool before anything is saved. Admin only (all of /api/card-db/ is).
import { geminiJson, imagePart } from "@/lib/gemini";
import { toBox } from "@/lib/box";

export const maxDuration = 60;

type PrizeIn = { key: string; label: string; name: string };

const SCHEMA = {
  type: "object",
  properties: {
    cards: {
      type: "array",
      items: {
        type: "object",
        properties: {
          box_2d: { type: "array", items: { type: "number" }, description: "[ymin, xmin, ymax, xmax], 0-1000" },
          label_text: { type: "string" },
          prize: { type: ["string", "null"] },
          sure: { type: "boolean" },
        },
        required: ["box_2d", "label_text", "prize", "sure"],
      },
    },
  },
  required: ["cards"],
};

function prompt(prizes: PrizeIn[], hint: string) {
  return `This photo shows real trading cards of a Pokémon card shop, usually graded slabs (PSA / BGS / CGC) laid out in rows, sometimes raw cards.

1. Find EVERY slab or card in the photo. For each one give "box_2d" = [ymin, xmin, ymax, xmax] on a 0-1000 scale of the image, covering the WHOLE slab (grading label + card window), tight to the plastic edge.
2. "label_text": what the grading label says (card name, year, set, number), as printed. Empty if unreadable.
3. "prize": which prize below this card is, by its key. Match using, in this order:
   a. The shop's note below, if it says which position is which number (it always wins).
   b. The label text: card name, year and card number against the prize names.
   c. The artwork (Pokémon, style) against the prize names.
   Each prize key is used at most once. null when no prize fits.
4. "sure": true only when the label clearly matches the prize (or the shop's note says so).
List cards in reading order: top row left to right, then the next row.

Prizes (key: label · name):
${prizes.map((p) => `${p.key}: ${p.label} · ${p.name}`).join("\n")}

Shop's note: ${hint.trim() || "(none)"}`;
}

export async function POST(req: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await req.json().catch(() => null);
  const img = imagePart(body?.image);
  if (!img) return Response.json({ error: "รูปไม่ถูกต้องหรือใหญ่เกินไป" }, { status: 400 });
  const prizes: PrizeIn[] = (Array.isArray(body.prizes) ? body.prizes : [])
    .slice(0, 120)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => ({ key: String(p.key).slice(0, 12), label: String(p.label).slice(0, 20), name: String(p.name).slice(0, 120) }));
  const hint = String(body.hint || "").slice(0, 600);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let raw: any, model: string;
  try {
    ({ model, data: raw } = await geminiJson([img, { text: prompt(prizes, hint) }], SCHEMA, "locate"));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
  const keys = new Set(prizes.map((p) => p.key));
  const used = new Set<string>();
  const cards = (Array.isArray(raw?.cards) ? raw.cards : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((c: any) => {
      const b = toBox(c.box_2d);
      if (!b) return null;
      let prize = c.prize == null ? null : String(c.prize);
      if (prize && (!keys.has(prize) || used.has(prize))) prize = null;
      if (prize) used.add(prize);
      return { box: b, label: String(c.label_text || "").slice(0, 160), prize, sure: !!c.sure && !!prize };
    })
    .filter(Boolean);
  return Response.json({ model, cards });
}
