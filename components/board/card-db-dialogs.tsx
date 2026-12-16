"use client";
// Two helpers built on the card database:
// - AutoPhotos: finds a picture for every prize that has none, lets the shop check them, then saves.
// - AddPrizeFromDb: pick a card from the database and add it to the board as a prize (with its picture).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api } from "@/components/ui";
import { CardDbSearch } from "@/components/board/card-db-search";
import { CARD_LANGS, cardImageData, cardLabel, numberOf, officialKeyword, sameCardNumber, searchCards, searchOfficialJa, yearGap, yearOf, type CardLang, type DbCard, type DbCardDetail } from "@/lib/carddb";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/80 p-4" onClick={onClose}>
      <div className="card my-6 w-full max-w-3xl space-y-3 p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">{title}</h3>
          <button className="text-muted" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Words for a web image search of a card the databases don't have: Japanese name, card number, year. */
export function webQuery(prizeName: string, jaKeyword: string | null) {
  const num = numberOf(prizeName);
  const year = yearOf(prizeName);
  const name = jaKeyword || searchTextFor(prizeName).replace(/#\s*\d+/, "").trim();
  return [name, num ? num.padStart(3, "0") : "", year || "", "ポケモンカード"].filter(Boolean).join(" ");
}
export const webImageSearchUrl = (q: string) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`;

/** A picture the shop picked or pasted, made small enough to store (longest side 900px, JPEG). */
export async function shrinkImage(blob: Blob, maxSide = 900) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.9);
}

/** Turn a shop's prize name ("FA/MEW EX 1ST ED. 2013 #024") into a search text ("MEW EX #024"). */
export function searchTextFor(name: string) {
  return name
    // Thai nicknames shops give cards ("จูมงชมพู") are on no card site: they only spoil the search.
    .replace(/[\u0E00-\u0E7F]+/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\bPSA\s*\d*\b/gi, " ")
    .replace(/\b1ST\s*ED(ITION)?\.?/gi, " ")
    .replace(/\b(FA|FULL ART|ALT ART|SPECIAL ART RARE|ART RARE|SAR|SR|AR|UR|HR|CHR|CSR|HOLO|REV(ERSE)?\s*(FOIL|HOLO)?|PROMO|VINTAGE|JAPANESE|JPN?|ENG?)\b\/?/gi, " ")
    .replace(/[()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Row = { prizeId: number; name: string; query: string; options: DbCard[] | null; pick: number; use: boolean; status: string; web?: string; done?: boolean };

export function AutoPhotos({ prizes, onClose, onDone }: { prizes: { id: number; name: string }[]; onClose: () => void; onDone: () => void }) {
  const [lang, setLang] = useState<CardLang>("ja");
  const [rows, setRows] = useState<Row[]>(() => prizes.map((p) => ({ prizeId: p.id, name: p.name, query: searchTextFor(p.name), options: null, pick: 0, use: true, status: "" })));
  const [saving, setSaving] = useState("");
  // The list as it was when the dialog opened: the page reloads prizes after each saved picture.
  const first = useRef(prizes).current;

  const find = async (i: number, query: string, l: CardLang) => {
    setRows((r) => r.map((x, j) => (j === i ? { ...x, query, options: null, status: "กำลังค้น..." } : x)));
    // The year in the prize name ("... 2009 #002") puts cards of that era first.
    const year = yearOf(first[i].name);
    const num = numberOf(first[i].name);
    const inEra = (o: DbCard) => yearGap(o, year) === 0;
    const found = await searchCards(query, l, 12, { year }).catch(() => [] as DbCard[]);
    let usable = found.filter((o) => o.thumb);
    const exact = (o: DbCard) => inEra(o) && (!num || sameCardNumber(o, num));
    const kw = officialKeyword(query, found);
    // Not in the free database: the official Japanese site has most cards since ~2007 (no card numbers there).
    if (l === "ja" && !usable.some(exact)) {
      if (kw) {
        const off = (await searchOfficialJa(kw, { year, limit: 12 }).catch(() => [] as DbCard[])).filter((o) => !year || inEra(o));
        usable = [...off, ...usable];
      }
    }
    // Older Japanese cards and promos are often missing from the Japanese database: look for the English printing.
    if (l !== "en" && year && !usable.some((o) => inEra(o) && o.source !== "official")) {
      const en = (await searchCards(query, "en", 8, { year }).catch(() => [] as DbCard[])).filter((o) => o.thumb && inEra(o));
      // Japanese cards first (official site), then the English printing, then the rest.
      const offi = usable.filter((o) => o.source === "official");
      usable = [...offi, ...en, ...usable.filter((o) => o.source !== "official")];
    }
    // Only tick it when the era and the card number both match; otherwise the shop decides.
    const top = usable[0];
    const match = !!top && (!year || inEra(top)) && (!num || sameCardNumber(top, num));
    // Another language's printing, or a card from the official site (no number to check): the shop confirms it.
    const sure = match && top.lang === l && top.source !== "official";
    const fromOfficial = top?.source === "official";
    const status = !usable.length
      ? "ไม่พบในฐานข้อมูล ใช้ ✂️ ตัดรูปจากรูปถ่ายรวม แทน"
      : fromOfficial
        ? "พบในเว็บการ์ดทางการญี่ปุ่น (ไม่มีเลขการ์ดให้เทียบ) กดรูปเล็กใบที่ใช่"
        : !match
        ? "ไม่แน่ใจว่าตรงใบ (ปี/เลขไม่ตรง) กดรูปเล็กถ้าใช่ หรือใช้ ✂️ ตัดรูปจากรูปถ่ายรวม"
        : !sure
          ? "เจอแต่เวอร์ชันอังกฤษ ลายอาจต่างจากใบญี่ปุ่น กดรูปเล็กถ้าใช่"
          : "";
    const web = webQuery(first[i].name, kw);
    setRows((r) => r.map((x, j) => (j === i ? { ...x, options: usable, pick: 0, use: sure, status, web } : x)));
  };
  useEffect(() => {
    let stop = false;
    (async () => {
      // A few at a time, to be gentle with the free database.
      const idx = rows.map((_, i) => i);
      const worker = async () => {
        while (idx.length && !stop) {
          const i = idx.shift()!;
          await find(i, rows[i].query, lang);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const chosen = rows.filter((r) => r.use && r.options?.[r.pick]);
  // Backup: the shop found the picture on the web (or has its own photo) and gives it for this prize.
  const own = async (i: number, blob: Blob | null | undefined) => {
    const r = rows[i];
    if (!blob || !blob.type.startsWith("image/")) {
      setRows((x) => x.map((y, j) => (j === i ? { ...y, status: "✗ ไม่ใช่ไฟล์รูป" } : y)));
      return;
    }
    setRows((x) => x.map((y, j) => (j === i ? { ...y, status: "กำลังใส่รูป..." } : y)));
    try {
      const data = await shrinkImage(blob);
      const ph = await api<{ id: number }>(`/api/card-photos`, { method: "POST", json: { name: `${r.name} (รูปที่เลือกเอง)`, data } });
      await api(`/api/prizes/${r.prizeId}`, { method: "PATCH", json: { photo_id: ph.id } });
      setRows((x) => x.map((y, j) => (j === i ? { ...y, status: "✓ ใส่รูปของคุณแล้ว", use: false, done: true } : y)));
      onDone();
    } catch (e) {
      setRows((x) => x.map((y, j) => (j === i ? { ...y, status: `✗ ${(e as Error).message}` } : y)));
    }
  };
  const paste = async (i: number) => {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const t = it.types.find((x) => x.startsWith("image/"));
        if (t) return own(i, await it.getType(t));
      }
      setRows((x) => x.map((y, j) => (j === i ? { ...y, status: "✗ ในคลิปบอร์ดไม่มีรูป (คลิกขวาที่รูป → คัดลอกรูปภาพ ก่อน)" } : y)));
    } catch {
      setRows((x) => x.map((y, j) => (j === i ? { ...y, status: "✗ เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด ใช้ปุ่มอัปโหลดแทน" } : y)));
    }
  };

  const save = async () => {
    let done = 0;
    for (const r of chosen) {
      const c = r.options![r.pick];
      setSaving(`กำลังใส่รูป ${++done}/${chosen.length}: ${r.name}`);
      try {
        const data = await cardImageData(c);
        const ph = await api<{ id: number }>(`/api/card-photos`, { method: "POST", json: { name: cardLabel(c), data } });
        await api(`/api/prizes/${r.prizeId}`, { method: "PATCH", json: { photo_id: ph.id } });
        setRows((x) => x.map((y) => (y.prizeId === r.prizeId ? { ...y, status: "✓ ใส่แล้ว", use: false } : y)));
      } catch (e) {
        setRows((x) => x.map((y) => (y.prizeId === r.prizeId ? { ...y, status: `✗ ${(e as Error).message}` } : y)));
      }
    }
    setSaving("");
    onDone();
  };

  return (
    <Modal title={`หารูปการ์ดอัตโนมัติ (${prizes.length} ใบที่ยังไม่มีรูป)`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">ค้นในการ์ด</span>
        <select className="field w-auto" value={lang} onChange={(e) => setLang(e.target.value as CardLang)}>
          {CARD_LANGS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">ระบบเลือกใบที่น่าจะใช่ให้ก่อน กดรูปเล็กเพื่อเปลี่ยน หรือแก้คำค้นแล้วกด ↻</span>
      </div>
      <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
        {rows.map((r, i) => (
          <div key={r.prizeId} className={`rounded-lg border p-2 ${r.use ? "border-gold/60 bg-gold/5" : "border-line bg-panel2"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <input type="checkbox" checked={r.use} disabled={!r.options?.length} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, use: e.target.checked } : y)))} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
              <input
                className="field w-48 px-2 py-1 text-xs"
                value={r.query}
                onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, query: e.target.value } : y)))}
                onKeyDown={(e) => e.key === "Enter" && find(i, r.query, lang)}
              />
              <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => find(i, r.query, lang)}>
                ↻
              </button>
              {r.status && <span className="text-xs text-muted">{r.status}</span>}
            </div>
            {/* Backup when the databases don't have it: search the web, then upload or paste the picture here. */}
            {r.options !== null && !r.use && !r.done && r.web && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted">สำรอง:</span>
                <a className="btn-ghost px-2 py-0.5" href={webImageSearchUrl(r.web)} target="_blank" rel="noopener noreferrer" title={r.web}>
                  🔍 ค้นรูปในเว็บ
                </a>
                <label className="btn-ghost cursor-pointer px-2 py-0.5">
                  ⬆ อัปโหลดรูป
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => own(i, e.target.files?.[0])} />
                </label>
                <button type="button" className="btn-ghost px-2 py-0.5" onClick={() => paste(i)}>
                  📋 วางรูปที่คัดลอก
                </button>
              </div>
            )}
            {r.options === null ? (
              <div className="mt-2 flex gap-1.5 overflow-hidden pb-1" aria-label="กำลังค้น...">
                {Array.from({ length: 7 }, (_, k) => (
                  <div key={k} className="bb-skel h-[110px] w-[68px] shrink-0 rounded-md" style={{ animationDelay: `${k * 90}ms` }} />
                ))}
              </div>
            ) : (
              r.options.length > 0 && (
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                  {r.options.map((o, k) => (
                    <button
                      key={o.id}
                      type="button"
                      title={`${o.name} · ${o.setName || o.setId} ${o.localId}`}
                      onClick={() => setRows((x) => x.map((y, j) => (j === i ? { ...y, pick: k, use: true } : y)))}
                      className={`shrink-0 overflow-hidden rounded-md border-2 ${k === r.pick ? "border-gold" : "border-transparent opacity-70 hover:opacity-100"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={o.thumb!}
                        alt={o.name}
                        loading="lazy"
                        className="h-24 w-[68px] bg-white object-contain"
                        // Old Japanese cards whose backup picture doesn't exist: hide the empty box.
                        onError={(e) => ((e.currentTarget.closest("button") as HTMLElement).style.display = "none")}
                      />
                      <div className="num w-[68px] truncate bg-panel px-1 text-[9px] text-muted">
                        {o.source === "official" ? <b className="mr-0.5 text-sky-300">ทางการ</b> : o.lang !== lang && <b className="mr-0.5 text-gold">{o.lang.toUpperCase()}</b>}
                        {o.setId} {o.localId}
                      </div>
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        ))}
      </div>
      {saving && <p className="text-sm text-gold">{saving}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>
          ปิด
        </button>
        <button className="btn-gold" disabled={!!saving || !chosen.length} onClick={save}>
          ใส่รูปที่เลือก ({chosen.length} ใบ)
        </button>
      </div>
    </Modal>
  );
}

export function AddPrizeFromDb({ boardId, totalSp, usedNumbers, onClose, onDone }: { boardId: number; totalSp: number; usedNumbers: number[]; onClose: () => void; onDone: () => void }) {
  const [card, setCard] = useState<DbCardDetail | null>(null);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const choose = (c: DbCardDetail) => {
    setCard(c);
    setName(`${c.name}${c.rarity ? ` ${c.rarity}` : ""} ${c.setId} #${c.localId}`.replace(/\s+/g, " ").trim());
    if (!number) {
      // Suggest a free number nobody has used.
      const free = Array.from({ length: totalSp }, (_, i) => i + 1).filter((n) => !usedNumbers.includes(n));
      if (free.length) setNumber(String(free[Math.floor(Math.random() * free.length)]));
    }
  };
  const save = async () => {
    setErr("");
    if (!card) return;
    const n = Number(number);
    if (!Number.isInteger(n) || n < 1 || n > totalSp) return setErr(`เลขรางวัลต้องอยู่ระหว่าง 1-${totalSp}`);
    // Same number as another prize = a prize group: whoever draws it gets both.
    if (usedNumbers.includes(n) && !confirm(`เลข ${n} มีรางวัลอยู่แล้ว ให้การ์ดใบนี้อยู่เลขเดียวกัน (จับได้เลข ${n} ได้ทั้งคู่)?`)) return;
    setBusy("กำลังเพิ่มรางวัล...");
    try {
      const data = await cardImageData(card);
      const ph = await api<{ id: number }>(`/api/card-photos`, { method: "POST", json: { name: cardLabel(card), data } });
      await api(`/api/boards/${boardId}/prizes`, { method: "POST", json: { number: n, name: name.trim(), value: Number(value.replace(/,/g, "")) || 0, photo_id: ph.id } });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  };

  return (
    <Modal title="เพิ่มรางวัลจากฐานข้อมูลการ์ด" onClose={onClose}>
      {!card ? (
        <CardDbSearch initial="" pickLabel="เลือกใบนี้" onPick={choose} />
      ) : (
        <div className="space-y-3">
          <div className="flex gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={card.thumb || card.full || ""} alt={card.name} className="h-40 w-auto rounded-md bg-white object-contain" />
            <div className="min-w-0 flex-1 space-y-2">
              <label className="block">
                <span className="label">ชื่อรางวัล</span>
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="label">เลขรางวัล (1-{totalSp})</span>
                  <input className="field num" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} />
                </label>
                <label>
                  <span className="label">มูลค่า (บาท)</span>
                  <input className="field num" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
                </label>
              </div>
              {card.prices.length > 0 && (
                <div className="num flex flex-wrap gap-1.5 text-xs">
                  {card.prices.map((p) => (
                    <span key={p.label} className="rounded bg-panel2 px-1.5 py-0.5">
                      {p.label} <b className="text-gold">{p.value}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          {err && <p className="text-sm text-hit">{err}</p>}
          {busy && <p className="text-sm text-gold">{busy}</p>}
          <div className="flex justify-between gap-2">
            <button className="btn-ghost" disabled={!!busy} onClick={() => setCard(null)}>
              ← เลือกใบอื่น
            </button>
            <button className="btn-gold" disabled={!!busy} onClick={save}>
              เพิ่มเข้ากระดาน
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
