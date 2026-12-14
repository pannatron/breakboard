"use client";
// Search the Pokémon card database (TCGdex) by name, set code + number, in Japanese/English/Thai/Chinese.
// Shows pictures, set, number, rarity and market prices; the caller decides what "use this card" does.
import { useEffect, useRef, useState } from "react";
import { CARD_LANGS, ERAS, cardDetail, officialKeyword, searchCards, searchOfficialJa, yearGap, yearOf, type CardLang, type DbCard, type DbCardDetail, type EraId } from "@/lib/carddb";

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
  const [era, setEra] = useState<EraId | "">("");
  const [secretOnly, setSecretOnly] = useState(false);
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
        const r = await searchCards(text, lang, 250);
        if (n === seq.current) {
          setList(r);
          setLoading(false);
        }
        // Japanese cards: also look on the official site (has promos and older sets the free database lacks).
        if (lang === "ja") {
          const kw = officialKeyword(text, r);
          if (kw) {
            const year = yearOf(text);
            const off = await searchOfficialJa(kw, { limit: 120, year }).catch(() => []);
            // With a year typed, cards from that era come first whichever source they came from.
            const all = [...r, ...off];
            if (year) all.sort((a, b) => yearGap(a, year) - yearGap(b, year));
            if (n === seq.current && off.length) setList(all);
          }
        }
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

  const found = (list || []).filter((c) => !broken.has(c.id));
  const eraCount = new Map<string, number>();
  for (const c of found) eraCount.set(c.era, (eraCount.get(c.era) || 0) + 1);
  const shown = found.filter((c) => (!era || c.era === era) && (!secretOnly || c.secret));
  const eraName = (id: EraId) => ERAS.find((e) => e.id === id)?.name.replace(/\s*\(.*\)/, "") || "";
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
      {found.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button type="button" className={`rounded-full border px-2.5 py-1 ${!era ? "border-gold bg-gold/15 text-gold" : "border-line"}`} onClick={() => setEra("")}>
            ทุกยุค <span className="num text-muted">{found.length}</span>
          </button>
          {ERAS.filter((e) => eraCount.get(e.id)).map((e) => (
            <button
              key={e.id}
              type="button"
              className={`rounded-full border px-2.5 py-1 ${era === e.id ? "border-gold bg-gold/15 text-gold" : "border-line"}`}
              onClick={() => setEra(era === e.id ? "" : e.id)}
            >
              {e.name} <span className="num text-muted">{eraCount.get(e.id)}</span>
            </button>
          ))}
          <label className="ml-1 flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1">
            <input type="checkbox" checked={secretOnly} onChange={(e) => setSecretOnly(e.target.checked)} />
            เฉพาะใบหายาก (SR/SAR/AR/UR เลขเกินชุด)
          </label>
        </div>
      )}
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

      {loading ? (
        <div className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-hidden pr-1 sm:grid-cols-5" aria-busy="true" aria-label="กำลังค้นหา...">
          {Array.from({ length: 10 }, (_, k) => (
            <div key={k} className="overflow-hidden rounded-lg border-2 border-line bg-panel">
              <div className="bb-skel aspect-[5/7] w-full rounded-none border-0" style={{ animationDelay: `${(k % 5) * 110}ms` }} />
              <div className="space-y-1 px-1.5 py-1.5">
                <div className="bb-skel h-2.5 w-4/5 rounded" style={{ animationDelay: `${(k % 5) * 110}ms` }} />
                <div className="bb-skel h-2 w-1/2 rounded" style={{ animationDelay: `${(k % 5) * 110}ms` }} />
              </div>
            </div>
          ))}
        </div>
      ) : !shown.length ? (
        <p className="text-sm text-muted">{found.length ? "ไม่มีการ์ดตรงกับตัวกรอง ลองเลือก “ทุกยุค” หรือเอาติ๊กใบหายากออก" : q.trim() ? "ไม่พบการ์ด ลองชื่อภาษาอื่น เปลี่ยนภาษาการ์ด หรือพิมพ์รหัสชุด+เลข เช่น SV2a 25" : ""}</p>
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
                  {c.secret && <span className="ml-1 rounded bg-gold/20 px-1 text-gold">หายาก</span>}
                  {c.source === "official" && <span className="ml-1 rounded bg-sky-400/20 px-1 text-sky-300">ทางการ</span>}
                </div>
                <div className="truncate text-[9px] text-muted">{eraName(c.era)}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted">ข้อมูลและรูปจาก TCGdex และเว็บการ์ดทางการญี่ปุ่น (ป้าย “ทางการ”) · การ์ดญี่ปุ่นรุ่นเก่าที่ไม่มีรูป ระบบลองดึงจาก Limitless TCG ให้ · พิมพ์ชื่อไทยหรืออังกฤษแล้วเลือกการ์ดญี่ปุ่นได้</p>
    </div>
  );
}
