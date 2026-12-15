// Find every slab (or raw card) in ONE photo of the shop's real cards and say which prize each one is.
// Gemini Flash returns a box per card (0-1000 scale) and reads the grading label to match it to a prize;
// the shop's own words ("top row left to right is No.1-5") win over guesses. The shop checks the boxes
// in the crop tool before anything is saved. Admin only (all of /api/card-db/ is).
import { aiProvider, parseJsonLoose, pickGeminiModel } from "@/lib/extract";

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
  if (aiProvider() !== "gemini" || !process.env.GEMINI_API_KEY)
    return Response.json({ error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body: any = await req.json().catch(() => null);
  const m = String(body?.image || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return Response.json({ error: "รูปไม่ถูกต้อง" }, { status: 400 });
  if (m[2].length > 8_000_000) return Response.json({ error: "รูปใหญ่เกินไป" }, { status: 413 });
  const prizes: PrizeIn[] = (Array.isArray(body.prizes) ? body.prizes : [])
    .slice(0, 120)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => ({ key: String(p.key).slice(0, 12), label: String(p.label).slice(0, 20), name: String(p.name).slice(0, 120) }));
  const hint = String(body.hint || "").slice(0, 600);

  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const model = process.env.GEMINI_LOCATE_MODEL || (await pickGeminiModel(ai, false));
  const contents = [{ role: "user", parts: [{ inlineData: { mimeType: m[1], data: m[2] } }, { text: prompt(prizes, hint) }] }];
  const base = { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0 };
  let res;
  // Boxes come out best with little thinking; older models don't take the setting.
  for (const level of ["LOW", "DEFAULT"]) {
    try {
      const t0 = Date.now();
      res = await ai.models.generateContent({
        model,
        contents,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        config: level === "DEFAULT" ? base : { ...base, thinkingConfig: { thinkingLevel: level as any } },
      });
      console.log(`[breakboard] locate ${model} thinking=${level} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      break;
    } catch (e) {
      console.log(`[breakboard] locate ${model} thinking=${level} failed: ${String(e).slice(0, 160)}`);
      if (level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e)))
        return Response.json({ error: "AI หาการ์ดไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 502 });
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let raw: any;
  try {
    raw = parseJsonLoose(res?.text || "");
  } catch {
    return Response.json({ error: "AI ตอบกลับมาอ่านไม่ได้ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
  const keys = new Set(prizes.map((p) => p.key));
  const used = new Set<string>();
  const cards = (Array.isArray(raw?.cards) ? raw.cards : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((c: any) => {
      const b = (Array.isArray(c.box_2d) ? c.box_2d : []).map(Number);
      if (b.length !== 4 || b.some((v: number) => !Number.isFinite(v))) return null;
      const [y0, x0, y1, x1] = b.map((v: number) => Math.max(0, Math.min(1000, v)));
      if (y1 - y0 < 15 || x1 - x0 < 10) return null;
      let prize = c.prize == null ? null : String(c.prize);
      if (prize && (!keys.has(prize) || used.has(prize))) prize = null;
      if (prize) used.add(prize);
      return { box: [y0, x0, y1, x1], label: String(c.label_text || "").slice(0, 160), prize, sure: !!c.sure && !!prize };
    })
    .filter(Boolean);
  return Response.json({ model, cards });
}
