// One call to Gemini that must answer in JSON matching a schema. Uses regular Flash
// (better than Flash-Lite at finding things in photos) unless GEMINI_LOCATE_MODEL names another.
import { parseJsonLoose, pickGeminiModel } from "./extract";

export type Part = { inlineData: { mimeType: string; data: string } } | { text: string };

export async function geminiJson(parts: Part[], schema: object, tag: string): Promise<{ model: string; data: unknown }> {
  if (!process.env.GEMINI_API_KEY) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์");
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const model = process.env.GEMINI_LOCATE_MODEL || (await pickGeminiModel(ai, false));
  const contents = [{ role: "user", parts }];
  const base = { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0 };
  // Boxes come out best with little thinking; older models don't take the setting.
  for (const level of ["LOW", "DEFAULT"]) {
    try {
      const t0 = Date.now();
      const res = await ai.models.generateContent({
        model,
        contents,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        config: level === "DEFAULT" ? base : { ...base, thinkingConfig: { thinkingLevel: level as any } },
      });
      console.log(`[breakboard] ${tag} ${model} thinking=${level} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      try {
        return { model, data: parseJsonLoose(res.text || "") };
      } catch {
        throw new Error("AI ตอบกลับมาอ่านไม่ได้ ลองใหม่อีกครั้ง");
      }
    } catch (e) {
      console.log(`[breakboard] ${tag} ${model} thinking=${level} failed: ${String(e).slice(0, 160)}`);
      if (String(e).includes("AI ตอบกลับ")) throw e;
      if (level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e))) throw new Error("AI ทำงานไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }
  throw new Error("AI ทำงานไม่สำเร็จ");
}

/** "data:image/jpeg;base64,..." → an inline image part, or null when it isn't a picture. */
export function imagePart(dataUrl: unknown): Part | null {
  const m = String(dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[2].length > 8_000_000) return null;
  return { inlineData: { mimeType: m[1], data: m[2] } };
}
