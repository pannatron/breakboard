"use client";
// Find a card picture on the web the way a person would: Japanese name + card number,
// then pick the right one by eye. Pictures belong to whoever posted them: check it is the same card.
import { useEffect, useState } from "react";
import { webImageSearchUrl } from "@/components/board/card-db-dialogs";

type Hit = { title: string; page: string; source: string; thumb: string; image: string };

export function WebImageSearch({ initial, busy, onPick }: { initial: string; busy?: string; onPick: (b: Blob) => void }) {
  const [q, setQ] = useState(initial);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<Hit | null>(null);
  const [getting, setGetting] = useState(false);

  useEffect(() => setQ(initial), [initial]);
  useEffect(() => {
    if (!q.trim()) return;
    let live = true;
    setHits(null);
    setErr("");
    const t = setTimeout(async () => {
      const r = await fetch(`/api/card-db/web-search?q=${encodeURIComponent(q)}`).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (!live) return;
      if (!j) return setErr("ค้นรูปในเว็บไม่สำเร็จ");
      setEnabled(j.enabled !== false);
      if (j.error) setErr(j.error);
      setHits(j.results || []);
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const use = async (h: Hit) => {
    setGetting(true);
    setErr("");
    // The full picture first; some sites refuse it, then the search's own preview.
    for (const u of [h.image, h.thumb]) {
      const r = await fetch(`/api/card-db/web-image?u=${encodeURIComponent(u)}`).catch(() => null);
      if (r?.ok) {
        const b = await r.blob();
        if (b.type.startsWith("image/")) {
          setGetting(false);
          return onPick(b);
        }
      }
    }
    setGetting(false);
    setErr("ดึงรูปนี้ไม่ได้ ลองรูปอื่น หรือคลิกขวาที่รูปในเว็บ → คัดลอกรูปภาพ แล้วกด 📋 วางรูป");
  };

  if (!enabled)
    return (
      <div className="space-y-2 rounded-lg border border-line p-3 text-sm">
        <p>ยังไม่ได้ตั้งค่าค้นรูปในเว็บบนเซิร์ฟเวอร์ (ต้องใส่ BRAVE_SEARCH_API_KEY ใน Render)</p>
        <a className="btn-ghost inline-block px-2.5 py-1 text-xs" href={webImageSearchUrl(q)} target="_blank" rel="noopener noreferrer">
          🔍 เปิดค้นใน Google แทน
        </a>
      </div>
    );

  return (
    <div className="space-y-3">
      <input className="field w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อญี่ปุ่น + เลขการ์ด เช่น ミュウEX 024/020" />
      {sel && (
        <div className="flex gap-3 rounded-xl border border-gold/60 bg-gold/5 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sel.thumb} alt={sel.title} className="h-48 w-auto rounded-md bg-white object-contain" />
          <div className="min-w-0 flex-1 space-y-1.5 text-sm">
            <div className="font-semibold">{sel.title}</div>
            <div className="text-xs text-muted">จาก {sel.source}</div>
            <p className="text-xs text-muted">ดูให้แน่ใจว่าเลขการ์ดและตราชุดตรงกับ slab จริงก่อนใส่</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button className="btn-gold" disabled={getting || !!busy} onClick={() => use(sel)}>
                {getting ? "กำลังดึงรูป..." : "ใส่รูปนี้ให้รางวัล"}
              </button>
              <a className="btn-ghost" href={sel.page} target="_blank" rel="noopener noreferrer">
                เปิดหน้าเว็บ
              </a>
              <button className="btn-ghost" onClick={() => setSel(null)}>
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-hit">{err}</p>}
      {busy && <p className="text-sm text-gold">{busy}</p>}
      {hits === null ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-busy="true">
          {Array.from({ length: 10 }, (_, k) => (
            <div key={k} className="bb-skel aspect-[5/7] w-full rounded-lg" style={{ animationDelay: `${(k % 5) * 110}ms` }} />
          ))}
        </div>
      ) : !hits.length ? (
        <p className="text-sm text-muted">ไม่เจอรูป ลองแก้คำค้น เช่น ใส่ชื่อชุดภาษาญี่ปุ่น หรือเลขแบบ 024/020</p>
      ) : (
        <div className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
          {hits.map((h, i) => (
            <button
              key={i}
              type="button"
              title={h.title}
              className={`overflow-hidden rounded-lg border-2 bg-panel text-left ${sel === h ? "border-gold" : "border-line hover:border-gold"}`}
              onClick={() => setSel(h)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={h.thumb} alt={h.title} loading="lazy" className="aspect-[5/7] w-full bg-white object-cover" onError={(e) => ((e.currentTarget.closest("button") as HTMLElement).style.display = "none")} />
              <div className="truncate px-1.5 py-1 text-[10px] text-muted">{h.source}</div>
            </button>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted">รูปจากการค้นเว็บ (Brave Search) เป็นรูปของผู้โพสต์แต่ละเว็บ ใช้เป็นภาพประกอบการ์ดที่ร้านมีจริงเท่านั้น</p>
    </div>
  );
}
