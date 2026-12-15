"use client";
// Find a card picture on the web the way a person would: Japanese name + card number,
// then pick the right one by eye. Pictures belong to whoever posted them: check it is the same card.
import { useEffect, useState } from "react";
import { webImageSearchUrl } from "@/components/board/card-db-dialogs";
import { cardFit, trimCard, type Trimmed } from "@/lib/card-trim";
import { judgePictures, type Verdict } from "@/lib/find-picture";

type Hit = { title: string; page: string; source: string; thumb: string; image: string; w?: number; h?: number; fit?: "full" | "bg" | ""; small?: boolean };

/** aiCheck: let the AI look at the results and mark the ones that are the same card as the shop's slab. */
export function WebImageSearch({ initial, busy, onPick, aiCheck }: { initial: string; busy?: string; onPick: (b: Blob) => void; aiCheck?: { name: string; reference?: string } }) {
  const [q, setQ] = useState(initial);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<Hit | null>(null);
  const [getting, setGetting] = useState(false);
  // A picture that still doesn't look like a whole card after trimming waits here for a yes.
  const [check, setCheck] = useState<(Trimmed & { url: string }) | null>(null);
  // Shape read from each preview once it loads, for results Brave sent without a size.
  const [seen, setSeen] = useState<Record<string, "full" | "bg">>({});
  // AI verdicts by picture (thumb URL); null = checking, undefined = not asked.
  const [ai, setAi] = useState<Record<string, Verdict> | null | undefined>(undefined);

  useEffect(() => setQ(initial), [initial]);
  useEffect(() => {
    if (!q.trim()) return;
    let live = true;
    setHits(null);
    setErr("");
    setSel(null);
    setCheck(null);
    const t = setTimeout(async () => {
      const r = await fetch(`/api/card-db/web-search?q=${encodeURIComponent(q)}`).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (!live) return;
      if (!j) return setErr("ค้นรูปในเว็บไม่สำเร็จ");
      setEnabled(j.enabled !== false);
      if (j.error) setErr(j.error);
      const rs: Hit[] = j.results || [];
      setHits(rs);
      if (aiCheck && rs.length) {
        setAi(null);
        const top = rs.slice(0, 14);
        const v = await judgePictures(aiCheck.name, top, aiCheck.reference);
        if (!live) return;
        const m: Record<string, Verdict> = {};
        (v || []).forEach((x) => top[x.candidate] && (m[top[x.candidate].thumb] = x));
        setAi(v ? m : undefined);
      }
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const use = async (h: Hit) => {
    setGetting(true);
    setErr("");
    setCheck(null);
    // The full picture first; some sites refuse it, then the search's own preview.
    for (const u of [h.image, h.thumb]) {
      const r = await fetch(`/api/card-db/web-image?u=${encodeURIComponent(u)}`).catch(() => null);
      if (r?.ok) {
        const b = await r.blob();
        if (b.type.startsWith("image/")) {
          // Cut off the background round the card; ask first if it still isn't just the card.
          const t = await trimCard(b).catch(() => null);
          setGetting(false);
          if (!t) return onPick(b);
          if (t.fit === "full" && !t.small) return onPick(t.blob);
          return setCheck({ ...t, url: URL.createObjectURL(t.blob) });
        }
      }
    }
    setGetting(false);
    setErr("ดึงรูปนี้ไม่ได้ ลองรูปอื่น หรือคลิกขวาที่รูปในเว็บ → คัดลอกรูปภาพ แล้วกด 📋 วางรูป");
  };
  const fitOf = (h: Hit) => h.fit || seen[h.thumb] || "";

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
      {sel && !check && (
        <div className="flex gap-3 rounded-xl border border-gold/60 bg-gold/5 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sel.thumb} alt={sel.title} className="h-48 w-auto rounded-md bg-white object-contain" />
          <div className="min-w-0 flex-1 space-y-1.5 text-sm">
            <div className="font-semibold">{sel.title}</div>
            <div className="text-xs text-muted">จาก {sel.source}</div>
            {!!sel.h && (
              <div className="text-xs text-muted">
                ขนาด {sel.w}×{sel.h} px
              </div>
            )}
            <p className="text-xs text-muted">ดูให้แน่ใจว่าเลขการ์ดและตราชุดตรงกับ slab จริงก่อนใส่ (ระบบจะตัดพื้นหลังรอบการ์ดออกให้เอง)</p>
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
      {check && (
        <div className="flex gap-3 rounded-xl border border-hit/60 bg-hit/5 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={check.url} alt="" className="h-48 w-auto rounded-md bg-black/40 object-contain" />
          <div className="min-w-0 flex-1 space-y-1.5 text-sm">
            <div className="font-semibold text-hit">รูปนี้อาจไม่สวยบนโปสเตอร์</div>
            <ul className="list-disc pl-4 text-xs text-muted">
              {check.fit === "bg" && <li>รูปไม่ใช่ทรงการ์ดเต็มใบ (อาจมีพื้นหลัง เอียง หรือถูกตัดขอบ){check.trimmed ? " ตัดพื้นหลังออกแล้วแต่ยังไม่พอดี" : ""}</li>}
              {check.small && <li>รูปเล็ก ({check.w}×{check.h} px) อาจเบลอเมื่อขยาย</li>}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <button className="btn-ghost" onClick={() => setCheck(null)}>
                เลือกรูปอื่น
              </button>
              <button className="btn-ghost" disabled={!!busy} onClick={() => (onPick(check.blob), setCheck(null))}>
                ใส่รูปนี้ทั้งอย่างนั้น
              </button>
            </div>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-hit">{err}</p>}
      {busy && <p className="text-sm text-gold">{busy}</p>}
      {ai === null && <p className="text-sm text-gold">🤖 AI กำลังดูว่ารูปไหนเป็นใบเดียวกับ slab จริง…</p>}
      {ai && <p className="text-xs text-muted">AI เรียงรูปที่ตรงกับการ์ดจริงขึ้นก่อน (ชี้ที่ป้ายเพื่อดูเหตุผล)</p>}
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
          {(ai
            ? [...hits].sort((a, b) => {
                const va = ai[a.thumb], vb = ai[b.thumb];
                const s = (v?: Verdict) => (v ? (v.sameCard && v.fullCard ? 1000 : v.sameCard ? 500 : 0) + v.score : -1);
                return s(vb) - s(va);
              })
            : hits
          ).map((h, i) => {
            const fit = fitOf(h);
            const v = ai ? ai[h.thumb] : undefined;
            const weak = fit === "bg" || h.small;
            return (
              <button
                key={i}
                type="button"
                title={h.title}
                className={`relative overflow-hidden rounded-lg border-2 bg-panel text-left ${sel === h ? "border-gold" : "border-line hover:border-gold"} ${weak && sel !== h ? "opacity-55 hover:opacity-100" : ""}`}
                onClick={() => (setSel(h), setCheck(null))}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={h.thumb}
                  alt={h.title}
                  loading="lazy"
                  className="aspect-[5/7] w-full bg-white object-cover"
                  onLoad={(e) => {
                    const im = e.currentTarget;
                    if (!h.fit && im.naturalWidth) setSeen((m) => (m[h.thumb] ? m : { ...m, [h.thumb]: cardFit(im.naturalWidth, im.naturalHeight) }));
                  }}
                  onError={(e) => ((e.currentTarget.closest("button") as HTMLElement).style.display = "none")}
                />
                {v ? (
                  <span
                    title={v.why}
                    className={`absolute left-1 top-1 rounded px-1 py-0.5 text-[9px] font-bold text-white ${v.sameCard && v.fullCard ? "bg-emerald-600" : v.sameCard ? "bg-amber-600" : "bg-black/75"}`}
                  >
                    {v.sameCard && v.fullCard ? "AI ✓ ใบเดียวกัน" : v.sameCard ? "AI: ใบเดียวกันแต่ไม่เต็มใบ" : "AI ✗ คนละใบ"}
                  </span>
                ) : (
                  (fit || h.small) && (
                    <span className={`absolute left-1 top-1 rounded px-1 py-0.5 text-[9px] font-bold ${weak ? "bg-black/70 text-white" : "bg-emerald-600 text-white"}`}>
                      {h.small ? "รูปเล็ก" : fit === "full" ? "✓ เต็มใบ" : "มีพื้นหลัง"}
                    </span>
                  )
                )}
                <div className="truncate px-1.5 py-1 text-[10px] text-muted">{h.source}</div>
              </button>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-muted">รูปจากการค้นเว็บ (Brave Search) เป็นรูปของผู้โพสต์แต่ละเว็บ ใช้เป็นภาพประกอบการ์ดที่ร้านมีจริงเท่านั้น</p>
    </div>
  );
}
