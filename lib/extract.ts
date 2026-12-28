// Turn a poster image or a spreadsheet into a board draft the user reviews before saving.
import type { BoardInput } from "./data";

export type BoardDraft = Omit<BoardInput, "source"> & { warnings: string[] };

const PROMPT = `You read promotional posters for Thai trading-card "mystery pack / break" boards (ร้านจุ่มการ์ด).
Return ONLY JSON with this shape:
{
  "name": string,                 // short board title, e.g. "POKEMON 15 HITS PSA 10"
  "price_per_sp": number,         // price per SP / slot in THB
  "total_sp": number,             // total SP on the board ("ONLY 100 SP")
  "buyback_amount": number,       // "BUY BACK" amount for non-winning slots, 0 if none
  "promos": [{"sp": number, "price": number, "label": string}],  // bundle deals: the price of ALL those SP together, e.g. 3 SP DEAL 43,500 (use the discounted price, not the struck-through one)
  "early_sp": number,             // opening promo: a cheaper price PER SP for only the first N SP, e.g. "PROMO 10 SP ONLY 33,900" -> early_sp 10, 0 if none
  "early_price": number,          // that per-SP opening price, e.g. 33900 (NOT a bundle price), 0 if none
  "prizes": [{"poster_number": number|null, "list_number": number|null, "name": string, "value": number, "is_last_one": boolean}],
  "notes": string                 // other rules on the poster, e.g. "Guaranteed PSA 10"
}
Rules for prizes:
- "poster_number": the winning number printed as a label on the card ON THE POSTER ("No. 7", "# 007", "NO.007"). null when there is no poster or no label.
- "list_number": the number of that card's row in a CARD LIST / TABLE file (its "No.", "ลำดับ", "#" or "เลข" column). null when no file is a list. Never copy one into the other: the shop chooses which to use.
- "name": the Pokémon/card name in English if you can identify it (keep set codes or variants like "LV.X SP", "VMAX", "SAR"), else the text on the card.
- "value": the price in the starburst/badge next to the card, as a number. Use 0 when no price is shown.
- The card marked "LAST ONE" has "poster_number": null and "is_last_one": true.
- Include every prize card, big and small. Do not invent cards.
Numbers must be plain integers without commas.`;

const MULTI_PROMPT = `
You are given SEVERAL images of the SAME board. Typically one is the promotional poster and another is a card list / price table (often a phone screenshot of a spreadsheet or doc). Combine them into ONE board:
- Return both numbers for each card: "poster_number" from the label on the poster and "list_number" from the matching table row.
- Match each table row to a poster card: first by price (a price on the poster badge equals the table price), then by card name / Pokémon in the artwork, then by order (both are usually sorted from most to least valuable).
- Prefer the table's card name (it is easier to read) and the table's price, especially for cards whose price is not printed on the poster.
- Ignore quantity columns such as "total" / "จำนวน" when they are 1.
- Board settings (price per SP, total SP, deals, buyback, LAST ONE) come from the poster.
- Output each prize card once.`;

const LIST_PROMPT = `
If a file is the shop's own CARD LIST (a PDF, or a picture of a table), e.g. "LIST CARD GAME POKEMON" with columns No. / Code / Card List / Total / Price / Status / Remark:
- Its "No." (or "ลำดับ", "#") column goes in "list_number". "Code" (P359) is the shop's stock code, not a number to return, and a card number inside the name (#013) is not one either.
- Each row for a single card is one prize: "name" is the Card List text exactly as written (keep the year, the card number such as #013, and Thai words), "value" is its Price.
- A row whose Remark says LAST ONE is the LAST ONE prize: "is_last_one": true.
- A row for the many non-winning cards (e.g. "PSA10 (เกลือ)", quantity 83) is NOT a prize. Leave it out of "prizes" and return its quantity as "filler_qty" and its Price as "filler_total".
- Ignore the Total row. The settings are usually written below the table: "MYSTERY PACK 100 SP" -> total_sp 100, "1 SP / 34,900" -> price_per_sp, "3 SP / 100,000" -> promos, "Buy Back -1,000" -> buyback_amount 1000 (always positive).
- "name" of the board: a short title from the heading, e.g. "Pokemon Oripa 29/12/2026".`;

