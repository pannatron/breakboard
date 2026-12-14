"use client";
// Search the Pokémon card database (TCGdex) by name, set code + number, in Japanese/English/Thai/Chinese.
// Shows pictures, set, number, rarity and market prices; the caller decides what "use this card" does.
import { useEffect, useRef, useState } from "react";
import { CARD_LANGS, cardDetail, searchCards, type CardLang, type DbCard, type DbCardDetail } from "@/lib/carddb";

const LANG_KEY = "bb.cardLang";

export function CardDbSearch({
  initial,
  pickLabel = "ใช้ใบนี้",
  busy,
  onPick,
}: {
  initial: string;
  pickLabel?: string;
  busy?: string;
  onPick: (c: DbCardDetail) => void;
}) {
  const [q, setQ] = useState(initial);
  const [lang, setLang] = useState<CardLang>("ja");
  const [list, setList] = useState<DbCard[] | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<DbCardDetail | null>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const seq = useRef(0);

  useEffect(() => {
    try {
      const l = localStorage.getItem(LANG_KEY) as CardLang | null;
      if (l && CARD_LANGS.some((x) => x.id === l)) setLang(l);
    } catch {}
  }, []);

  useEffect(() => {
    const text = q.trim();
    if (!text) return setList([]);
    const n = ++seq.current;
    setLoading(true);
    setErr("");
    const t = setTimeout(async () => {
      try {
        const r = await searchCards(text, lang);
        if (n === seq.current) setList(r);
      } catch (e) {
        if (n === seq.current) setErr((e as Error).message);
      } finally {
        if (n === seq.current) setLoading(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [q, lang]);

  const open = async (c: DbCard) => {
    setSel({ ...c, prices: [] });
    try {
      setSel(await cardDetail(c));
    } catch {}
  };

  const shown = (list || []).filter((c) => !broken.has(c.id));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          className="field min-w-[12rem] flex-1"
          placeholder="ชื่อการ์ด (ไทย/อังกฤษ/ญี่ปุ่น) หรือรหัสชุด+เลข เช่น SV4a 349"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <select
          className="field w-auto"
          value={lang}
          onChange={(e) => {
            const l = e.target.value as CardLang;
            setLang(l);
            try {
              localStorage.setItem(LANG_KEY, l);
            } catch {}
          }}
        >
          {CARD_LANGS.map((l) => (
            <option key={l.id} value={l.id}>
              การ์ด{l.name}
            </option>
          ))}
        </select>
      </div>
      {err && <p className="text-sm text-hit">{err}</p>}
      {busy && <p className="text-sm text-gold">{busy}</p>}

      {sel && (
        <div className="flex gap-3 rounded-xl border border-gold/60 bg-gold/5 p-3">
          {sel.full ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sel.thumb || sel.full} alt={sel.name} className="h-44 w-auto rounded-md bg-white object-contain" />
          ) : (
            <div className="grid h-44 w-32 place-items-center rounded-md bg-panel2 text-xs text-muted">ไม่มีรูป</div>
          )}
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            <div className="text-base font-semibold">{sel.name}</div>
            <div className="text-muted">
              {sel.setName || sel.setId} · <span className="num">{sel.setId} {sel.localId}</span>
            </div>
            {sel.rarity && <div>ระดับ: {sel.rarity}</div>}
            {sel.illustrator && <div className="text-xs text-muted">Illus. {sel.illustrator}</div>}
            {sel.prices.length > 0 && (
              <div className="num flex flex-wrap gap-1.5 pt-1">
                {sel.prices.map((p) => (
                  <span key={p.label} className="rounded bg-panel2 px-1.5 py-0.5 text-xs">
                    {p.label} <b className="text-gold">{p.value}</b>
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              <button className="btn-gold" disabled={!!busy || !sel.full} onClick={() => onPick(sel)}>
                {pickLabel}
              </button>
              <button className="btn-ghost" onClick={() => setSel(null)}>
                ยกเลิก
              </button>
            </div>
            {sel.prices.length > 0 && <p className="text-[11px] text-muted">ราคาตลาดต่างประเทศเป็นค่าอ้างอิง (ไม่ใช่ราคาเกรด PSA)</p>}
          </div>
        </div>
      )}

      {loading && list === null ? (
        <p className="text-sm text-muted">กำลังค้นหา...</p>
      ) : !shown.length ? (
        <p className="text-sm text-muted">{loading ? "กำลังค้นหา..." : q.trim() ? "ไม่พบการ์ด ลองชื่อภาษาอื่น เปลี่ยนภาษาการ์ด หรือพิมพ์รหัสชุด+เลข เช่น SV2a 25" : ""}</p>
      ) : (
        <div className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
          {shown.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`overflow-hidden rounded-lg border-2 bg-panel text-left ${sel?.id === c.id ? "border-gold" : "border-line hover:border-gold"}`}
              onClick={() => open(c)}
            >
              {c.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={c.thumb}
                  alt={c.name}
                  loading="lazy"
                  className="aspect-[5/7] w-full bg-white object-contain"
                  onError={() => c.fallback && setBroken((b) => new Set(b).add(c.id))}
                />
              ) : (
                <div className="grid aspect-[5/7] w-full place-items-center bg-panel2 text-[11px] text-muted">ไม่มีรูป</div>
              )}
              <div className="px-1.5 py-1">
                <div className="truncate text-[11px] font-medium">{c.name}</div>
                <div className="num truncate text-[10px] text-muted">
                  {c.setId} {c.localId}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted">ข้อมูลและรูปจาก TCGdex · การ์ดญี่ปุ่นรุ่นเก่าที่ไม่มีรูป ระบบลองดึงจาก Limitless TCG ให้ · พิมพ์ชื่อไทยหรืออังกฤษแล้วเลือกการ์ดญี่ปุ่นได้</p>
    </div>
  );
}
