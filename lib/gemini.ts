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
      const res = await busyRetry(() =>
        ai.models.generateContent({
          model,
          contents,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          config: level === "DEFAULT" ? base : { ...base, thinkingConfig: { thinkingLevel: level as any } },
        }),
      );
      console.log(`[breakboard] ${tag} ${model} thinking=${level} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      try {
        return { model, data: parseJsonLoose(res.text || "") };
      } catch {
        throw new Error("AI ตอบกลับมาอ่านไม่ได้ ลองใหม่อีกครั้ง");
      }
    } catch (e) {
      console.log(`[breakboard] ${tag} ${model} thinking=${level} failed: ${String(e).slice(0, 160)}`);
      if (String(e).includes("AI ตอบกลับ")) throw e;
      if (level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e))) throw new Error(whyFailed(e));
    }
  }
  throw new Error("AI ทำงานไม่สำเร็จ");
}

/** A message the shop can act on, from Gemini's error (quota, busy, key…), instead of a bare "failed". */
export function whyFailed(e: unknown): string {
  const s = String((e as Error)?.message || e);
  if (/429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(s))
    return /per.?day|daily|PerDay/i.test(s)
      ? "AI ทำงานไม่สำเร็จ: โควต้า Gemini ของวันนี้เต็มแล้ว (key ฟรีมีจำกัดต่อวัน) รอพรุ่งนี้ หรือเปิดการชำระเงินที่ Google AI Studio"
      : "AI ทำงานไม่สำเร็จ: เรียก Gemini ถี่เกินโควต้า รอสัก 1 นาทีแล้วลองใหม่ (ถ้าเป็นบ่อย โควต้าวันนี้อาจใกล้เต็ม)";
  if (/503|UNAVAILABLE|overloaded/i.test(s)) return "AI ทำงานไม่สำเร็จ: Gemini ของ Google ไม่ว่างชั่วคราว ลองใหม่ในอีกสักครู่";
  if (/API key|API_KEY|PERMISSION_DENIED|401|403/i.test(s)) return "AI ทำงานไม่สำเร็จ: GEMINI_API_KEY ใช้ไม่ได้ (หมดอายุหรือถูกปิด) ตรวจที่ Render";
  if (/too large|payload|size|413|exceeds/i.test(s)) return "AI ทำงานไม่สำเร็จ: ไฟล์รูปรวมกันใหญ่เกินไป ลองลดจำนวนรูปหรือใช้รูปเล็กลง";
  if (/timeout|timed out|ETIMEDOUT|deadline/i.test(s)) return "AI ทำงานไม่สำเร็จ: Gemini ตอบช้าเกินเวลา ลองใหม่อีกครั้ง";
  return `AI ทำงานไม่สำเร็จ ลองใหม่อีกครั้ง (${s.replace(/\s+/g, " ").slice(0, 120)})`;
}

/**
 * Gemini says "too many requests" or "busy" when several cards are checked at once: wait and try again
 * (twice) instead of failing the card.
 */
async function busyRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (e) {
      if (i >= 2 || !/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|overloaded|rate/i.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, i ? 5000 : 2000));
    }
  }
}

/** "data:image/jpeg;base64,..." → an inline image part, or null when it isn't a picture. */
export function imagePart(dataUrl: unknown): Part | null {
  const m = String(dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[2].length > 8_000_000) return null;
  return { inlineData: { mimeType: m[1], data: m[2] } };
}

/** "data:application/pdf;base64,..." (or a picture of a list) → an inline part for Gemini. */
export function docPart(dataUrl: unknown): Part | null {
  const m = String(dataUrl || "").match(/^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[2].length > 10_000_000) return null;
  return { inlineData: { mimeType: m[1], data: m[2] } };
}

/**
 * Like geminiJson, but hands back the text as it is written, so the page can show
 * each card the moment the AI has finished it.
 */
export async function geminiStream(parts: Part[], schema: object, tag: string, onText: (all: string) => void): Promise<{ model: string; text: string }> {
  if (!process.env.GEMINI_API_KEY) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์");
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const model = process.env.GEMINI_LOCATE_MODEL || (await pickGeminiModel(ai, false));
  const contents = [{ role: "user", parts }];
  const base = { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0 };
  for (const level of ["LOW", "DEFAULT"]) {
    let text = "";
    try {
      const t0 = Date.now();
      const stream = await busyRetry(() =>
        ai.models.generateContentStream({
          model,
          contents,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          config: level === "DEFAULT" ? base : { ...base, thinkingConfig: { thinkingLevel: level as any } },
        }),
      );
      for await (const chunk of stream) {
        text += chunk.text || "";
        onText(text);
      }
      console.log(`[breakboard] ${tag} ${model} thinking=${level} stream ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      return { model, text };
    } catch (e) {
      console.log(`[breakboard] ${tag} ${model} thinking=${level} failed: ${String(e).slice(0, 160)}`);
      // Only retry when nothing came back yet (the setting wasn't accepted).
      if (text || level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e))) throw new Error(whyFailed(e));
    }
  }
  throw new Error("AI ทำงานไม่สำเร็จ");
}

/** End index of the JSON object or array starting at text[i] ("{" or "["), or -1 if it isn't complete yet. */
function closeOf(text: string, i: number) {
  let depth = 0;
  let str = false;
  for (let k = i; k < text.length; k++) {
    const c = text[k];
    if (str) {
      if (c === "\\") k++;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      depth--;
      if (depth === 0) return k;
    }
  }
  return -1;
}

/** From half-written JSON: the finished object under `key`, and every finished item of the array under `listKey`. */
export function partialJson(text: string, key: string, listKey: string): { obj: unknown; items: unknown[] } {
  let obj: unknown = null;
  const ki = text.indexOf(`"${key}"`);
  if (ki >= 0) {
    const s = text.indexOf("{", ki);
    const e = s >= 0 ? closeOf(text, s) : -1;
    if (e > 0)
      try {
        obj = JSON.parse(text.slice(s, e + 1));
      } catch {}
  }
  const items: unknown[] = [];
  const li = text.indexOf(`"${listKey}"`);
  let i = li >= 0 ? text.indexOf("[", li) + 1 : 0;
  if (li >= 0 && i > 0) {
    for (;;) {
      while (i < text.length && /[\s,]/.test(text[i])) i++;
      if (text[i] !== "{") break;
      const e = closeOf(text, i);
      if (e < 0) break;
      try {
        items.push(JSON.parse(text.slice(i, e + 1)));
      } catch {
        break;
      }
      i = e + 1;
    }
  }
  return { obj, items };
}
