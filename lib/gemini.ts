// Calls to Gemini that must answer in JSON matching a schema.
// Two models: regular Flash (better at finding things in photos) and Flash-Lite (far bigger free quota:
// 500 a day against 20). Each call says which it prefers; when that model's quota is used up, the call
// moves to the other one, and the used-up model is skipped for a while.
// GEMINI_LOCATE_MODEL / GEMINI_LITE_MODEL name the models outright when set.
import { parseJsonLoose, pickGeminiModel } from "./extract";

export type Part = { inlineData: { mimeType: string; data: string } } | { text: string };
export type Prefer = "full" | "lite";

/**
 * Which model checks card pictures (the most calls): Flash-Lite by default (cheapest, biggest quota);
 * GEMINI_PICTURE_MODEL=full on the server uses regular Flash (judges framing and prints more carefully).
 */
export const picturePrefer = (): Prefer => ((process.env.GEMINI_PICTURE_MODEL || "").toLowerCase() === "full" ? "full" : "lite");

const quotaHit = (e: unknown) => /429|RESOURCE_EXHAUSTED|quota/i.test(String((e as Error)?.message || e));
// Model → when it ran out. A day quota lasts until the reset, a minute one a minute: 15 minutes is a fair middle.
const g = globalThis as unknown as { __bbGeminiOut?: Map<string, number> };
const outOfQuota = () => (g.__bbGeminiOut ||= new Map());
const SKIP_MS = 15 * 60 * 1000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function modelsFor(ai: any, prefer: Prefer): Promise<string[]> {
  const full = process.env.GEMINI_LOCATE_MODEL || (await pickGeminiModel(ai, false).catch(() => ""));
  const lite = process.env.GEMINI_LITE_MODEL || (await pickGeminiModel(ai, true).catch(() => ""));
  const order = [...new Set((prefer === "lite" ? [lite, full] : [full, lite]).filter(Boolean))];
  const fresh = order.filter((m) => Date.now() - (outOfQuota().get(m) || 0) > SKIP_MS);
  return fresh.length ? fresh : order; // all used up lately: try anyway (the quota may have reset)
}

/** Run `call` on the preferred model, and on the other one when the first is out of quota. */
async function withFallback<T>(prefer: Prefer, call: (ai: unknown, model: string) => Promise<T>): Promise<T> {
  if (!process.env.GEMINI_API_KEY) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์");
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const models = await modelsFor(ai, prefer);
  if (!models.length) throw new Error("ไม่พบรุ่น Gemini Flash ที่ key นี้ใช้ได้");
  let last: unknown = null;
  for (const m of models) {
    try {
      return await call(ai, m);
    } catch (e) {
      last = e;
      const raw = (e as { raw?: unknown }).raw ?? e;
      if (!quotaHit(raw)) throw e;
      outOfQuota().set(m, Date.now());
      console.log(`[breakboard] ${m} out of quota, trying the other model`);
    }
  }
  throw last;
}

/** An error the shop can read, keeping Gemini's own error for the fallback to look at. */
function failed(e: unknown) {
  const err = new Error(whyFailed(e)) as Error & { raw?: unknown };
  err.raw = e;
  return err;
}

/**
 * opts.lowRes: Gemini looks at the pictures at medium resolution (about 256 tokens each instead of
 * over 1,000, so far cheaper).
 * Good enough to compare many candidates; not for reading small print.
 */
export async function geminiJson(
  parts: Part[],
  schema: object,
  tag: string,
  prefer: Prefer = "full",
  opts: { lowRes?: boolean } = {},
): Promise<{ model: string; data: unknown }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return withFallback(prefer, (ai: any, model) => jsonOn(ai, model, parts, schema, tag, opts.lowRes));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function jsonOn(ai: any, model: string, parts: Part[], schema: object, tag: string, lowRes?: boolean): Promise<{ model: string; data: unknown }> {
  const contents = [{ role: "user", parts }];
  const base = {
    responseMimeType: "application/json",
    responseJsonSchema: schema,
    temperature: 0,
    ...(lowRes ? { mediaResolution: "MEDIA_RESOLUTION_MEDIUM" } : {}),
  };
  // Boxes come out best with little thinking; older models don't take the setting.
  for (const level of ["LOW", "DEFAULT"]) {
    try {
      const t0 = Date.now();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await busyRetry(() =>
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
      if (level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e))) throw failed(e);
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
      const s = String(e);
      // A used-up day quota won't come back in seconds: let the caller switch models at once.
      if (i >= 2 || /per.?day|PerDay/i.test(s) || !/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|overloaded|rate/i.test(s)) throw e;
      await new Promise((r) => setTimeout(r, i ? 8000 : 3000));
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
export async function geminiStream(
  parts: Part[],
  schema: object,
  tag: string,
  onText: (all: string) => void,
  prefer: Prefer = "full",
): Promise<{ model: string; text: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return withFallback(prefer, (ai: any, model) => streamOn(ai, model, parts, schema, tag, onText));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function streamOn(ai: any, model: string, parts: Part[], schema: object, tag: string, onText: (all: string) => void): Promise<{ model: string; text: string }> {
  const contents = [{ role: "user", parts }];
  const base = { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0 };
  for (const level of ["LOW", "DEFAULT"]) {
    let text = "";
    try {
      const t0 = Date.now();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const stream: any = await busyRetry(() =>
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
      // Out of quota before anything came: the other model can take over (withFallback).
      if (text || level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e))) throw failed(e);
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
