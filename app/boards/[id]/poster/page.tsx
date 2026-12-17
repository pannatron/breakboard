"use client";
// Board poster studio: pick a theme and size, order the prizes, add PSA POP, then save PNGs
// for Facebook posts, stories, a 16:9 screen and an A2 print.
import Link from "next/link";
// Poster fonts, served from this site so they can be embedded in the saved PNG.
import "@fontsource/montserrat/latin-700.css";
import "@fontsource/montserrat/latin-800.css";
import "@fontsource/montserrat/latin-900.css";
import "@fontsource/montserrat/latin-800-italic.css";
import "@fontsource/montserrat/latin-900-italic.css";
import "@fontsource/fredoka/latin-600.css";
import "@fontsource/fredoka/latin-700.css";
import "@/components/board/poster/pirate-fonts.css";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toPng, getFontEmbedCSS } from "html-to-image";
import { fmt, spreadNumbers } from "@/lib/calc";
import { useRouter } from "next/navigation";
import { api, ErrorBox } from "@/components/ui";
import type { BoardData } from "@/components/board/types";
import { PrizePhoto } from "@/components/board/photo-picker";
import { AddPrizeFromDb, AutoPhotos } from "@/components/board/card-db-dialogs";
import { CropFromPhoto } from "@/components/board/crop-from-photo";
import { PosterArt, type PosterData, type PosterItem } from "@/components/board/poster/poster-art";
import { ThemePicker } from "@/components/board/poster/theme-picker";
import { DEFAULT_SETTINGS, SIZES, posterLayout, themeById, stickerPair, type PosterSettings, type SizeId } from "@/components/board/poster/themes";

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