const JSON_SCHEMA = {
  type: "object",
  properties: {
    filler_qty: { type: "number" },
    filler_total: { type: "number" },
    name: { type: "string" },
    price_per_sp: { type: "number" },
    total_sp: { type: "number" },
    buyback_amount: { type: "number" },
    early_sp: { type: "number" },
    early_price: { type: "number" },
    promos: {
      type: "array",
      items: {
        type: "object",
        properties: { sp: { type: "number" }, price: { type: "number" }, label: { type: "string" } },
        required: ["sp", "price"],
      },
    },
    prizes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          poster_number: { type: ["number", "null"] },
          list_number: { type: ["number", "null"] },
          name: { type: "string" },
          value: { type: "number" },
          is_last_one: { type: "boolean" },
        },
        required: ["name", "value", "is_last_one"],
      },
    },
    notes: { type: "string" },
  },
  required: ["name", "price_per_sp", "total_sp", "prizes"],
};

export function aiProvider(): "gemini" | "anthropic" | null {
  const pref = (process.env.AI_PROVIDER || "").toLowerCase();
  if (pref === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (pref === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

export function parseJsonLoose(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("AI ตอบกลับมาไม่ใช่ JSON");
  }
}

let geminiModelCache: string | null = null;
const fullFlashCache: { name: string | null } = { name: null };

/** Newest stable Flash model that supports generateContent for this API key.
 * preferLite=false asks for regular Flash (better at finding where things are in a photo). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
/** Flash-Lite asked for by name (picture checks: the bigger free quota). */
const liteFlashCache: { name: string | null } = { name: null };

export async function pickGeminiModel(ai: any, preferLiteArg?: boolean): Promise<string> {
  if (preferLiteArg === false) {
    if (fullFlashCache.name) return fullFlashCache.name;
  } else if (preferLiteArg === true) {
    if (liteFlashCache.name) return liteFlashCache.name;
  } else if (geminiModelCache) return geminiModelCache;
  const names: string[] = [];
  const pager = await ai.models.list();
  for await (const m of pager) {
    const actions: string[] = m.supportedActions || [];
    if (m.name && actions.includes("generateContent")) names.push(String(m.name).replace(/^models\//, ""));
  }
  const ver = (n: string) => Number((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const flash = names.filter((n) => /flash/.test(n) && !/image|tts|audio|live|embedding/.test(n));
  const stable = flash.filter((n) => !/preview|exp/.test(n));
  // Flash-Lite answers much faster and reads poster numbers fine; GEMINI_PREFER=full picks regular Flash.
  const preferLite = preferLiteArg ?? (process.env.GEMINI_PREFER || "lite") !== "full";
  const lite = (n: string) => Number(/lite/.test(n) !== preferLite);
  const pool = (stable.length ? stable : flash).sort((a, b) => lite(a) - lite(b) || ver(b) - ver(a));
  if (!pool.length) throw new Error("ไม่พบรุ่น Gemini Flash ที่ key นี้ใช้ได้ ลองตั้ง GEMINI_MODEL ในไฟล์ .env เอง");
  if (preferLiteArg === false) return (fullFlashCache.name = pool[0]);
  if (preferLiteArg === true) return (liteFlashCache.name = pool[0]);
  geminiModelCache = pool[0];
  console.log("[breakboard] Gemini model:", geminiModelCache);
  return geminiModelCache;
}

export async function extractFromImage(bytes: Buffer, mimeType: string): Promise<BoardDraft> {
  return extractFromImages([{ bytes, mimeType }]);
}

export async function extractFromImages(images: { bytes: Buffer; mimeType: string }[]): Promise<BoardDraft> {
  const provider = aiProvider();
  if (!provider) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY หรือ ANTHROPIC_API_KEY ในไฟล์ .env");
  const imgs = images.map((i) => ({ mimeType: i.mimeType, data: i.bytes.toString("base64") }));
  const prompt = PROMPT + (imgs.length > 1 ? MULTI_PROMPT : "") + LIST_PROMPT;
  let raw: unknown;
  if (provider === "gemini") {
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    // Reading numbers off a poster needs little reasoning: ask for the lowest thinking level the model accepts.
    const levels = (process.env.GEMINI_THINKING || "MINIMAL,LOW").toUpperCase().split(",");
    const call = async (model: string) => {
      const base = { responseMimeType: "application/json", responseJsonSchema: JSON_SCHEMA, temperature: 0 };
      const contents = [{ role: "user", parts: [...imgs.map((i) => ({ inlineData: i })), { text: prompt }] }];
      for (const level of [...levels, "DEFAULT"]) {
        const t0 = Date.now();
        try {
          const r = await ai.models.generateContent({
            model,
            contents,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            config: level === "DEFAULT" ? base : { ...base, thinkingConfig: { thinkingLevel: level as any } },
          });
          console.log(`[breakboard] ${model} thinking=${level} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
          return r;
        } catch (e) {
          console.log(`[breakboard] ${model} thinking=${level} failed: ${String(e).slice(0, 160)}`);
          if (level === "DEFAULT" || !/thinking|INVALID_ARGUMENT|400/i.test(String(e))) throw e;
        }
      }
      throw new Error("unreachable");
    };
    const wanted = process.env.GEMINI_MODEL && process.env.GEMINI_MODEL !== "gemini-flash-latest" ? process.env.GEMINI_MODEL : null;
    let res;
    try {
      res = await call(wanted || (await pickGeminiModel(ai)));
    } catch (e) {
      // Configured model renamed or retired: fall back to a Flash model this key can use.
      if (!/NOT_FOUND|not found/i.test(String(e))) throw e;
      geminiModelCache = null;
      res = await call(await pickGeminiModel(ai));
    }
    raw = parseJsonLoose(res.text || "");
  } else {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
    const res = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 4000,
      messages: [
        {
          role: "user",
          content: [
            ...imgs.map((i) =>
              i.mimeType === "application/pdf"
                ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: i.data } }
                : {
                    type: "image" as const,
                    source: { type: "base64" as const, media_type: i.mimeType as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: i.data },
                  }
            ),
            { type: "text" as const, text: prompt },
          ],
        },
      ],
    });
    const text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
    raw = parseJsonLoose(text);
  }
  return sanitizeDraft(raw);
}

const num = (v: unknown): number => {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

const posNum = (v: unknown): number | null => (v == null || v === "" || num(v) < 1 ? null : Math.round(num(v)));

export function sanitizeDraft(raw: unknown): BoardDraft {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (raw || {}) as any;
  const warnings: string[] = [];
  const total = num(r.total_sp) || 100;
  const prizes = (Array.isArray(r.prizes) ? r.prizes : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => ({
      // The poster's label is the winning number; a list's "No." is only offered as a choice.
      number: p.is_last_one ? null : posNum(p.number ?? p.poster_number),
      poster_number: p.is_last_one ? null : posNum(p.poster_number),
      list_number: p.is_last_one ? null : posNum(p.list_number),
      name: String(p.name || "").trim() || "ไม่ทราบชื่อ",
      value: num(p.value),
      is_last_one: Boolean(p.is_last_one),
    }));
  // A board may have several LAST ONE prizes (all go to whoever buys the final SP).
  const noValue = prizes.filter((p: BoardDraft["prizes"][number]) => !p.value);
  if (noValue.length) warnings.push(`มีการ์ด ${noValue.length} ใบที่ยังไม่มีมูลค่า กรุณาใส่เองเพื่อให้ประเมินความเสี่ยงได้แม่น`);
  const promos = (Array.isArray(r.promos) ? r.promos : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => ({ sp: num(p.sp), price: num(p.price), label: p.label ? String(p.label) : `${num(p.sp)} SP DEAL` }))
    .filter((p: { sp: number; price: number }) => p.sp > 1 && p.price > 0);
  if (!num(r.price_per_sp)) warnings.push("ไม่พบราคาต่อ SP");
  // A "deal" priced like one SP (e.g. "PROMO 10 SP ONLY 33,900") is a per-SP opening price, not a bundle.
  let earlySp = num(r.early_sp), earlyPrice = num(r.early_price);
  const pp = num(r.price_per_sp);
  for (let i = promos.length - 1; i >= 0; i--) {
    const p = promos[i];
    if (pp && p.price < p.sp * pp * 0.5) {
      if (!earlySp && p.price < pp) {
        earlySp = p.sp;
        earlyPrice = p.price;
      }
      promos.splice(i, 1);
      warnings.push(`"${p.label}" ${p.price.toLocaleString()} อ่านเป็นโปรเปิดกระดาน ${p.sp} SP แรก ราคา ${p.price.toLocaleString()}/SP กรุณาตรวจสอบ`);
    }
  }
  return {
    name: String(r.name || "กระดานใหม่").trim(),
    price_per_sp: num(r.price_per_sp),
    total_sp: total,
    slots_per_row: num(r.slots_per_row) || 10,
    buyback_amount: Math.abs(num(r.buyback_amount)),
    sellback_pct: num(r.sellback_pct) || 70,
    base_card_cost: num(r.base_card_cost) || (num(r.filler_qty) > 1 ? Math.round(num(r.filler_total) / num(r.filler_qty)) : 0),
    promos,
    ...(earlySp && earlyPrice && earlyPrice < pp ? { early_sp: earlySp, early_price: earlyPrice } : {}),
    notes: r.notes ? String(r.notes) : null,
    prizes,
    warnings,
  };
}

/* ---------------- Tables (CSV / XLSX) ---------------- */

const KEY_ALIASES: Record<string, string[]> = {
  name: ["name", "board", "ชื่อกระดาน", "กระดาน", "ชื่อบอร์ด"],
  price_per_sp: ["price_per_sp", "price", "price per sp", "ราคา", "ราคาต่อsp", "ราคาต่อ sp", "ราคา/sp"],
  total_sp: ["total_sp", "total", "sp", "จำนวนsp", "จำนวน sp", "จำนวนช่อง"],
  buyback_amount: ["buyback", "buyback_amount", "buy back", "บายแบค", "ซื้อคืน"],
  sellback_pct: ["sellback_pct", "sellback", "ขายคืน", "ขายคืน%", "รับซื้อคืน%", "รับซื้อคืน"],
  base_card_cost: ["base_card_cost", "card_cost", "ต้นทุนการ์ด", "ต้นทุน"],
  promo: ["promo", "promos", "โปร", "โปรโมชั่น", "deal"],
  notes: ["notes", "note", "หมายเหตุ"],
};
const COL_ALIASES = {
  number: ["number", "no", "no.", "เลข", "หมายเลข", "เลขรางวัล", "#"],
  name: ["name", "card", "prize", "การ์ด", "ชื่อการ์ด", "รางวัล", "ชื่อ"],
  value: ["value", "price", "มูลค่า", "ราคา", "ราคาการ์ด"],
  last: ["last_one", "last one", "last", "ลาสวัน", "รางวัลสุดท้าย"],
};
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
const matchKey = (s: string, list: string[]) => list.some((a) => norm(a) === s || norm(a).replace(/\s/g, "") === s.replace(/\s/g, ""));
const truthy = (s: unknown) => ["1", "y", "yes", "true", "x", "✓", "ใช่", "last", "last one"].includes(norm(s));

export function draftFromRows(rows: unknown[][]): BoardDraft {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any = { promos: [], prizes: [] };
  let header: { number: number; name: number; value: number; last: number } | null = null;
  for (const row of rows) {
    const cells = row.map((c) => (c == null ? "" : String(c).trim()));
    if (cells.every((c) => !c)) continue;
    const first = norm(cells[0]);
    // Header row for the prize table?
    const idx = (list: string[]) => cells.findIndex((c) => matchKey(norm(c), list));
    const hn = idx(COL_ALIASES.number);
    const hname = idx(COL_ALIASES.name);
    if (hn !== -1 && hname !== -1 && hn !== hname) {
      header = { number: hn, name: hname, value: idx(COL_ALIASES.value), last: idx(COL_ALIASES.last) };
      continue;
    }
    // Setting row?
    const settingKey = Object.keys(KEY_ALIASES).find((k) => matchKey(first, KEY_ALIASES[k]));
    if (!header && settingKey && cells[1]) {
      const v = cells[1];
      if (settingKey === "promo") {
        for (const part of v.split(/[,;|]/)) {
          const m = part.replace(/,/g, "").match(/(\d+)\s*(?:sp)?\s*[:=x×@]\s*([\d.]+)/i);
          if (m) out.promos.push({ sp: Number(m[1]), price: Number(m[2]), label: `${m[1]} SP DEAL` });
        }
      } else if (settingKey === "name" || settingKey === "notes") out[settingKey] = v;
      else out[settingKey] = num(v);
      continue;
    }
    if (header) {
      const isLast = header.last !== -1 && truthy(cells[header.last]);
      const nameCell = cells[header.name];
      if (!nameCell) continue;
      const nRaw = cells[header.number];
      const lastByText = /last\s*one/i.test(nRaw) || /last\s*one/i.test(nameCell);
      out.prizes.push({
        number: isLast || lastByText ? null : nRaw ? num(nRaw) : null,
        name: nameCell.replace(/\(?last\s*one\)?/i, "").trim() || nameCell,
        value: header.value !== -1 ? num(cells[header.value]) : 0,
        is_last_one: isLast || lastByText,
      });
    } else if (/^\d+$/.test(cells[0]) && cells[1] && !/^\d+$/.test(cells[1])) {
      // Headerless "number, name, value" rows.
      out.prizes.push({ number: num(cells[0]), name: cells[1], value: num(cells[2]), is_last_one: false });
    }
  }
  const d = sanitizeDraft(out);
  if (!d.prizes.length) d.warnings.unshift("ไม่พบตารางรางวัล ต้องมีหัวคอลัมน์ number, name, value (หรือ เลข, การ์ด, มูลค่า)");
  return d;
}

export async function rowsFromFile(bytes: Buffer, filename: string): Promise<unknown[][]> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt")) {
    const Papa = (await import("papaparse")).default;
    const text = bytes.toString("utf8").replace(/^﻿/, "");
    return Papa.parse<string[]>(text, { skipEmptyLines: false }).data;
  }
  if (lower.endsWith(".xlsx")) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wb.xlsx.load(bytes as any);
    const ws = wb.worksheets[0];
    const rows: unknown[][] = [];
    ws.eachRow({ includeEmpty: true }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((v) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const x = v as any;
        if (x && typeof x === "object") return x.result ?? x.text ?? x.richText?.map((r: { text: string }) => r.text).join("") ?? "";
        return v;
      });
      rows.push(vals);
    });
    return rows;
  }
  throw new Error("รองรับไฟล์ .csv และ .xlsx");
}

export const TEMPLATE_CSV = `setting,value
name,POKEMON 15 HITS ALL PSA 10
price_per_sp,14900
total_sp,100
buyback_amount,1000
sellback_pct,70
base_card_cost,0
promo,3:43500
notes,Guaranteed PSA 10 ทุกใบ

number,name,value,last_one
91,Pikachu M LV.X SP,200000,
43,Mew EX,200000,
1,Alakazam G LV.X SP,100000,
29,Charizard (Neo),60000,
68,Giratina V SA,50000,
85,Pikachu,0,
,Umbreon VMAX,0,yes
`;
