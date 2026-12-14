"use client";
// Two helpers built on the card database:
// - AutoPhotos: finds a picture for every prize that has none, lets the shop check them, then saves.
// - AddPrizeFromDb: pick a card from the database and add it to the board as a prize (with its picture).
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api } from "@/components/ui";
import { CardDbSearch } from "@/components/board/card-db-search";
import { CARD_LANGS, cardImageData, cardLabel, numberOf, sameCardNumber, searchCards, yearGap, yearOf, type CardLang, type DbCard, type DbCardDetail } from "@/lib/carddb";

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

/** Turn a shop's prize name ("FA/MEW EX 1ST ED. 2013 #024") into a search text ("MEW EX #024"). */
export function searchTextFor(name: string) {
  return name
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\bPSA\s*\d*\b/gi, " ")
    .replace(/\b1ST\s*ED(ITION)?\.?/gi, " ")
    .replace(/\b(FA|FULL ART|ALT ART|SPECIAL ART RARE|ART RARE|SAR|SR|AR|UR|HR|CHR|CSR|HOLO|REV(ERSE)?\s*(FOIL|HOLO)?|PROMO|VINTAGE|JAPANESE|JPN?|ENG?)\b\/?/gi, " ")
    .replace(/[()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Row = { prizeId: number; name: string; query: string; options: DbCard[] | null; pick: number; use: boolean; status: string };

export function AutoPhotos({ prizes, onClose, onDone }: { prizes: { id: number; name: string }[]; onClose: () => void; onDone: () => void }) {
  const [lang, setLang] = useState<CardLang>("ja");
  const [rows, setRows] = useState<Row[]>(() => prizes.map((p) => ({ prizeId: p.id, name: p.name, query: searchTextFor(p.name), options: null, pick: 0, use: true, status: "" })));
  const [saving, setSaving] = useState("");

  const find = async (i: number, query: string, l: CardLang) => {
    setRows((r) => r.map((x, j) => (j === i ? { ...x, query, options: null, status: "กำลังค้น..." } : x)));
    // The year in the prize name ("... 2009 #002") puts cards of that era first.
    const year = yearOf(prizes[i].name);
    const num = numberOf(prizes[i].name);
    const inEra = (o: DbCard) => yearGap(o, year) === 0;
    let usable = (await searchCards(query, l, 12, { year }).catch(() => [] as DbCard[])).filter((o) => o.thumb);
    // Older Japanese cards and promos are often missing from the Japanese database: look for the English printing.
    if (l !== "en" && year && !usable.some(inEra)) {
      const en = (await searchCards(query, "en", 8, { year }).catch(() => [] as DbCard[])).filter((o) => o.thumb && inEra(o));
      usable = [...en, ...usable];
    }
    // Only tick it when the era and the card number both match; otherwise the shop decides.
    const top = usable[0];
    const match = !!top && (!year || inEra(top)) && (!num || sameCardNumber(top, num));
    const sure = match && top.lang === l; // another language's printing: the shop confirms it
    const status = !usable.length
      ? "ไม่พบในฐานข้อมูล ใช้ ✂️ ตัดรูปจากรูปถ่ายรวม แทน"
      : !match
        ? "ไม่แน่ใจว่าตรงใบ (ปี/เลขไม่ตรง) กดรูปเล็กถ้าใช่ หรือใช้ ✂️ ตัดรูปจากรูปถ่ายรวม"
        : !sure
          ? "เจอแต่เวอร์ชันอังกฤษ ลายอาจต่างจากใบญี่ปุ่น กดรูปเล็กถ้าใช่"
          : "";
    setRows((r) => r.map((x, j) => (j === i ? { ...x, options: usable, pick: 0, use: sure, status } : x)));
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
                      <img src={o.thumb!} alt={o.name} loading="lazy" className="h-24 w-[68px] bg-white object-contain" />
                      <div className="num w-[68px] truncate bg-panel px-1 text-[9px] text-muted">
                        {o.lang !== lang && <b className="mr-0.5 text-gold">{o.lang.toUpperCase()}</b>}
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
    if (!name.trim()) return setErr("ใส่ชื่อรางวัล");
    const n = Number(number);
    if (!Number.isInteger(n) || n < 1 || n > totalSp) return setErr(`เลขรางวัลต้องอยู่ระหว่าง 1-${totalSp}`);
    if (usedNumbers.includes(n)) return setErr(`เลข ${n} มีรางวัลอื่นใช้แล้ว`);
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
