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
  "promos": [{"sp": number, "price": number, "label": string}],  // bundle deals e.g. 3 SP DEAL 43,500 (use the discounted price, not the struck-through one)
  "prizes": [{"number": number|null, "name": string, "value": number, "is_last_one": boolean}],
  "notes": string                 // other rules on the poster, e.g. "Guaranteed PSA 10"
}
Rules for prizes:
- Every prize card has a label "No. X": that X is the winning number.
- "name": the Pokémon/card name in English if you can identify it (keep set codes or variants like "LV.X SP", "VMAX", "SAR"), else the text on the card.
- "value": the price in the starburst/badge next to the card, as a number. Use 0 when no price is shown.
- The card marked "LAST ONE" has "number": null and "is_last_one": true.
- Include every prize card, big and small. Do not invent cards.
Numbers must be plain integers without commas.`;

const JSON_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    price_per_sp: { type: "number" },
    total_sp: { type: "number" },
    buyback_amount: { type: "number" },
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
          number: { type: ["number", "null"] },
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

function parseJsonLoose(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("AI ตอบกลับมาไม่ใช่ JSON");
  }
}

export async function extractFromImage(bytes: Buffer, mimeType: string): Promise<BoardDraft> {
  const provider = aiProvider();
  if (!provider) throw new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY หรือ ANTHROPIC_API_KEY ในไฟล์ .env");
  const data = bytes.toString("base64");
  let raw: unknown;
  if (provider === "gemini") {
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const res = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-flash-latest",
      contents: [{ role: "user", parts: [{ inlineData: { mimeType, data } }, { text: PROMPT }] }],
      config: { responseMimeType: "application/json", responseJsonSchema: JSON_SCHEMA, temperature: 0 },
    });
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
            {
              type: "image",
              source: { type: "base64", media_type: mimeType as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data },
            },
            { type: "text", text: PROMPT },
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

export function sanitizeDraft(raw: unknown): BoardDraft {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (raw || {}) as any;
  const warnings: string[] = [];
  const total = num(r.total_sp) || 100;
  const prizes = (Array.isArray(r.prizes) ? r.prizes : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => ({
      number: p.is_last_one ? null : p.number == null || p.number === "" ? null : num(p.number),
      name: String(p.name || "").trim() || "ไม่ทราบชื่อ",
      value: num(p.value),
      is_last_one: Boolean(p.is_last_one),
    }));
  const lastOnes = prizes.filter((p: BoardDraft["prizes"][number]) => p.is_last_one);
  if (lastOnes.length > 1) {
    warnings.push("พบ LAST ONE มากกว่า 1 ใบ เก็บไว้ใบแรกใบเดียว");
    let seen = false;
    for (const p of prizes) {
      if (p.is_last_one) {
        if (seen) p.is_last_one = false;
        seen = true;
      }
    }
  }
  const noValue = prizes.filter((p: BoardDraft["prizes"][number]) => !p.value);
  if (noValue.length) warnings.push(`มีการ์ด ${noValue.length} ใบที่ยังไม่มีมูลค่า กรุณาใส่เองเพื่อให้ประเมินความเสี่ยงได้แม่น`);
  const noNumber = prizes.filter((p: BoardDraft["prizes"][number]) => !p.is_last_one && p.number == null);
  if (noNumber.length) warnings.push(`มีการ์ด ${noNumber.length} ใบที่อ่านเลขรางวัลไม่ออก`);
  const promos = (Array.isArray(r.promos) ? r.promos : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => ({ sp: num(p.sp), price: num(p.price), label: p.label ? String(p.label) : `${num(p.sp)} SP DEAL` }))
    .filter((p: { sp: number; price: number }) => p.sp > 1 && p.price > 0);
  if (!num(r.price_per_sp)) warnings.push("ไม่พบราคาต่อ SP");
  return {
    name: String(r.name || "กระดานใหม่").trim(),
    price_per_sp: num(r.price_per_sp),
    total_sp: total,
    buyback_amount: num(r.buyback_amount),
    sellback_pct: num(r.sellback_pct) || 70,
    base_card_cost: num(r.base_card_cost),
    promos,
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