export default function PosterStudio({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [s, setS] = useState<PosterSettings>(DEFAULT_SETTINGS);
  const palette = themeById(s.theme);
  const [size, setSize] = useState<SizeId>("post");
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const [busy, setBusy] = useState("");
  const [dbDialog, setDbDialog] = useState<"auto" | "add" | "crop" | null>(null);
  const loaded = useRef(false);
  const router = useRouter();

  const load = useCallback(async () => {
    try {
      const d = await api<BoardData>(`/api/boards/${id}`);
      setData(d);
      if (!loaded.current) {
        loaded.current = true;
        setS({ ...DEFAULT_SETTINGS, ...((d.board.poster as Partial<PosterSettings>) || {}) });
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  // Save settings a moment after the last change.
  useEffect(() => {
    if (!loaded.current || !data) return;
    setSaved("saving");
    const t = setTimeout(async () => {
      try {
        await api(`/api/boards/${id}`, { method: "PATCH", json: { poster: s } });
        setSaved("saved");
      } catch {
        setSaved("idle");
      }
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  const set = <K extends keyof PosterSettings>(k: K, v: PosterSettings[K]) => setS((o) => ({ ...o, [k]: v }));

  // Prizes in poster order (regular ones; the LAST ONE always has its own spot).
  const regular = useMemo(() => {
    if (!data) return [];
    const list = data.prizes.filter((p) => !p.is_last_one);
    const pos = new Map(s.order.map((pid, i) => [pid, i]));
    return [...list].sort((a, b) => (pos.get(a.id) ?? 1e6 + a.sort) - (pos.get(b.id) ?? 1e6 + b.sort));
  }, [data, s.order]);
  const lastPrizes = useMemo(() => data?.prizes.filter((p) => p.is_last_one) || [], [data]);

  const move = (pid: number, dir: -1 | 1) => {
    const ids = regular.map((p) => p.id);
    const i = ids.indexOf(pid), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    set("order", ids);
  };
  const sortByValue = () => set("order", [...regular].sort((a, b) => b.value - a.value).map((p) => p.id));

  const posterFor = useCallback(
    (sz: SizeId): PosterData | null => {
      if (!data) return null;
      const { board } = data;
      const dim = SIZES.find((x) => x.id === sz)!;
      const item = (p: (typeof data.prizes)[number]): PosterItem => ({
        id: p.id,
        number: p.number,
        name: p.name,
        value: p.value,
        photo: p.photo_id ? `/api/card-photos/${p.photo_id}` : null,
        pop: s.pop[String(p.id)]?.trim() || undefined,
      });
      const promo = [...(board.promos || [])].filter((x) => x.sp > 1 && x.price > 0).sort((a, b) => a.sp - b.sp)[0];
      // Cards that share a winning number are one prize (a group, "HIT 2 ใบ"): one slab, the cards
      // fanned inside it, one price for all of them. Placed where its first card is.
      const groups: PosterItem[] = [];
      for (const p of regular) {
        const g = p.number != null ? groups.find((x) => x.number === p.number) : undefined;
        if (!g) groups.push(item(p));
        else {
          g.extra = [...(g.extra || []), item(p)];
          g.value += p.value;
        }
      }
      const featured = Math.max(0, Math.min(5, s.featured, groups.length));
      return {
        w: dim.w,
        h: dim.h,
        theme: themeById(s.theme),
        s,
        pricePerSp: board.price_per_sp,
        totalSp: board.total_sp,
        buyback: board.buyback_amount,
        deal: promo ? { n: promo.sp, old: promo.sp * board.price_per_sp, now: promo.price, save: promo.sp * board.price_per_sp - promo.price } : null,
        hits: groups.length,
        top: groups.slice(0, featured),
        small: groups.slice(featured),
        lasts: lastPrizes.map(item),
      };
    },
    [data, s, regular, lastPrizes]
  );
  const poster = posterFor(size);

  // Preview: the poster at full size, scaled to the column width.
  const boxRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(600);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);
  const dim = SIZES.find((x) => x.id === size)!;
  const maxH = typeof window !== "undefined" ? window.innerHeight * 0.78 : 900;
  const scale = Math.min(boxW / dim.w, maxH / dim.h);


  const capture = async (sz: SizeId) => {
    const node = artRef.current!;
    await document.fonts.ready;
    await Promise.all([...node.querySelectorAll("img")].map((im) => im.decode().catch(() => {})));
    await nextFrame();
    const fontEmbedCSS = await getFontEmbedCSS(node);
    const d = SIZES.find((x) => x.id === sz)!;
    // Big prints can exceed what phones allow for one image: fall back to 2x there.
    const ratio = d.w * d.h * d.ratio * d.ratio > 16_000_000 && /iPhone|iPad|Android/i.test(navigator.userAgent) ? 2 : d.ratio;
    const url = await toPng(node, { width: d.w, height: d.h, pixelRatio: ratio, fontEmbedCSS, cacheBust: false });
    const a = document.createElement("a");
    const base = (data?.board.name || "board").replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "_");
    a.href = url;
    a.download = `${base}_${s.theme}_${sz}.png`;
    a.click();
  };
  const exportOne = async () => {
    setBusy("กำลังสร้างรูป...");
    try {
      await capture(size);
    } catch (e) {
      alert("สร้างรูปไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const exportAll = async () => {
    const was = size;
    try {
      for (const d of SIZES) {
        setBusy(`กำลังสร้าง ${d.name}...`);
        setSize(d.id);
        await nextFrame();
        await nextFrame();
        await capture(d.id);
      }
    } catch (e) {
      alert("สร้างรูปไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setSize(was);
      setBusy("");
    }
  };

  const draft = data?.board.status === "draft";
  const launch = async () => {
    if (!data) return;
    if (!confirm(`เปิดขาย "${data.board.name}"?\nหลังเปิดขายจะคีย์การจุ่มได้ ราคาและรางวัลใช้ตามที่ตั้งไว้ในโปสเตอร์นี้`)) return;
    setBusy("กำลังเปิดขาย...");
    try {
      await api(`/api/boards/${data.board.id}`, { method: "PATCH", json: { status: "open" } });
      router.push(`/boards/${data.board.id}`);
    } catch (e) {
      alert((e as Error).message);
      setBusy("");
    }
  };
  const noSales = !!data && !data.draws.some((d) => !d.voided);
  // Prices typed in the poster studio go straight to the board (the poster reads them from there).
  const [priceErr, setPriceErr] = useState("");
  const [dealDraft, setDealDraft] = useState<{ sp: number | null; price: number | null }>({ sp: null, price: null });
  const saveBoard = async (patch: Record<string, unknown>) => {
    setPriceErr("");
    try {
      await api(`/api/boards/${id}`, { method: "PATCH", json: patch });
      await load();
    } catch (e) {
      setPriceErr((e as Error).message);
      throw e;
    }
  };
  const savePrize = async (prizeId: number, value: number) => {
    setPriceErr("");
    try {
      await api(`/api/prizes/${prizeId}`, { method: "PATCH", json: { value } });
      await load();
    } catch (e) {
      setPriceErr((e as Error).message);
      throw e;
    }
  };
  const promosNow = data?.board.promos || [];
  const deal = [...promosNow].filter((x) => x.sp > 1 && x.price > 0).sort((a, b) => a.sp - b.sp)[0] || null;
  const saveDeal = async (sp: number | null, price: number | null) => {
    const others = promosNow.filter((x) => x !== deal);
    // Both boxes filled: the deal is set; one box still empty: wait for the other.
    if (sp && price) {
      if (sp < 2) return setPriceErr("ดีลต้องมีอย่างน้อย 2 SP");
      await saveBoard({ promos: [...others, { sp, price, label: `${sp} SP DEAL` }] });
      setDealDraft({ sp: null, price: null });
    } else if (deal) await saveBoard({ promos: others });
    else setDealDraft({ sp, price });
  };
  const respread = async () => {
    if (!data) return;
    if (!confirm("สุ่มเลขรางวัลใหม่ทั้งกระดาน ให้กระจายทุกช่วงและเลขท้ายไม่ซ้ำ?")) return;
    // Cards that share a number (a prize group) get one new number together.
    const groups = [...new Set(regular.map((p) => (p.number != null ? `n${p.number}` : `p${p.id}`)))];
    const nums = spreadNumbers(groups.length, data.board.total_sp);
    const numbers = Object.fromEntries(regular.map((p) => [String(p.id), nums[groups.indexOf(p.number != null ? `n${p.number}` : `p${p.id}`)]]));
    setBusy("กำลังสุ่มเลข...");
    try {
      await api(`/api/boards/${data.board.id}/renumber`, { method: "POST", json: { numbers } });
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  if (error) return <ErrorBox error={error} />;
  if (!data || !poster) return <div className="text-sm text-muted">กำลังโหลด...</div>;
  const { board } = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={draft ? "/" : `/boards/${board.id}`} className="text-xs text-muted hover:text-white">
            {draft ? "← หน้าแรก" : "← กลับไปกระดาน"}
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-bold">
            ทำกระดาน · {board.name}
            {draft && <span className="rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">ร่าง · ยังไม่เปิดขาย</span>}
          </h1>
          <div className="text-xs text-muted">
            เลือกธีม จัดลำดับรางวัล ใส่ POP แล้วบันทึกเป็นรูป · {saved === "saving" ? "กำลังบันทึก..." : saved === "saved" ? "บันทึกการตั้งค่าแล้ว" : ""}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {draft && (
            <button className="btn-ghost border-good/60 text-good" disabled={!!busy} onClick={launch}>
              ▶ เปิดขายกระดานนี้
            </button>
          )}
          <button className="btn-gold" disabled={!!busy} onClick={exportOne}>
            ⬇ บันทึกรูป ({dim.name})
          </button>
          <button className="btn-ghost" disabled={!!busy} onClick={exportAll}>
            ⬇ บันทึกครบ 4 ขนาด
          </button>
        </div>
      </div>
      {busy && <div className="rounded-lg border border-gold/50 bg-gold/10 px-3 py-2 text-sm text-gold">{busy}</div>}

      <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
        <div className="space-y-4">
          <div className="card space-y-3 p-4">
            <div className="label">เลย์เอาต์โปสเตอร์</div>
            <div className="grid grid-cols-2 gap-2">
              {(["circle", "showcase"] as const).map(layout => (
                <button type="button" key={layout} aria-pressed={posterLayout(s) === layout}
                  className="rounded-lg border border-line bg-panel2 px-2 py-2 text-sm aria-pressed:border-gold aria-pressed:bg-gold/10 aria-pressed:text-gold"
                  onClick={() => set("layout", layout)}>
                  {layout === "circle" ? "วงกลมกลาง" : "การ์ดเด่น · ราคาล่าง"}
                </button>
              ))}
            </div>
            <ThemePicker selected={palette} onSelect={t => {
              const autoTitle = palette.defaultTitle ?? DEFAULT_SETTINGS.title;
              const title = s.title === autoTitle ? (t.defaultTitle ?? DEFAULT_SETTINGS.title) : s.title;
              setS({ ...s, theme: t.id, title });
            }} />
            {palette.stickers && ["ซ้าย", "ขวา"].map((side, slot) => (
              <div key={side}>
                <div className="label mb-1">สติกเกอร์{side}</div>
                <div className="grid grid-cols-7 gap-1">
                  {["ซ่อน", ...palette.stickers!].map((name, i) => (
                    <button key={name} type="button" title={name} aria-label={name}
                      aria-pressed={stickerPair(s)[slot] === i - 1}
                      className="aspect-square rounded border border-line bg-panel2 p-1 text-xs aria-pressed:border-gold aria-pressed:bg-gold/20"
                      onClick={() => {
                        const pair = [...stickerPair(s)];
                        pair[slot] = i - 1;
                        set("decorations", { ...s.decorations, [s.theme]: pair });
                      }}>
                      {i ? <img loading="lazy" decoding="async" src={`/poster-themes/thumbs/${palette.kit}/${name}.webp`} alt="" className="w-full" /> : name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="label pt-1">ขนาด</div>
            <div className="grid grid-cols-2 gap-2">
              {SIZES.map((x) => (
                <button key={x.id} type="button" onClick={() => setSize(x.id)} className={`rounded-lg border px-2.5 py-2 text-sm ${size === x.id ? "border-gold bg-gold/10 text-gold" : "border-line bg-panel2 hover:border-muted"}`}>
                  {x.name}
                  <span className="block text-[11px] text-muted">
                    {x.w}×{x.h}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="card space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2">
                <span className="label">หัวข้อใหญ่</span>
                <input className="field" value={s.title} onChange={(e) => set("title", e.target.value)} />
              </label>
              {posterLayout(s) === "showcase" && (
                <label className="col-span-2">
                  <span className="label">ชื่อรุ่น (ไม่บังคับ)</span>
                  <input className="field" value={s.edition ?? (s.theme === "christmas" ? "Christmas Edition" : "")}
                    placeholder="เช่น Christmas Edition" onChange={(e) => set("edition", e.target.value)} />
                </label>
              )}
              <label className="col-span-2">
                <span className="label">ข้อความใต้หัวข้อ</span>
                <input className="field" value={s.subtitle} onChange={(e) => set("subtitle", e.target.value)} />
              </label>
              <label className="col-span-2">
                <span className="label">ชื่อร้าน {posterLayout(s) === "showcase" ? "(เหนือหัวข้อ)" : "(ในลูกบอล)"}</span>
                <input className="field" value={s.shop} placeholder="เช่น RANDAWORLD TCG" onChange={(e) => set("shop", e.target.value)} />
              </label>
              <label>
                <span className="label">รางวัลเด่นแถวบน</span>
                <select className="field" value={s.featured} onChange={(e) => set("featured", Number(e.target.value))}>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} ใบ
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
              {(
                [
                  ["allPsa10", "ALL PSA 10"],
                  ["showPrices", "ราคารางวัลเด่น"],
                  ["showLastPrice", "ราคา LAST ONE"],
                  ["showSave", "ป้าย SAVE"],
                  ["showBuyback", "Buyback"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="checkbox" checked={s[k]} onChange={(e) => set(k, e.target.checked)} />
                  {label}
                </label>
              ))}
            </div>
            {noSales ? (
              <div className="space-y-1.5 rounded-lg border border-line bg-panel2 p-2.5 text-xs">
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  <label className="flex items-center justify-between gap-2">
                    ราคา/SP
                    <NumBox className="w-24" value={board.price_per_sp} onSave={(n) => saveBoard({ price_per_sp: n || 0 })} />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    จำนวน SP
                    <NumBox className="w-24" value={board.total_sp} onSave={(n) => saveBoard({ total_sp: n || 0 })} />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    Buyback
                    <NumBox className="w-24" value={board.buyback_amount} onSave={(n) => saveBoard({ buyback_amount: n || 0 })} />
                  </label>
                  <span />
                  <label className="flex items-center justify-between gap-2">
                    ดีล (SP)
                    <NumBox className="w-24" placeholder="ไม่มี" value={deal?.sp ?? dealDraft.sp} onSave={(n) => saveDeal(n, deal?.price ?? dealDraft.price)} />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    ราคาดีล
                    <NumBox className="w-24" placeholder="ไม่มี" value={deal?.price ?? dealDraft.price} onSave={(n) => saveDeal(deal?.sp ?? dealDraft.sp, n)} />
                  </label>
                </div>
                {priceErr && <p className="text-hit">{priceErr}</p>}
                <p className="text-muted">แก้แล้วโปสเตอร์เปลี่ยนตามทันที · ดีลเว้นว่างได้ถ้าไม่มี (ลบช่องใดช่องหนึ่ง = เอาดีลออก)</p>
              </div>
            ) : (
              <div className="text-xs text-muted">
                ราคา {fmt(board.price_per_sp)}/SP · {board.total_sp} SP · Buyback {fmt(board.buyback_amount)} · กระดานนี้มีคนจุ่มแล้ว ราคาต่อ SP/ดีลแก้ที่หน้ากระดาน
              </div>
            )}
          </div>

          <div className="card space-y-2 p-4">
            <div className="flex items-center justify-between">
              <div className="label mb-0">ลำดับรางวัลบนกระดาน</div>
              <button type="button" className="text-xs text-gold hover:underline" onClick={sortByValue}>
                เรียงตามราคา
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.prizes.some((p) => !p.photo_id) && (
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setDbDialog("auto")}>
                  🔎 หารูปการ์ดอัตโนมัติ ({data.prizes.filter((p) => !p.photo_id).length})
                </button>
              )}
              <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setDbDialog("crop")}>
                ✂️ ตัดรูปจากรูปถ่ายรวม
              </button>
              <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setDbDialog("add")}>
                ＋ เพิ่มรางวัลจากฐานข้อมูลการ์ด
              </button>
              {noSales && regular.length > 0 && (
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" disabled={!!busy} onClick={respread}>
                  🎲 สุ่มเลขรางวัลใหม่
                </button>
              )}
              <Link href={`/boards/${board.id}?edit=1`} className="btn-ghost px-2.5 py-1 text-xs">
                ✎ แก้ราคา/รางวัล
              </Link>
            </div>
            <div className="space-y-1.5">
              {regular.map((p, i) => (
                <div key={p.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${i < s.featured ? "border-gold/60 bg-gold/5" : "border-line bg-panel2"}`}>
                  <PrizePhoto prizeId={p.id} prizeName={p.name} photoId={p.photo_id} onChanged={load} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      <span className="num mr-1 rounded bg-gold px-1 text-xs font-bold text-ink">{p.number ?? "-"}</span>
                      {p.name}
                    </div>
                    <div className="num flex items-center gap-1.5 text-xs text-muted">
                      {i < s.featured ? `★ อันดับ ${i + 1}` : ""}
                      <NumBox className="w-24" value={p.value} onSave={(n) => savePrize(p.id, n || 0)} />
                      <span>฿</span>
                    </div>
                  </div>
                  <input
                    className="field num w-20 px-2 py-1 text-xs"
                    placeholder="POP"
                    value={s.pop[String(p.id)] || ""}
                    onChange={(e) => set("pop", { ...s.pop, [String(p.id)]: e.target.value })}
                  />
                  <div className="flex flex-col">
                    <button type="button" className="px-1 text-xs text-muted hover:text-white disabled:opacity-30" disabled={i === 0} onClick={() => move(p.id, -1)}>
                      ▲
                    </button>
                    <button type="button" className="px-1 text-xs text-muted hover:text-white disabled:opacity-30" disabled={i === regular.length - 1} onClick={() => move(p.id, 1)}>
                      ▼
                    </button>
                  </div>
                </div>
              ))}
              {lastPrizes.map((lastPrize) => (
                <div key={lastPrize.id} className="flex items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-2 py-1.5">
                  <PrizePhoto prizeId={lastPrize.id} prizeName={lastPrize.name} photoId={lastPrize.photo_id} onChanged={load} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">🏆 LAST ONE · {lastPrize.name}</div>
                    <div className="num flex items-center gap-1.5 text-xs text-muted">
                      <NumBox className="w-24" value={lastPrize.value} onSave={(n) => savePrize(lastPrize.id, n || 0)} />
                      <span>฿</span>
                    </div>
                  </div>
                  <input
                    className="field num w-20 px-2 py-1 text-xs"
                    placeholder="POP"
                    value={s.pop[String(lastPrize.id)] || ""}
                    onChange={(e) => set("pop", { ...s.pop, [String(lastPrize.id)]: e.target.value })}
                  />
                </div>
              ))}
              {!regular.length && !lastPrizes.length && <div className="text-sm text-muted">กระดานนี้ยังไม่มีรางวัล</div>}
            </div>
            {priceErr && <p className="text-xs text-hit">{priceErr}</p>}
            <p className="text-xs text-muted">กด 📷 เพื่อใส่รูปการ์ด (ค้นจากคลังรูปของร้านหรืออัปโหลดใหม่) · ช่อง POP เว้นว่างได้</p>
          </div>
        </div>

        <div ref={boxRef} className="min-w-0">
          <div className="mx-auto overflow-hidden rounded-xl border border-line" style={{ width: dim.w * scale, height: dim.h * scale }}>
            <div style={{ width: dim.w, height: dim.h, transform: `scale(${scale})`, transformOrigin: "top left" }}>
              <PosterArt d={poster} nodeRef={artRef} />
            </div>
          </div>
        </div>
      </div>
      {dbDialog === "auto" && (
        <AutoPhotos prizes={data.prizes.filter((p) => !p.photo_id).map((p) => ({ id: p.id, name: p.name }))} onClose={() => setDbDialog(null)} onDone={load} />
      )}
      {dbDialog === "crop" && (
        <CropFromPhoto
          prizes={data.prizes}
          onClose={() => setDbDialog(null)}
          onDone={() => {
            setDbDialog(null);
            load();
          }}
        />
      )}
      {dbDialog === "add" && (
        <AddPrizeFromDb
          boardId={board.id}
          totalSp={board.total_sp}
          usedNumbers={data.prizes.map((p) => p.number).filter((n): n is number => n != null)}
          onClose={() => setDbDialog(null)}
          onDone={() => {
            setDbDialog(null);
            load();
          }}
        />
      )}
    </div>
  );
}

/** A number box that saves when you leave it or press Enter (only if the number changed). */
function NumBox({ value, onSave, className = "", placeholder }: { value: number | null; onSave: (n: number | null) => Promise<void> | void; className?: string; placeholder?: string }) {
  const [t, setT] = useState(value == null ? "" : String(value));
  const [saving, setSaving] = useState(false);
  useEffect(() => setT(value == null ? "" : String(value)), [value]);
  const commit = async () => {
    const clean = t.replace(/[^\d]/g, "");
    const n = clean ? Number(clean) : null;
    if (n === value) return setT(value == null ? "" : String(value));
    setSaving(true);
    try {
      await onSave(n);
    } catch {
      setT(value == null ? "" : String(value));
    }
    setSaving(false);
  };
  return (
    <input
      className={`field num px-2 py-1 text-xs ${saving ? "opacity-50" : ""} ${className}`}
      inputMode="numeric"
      placeholder={placeholder}
      value={t ? Number(t.replace(/[^\d]/g, "") || 0).toLocaleString() : ""}
      onChange={(e) => setT(e.target.value.replace(/[^\d]/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}
