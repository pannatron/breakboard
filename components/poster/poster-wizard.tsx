"use client";
// New poster, starting from what the shop actually has:
// 1. photos of the real cards and/or a typed list, plus an optional note for the AI
//    ("top row is No.37, 29, 99 · Mew 190,000 · Pikachu is the LAST ONE · 14,900/SP");
// 2. check the list: names, prices, numbers, order. Every card gets a clean picture from the card
//    database or the web; when none is found the shop is told, and the crop from their own photo
//    is used instead;
// 3. the poster studio.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/components/ui";
import { prizeFallbackName, spreadNumbers } from "@/lib/calc";
import { cropData } from "@/components/board/crop-from-photo";
import { Modal, searchTextFor, shrinkImage } from "@/components/board/card-db-dialogs";
import { findPicture } from "@/lib/find-picture";
import { WebImageSearch } from "@/components/board/web-image-search";
import { CardDbSearch } from "@/components/board/card-db-search";
import { cardImageData, cardLabel, type DbCard } from "@/lib/carddb";

type Pic = { data: string; from: "db" | "web" | "photo" | "upload" | "picked"; note?: string };
type Item = {
  key: number;
  name: string;
  value: number | null;
  number: number | null;
  last: boolean;
  searchJa: string;
  searchEn: string;
  setEn?: string;
  group?: number | null; // the prize it belongs to ("No." in the shop's list); cards of one prize share the winning number
  cardNumber: string;
  year: number | null;
  cardLang: string;
  found?: Pic | null; // undefined = still looking, null = nothing found
  stage?: string; // what the search is doing right now, shown under the picture
  crop?: Pic; // the card cut from the shop's own photo
  use: "found" | "crop" | "upload";
  upload?: Pic;
};
type Settings = { price_per_sp: number | null; total_sp: number | null; buyback: number | null; deal_sp: number | null; deal_price: number | null };

let nextKey = 1;
const fmtN = (n: number | null) => (n == null ? "" : n.toLocaleString());
const parseN = (s: string) => {
  const d = s.replace(/[^\d]/g, "");
  return d ? Number(d) : null;
};

function picOf(it: Item): Pic | undefined {
  if (it.use === "upload" && it.upload) return it.upload;
  if (it.use === "crop" && it.crop) return it.crop;
  return it.found || it.crop || it.upload || undefined;
}

export function PosterWizard() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  // Each photo is kept loaded here, not only on screen: the cards are cut from it after step 1 is gone.
  const [photos, setPhotos] = useState<{ url: string; name: string; img: HTMLImageElement }[]>([]);
  const [list, setList] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [st, setSt] = useState<Settings>({ price_per_sp: null, total_sp: 100, buyback: null, deal_sp: null, deal_price: null });
  const [name, setName] = useState("POKEMON HITS PSA 10");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [thinking, setThinking] = useState(false);
  // The AI is still sending cards (the list fills in while it works).
  const [aiRunning, setAiRunning] = useState(false);
  const aiLive = useRef(false);
  // The shop's card list as a file: a PDF or a picture of the price table.
  const [docs, setDocs] = useState<{ name: string; data: string }[]>([]);
  const [choosing, setChoosing] = useState<number | null>(null);

  // Free the photos when leaving the page (not on every change: the earlier ones are still in use).
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  // Last poster's prices as a starting point.
  useEffect(() => {
    api<{ board: { price_per_sp: number; total_sp: number; buyback_amount: number; promos: { sp: number; price: number }[] } }[] | { boards?: unknown[] }>(`/api/boards`)
      .then((r) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const arr: any[] = Array.isArray(r) ? r : ((r as any).boards as any[]) || [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const b: any = arr.map((x) => x.board || x).sort((a, c) => (c.id || 0) - (a.id || 0))[0];
        if (!b) return;
        const deal = (b.promos || []).filter((p: { sp: number; price: number }) => p.sp > 1 && p.price > 0)[0];
        setSt((s) => ({
          price_per_sp: s.price_per_sp ?? b.price_per_sp ?? null,
          total_sp: b.total_sp || s.total_sp,
          buyback: s.buyback ?? b.buyback_amount ?? null,
          deal_sp: s.deal_sp ?? deal?.sp ?? null,
          deal_price: s.deal_price ?? deal?.price ?? null,
        }));
      })
      .catch(() => {});
  }, []);

  const addPhotos = (files: FileList | File[] | null) => {
    const fs = [...(files || [])].filter((f) => f.type.startsWith("image/"));
    setPhotos((p) =>
      [
        ...p,
        ...fs.map((f) => {
          const url = URL.createObjectURL(f);
          const img = new Image();
          img.src = url;
          return { url, name: f.name, img };
        }),
      ].slice(0, 4),
    );
  };
  useEffect(() => {
    if (step !== 1) return;
    const paste = (e: ClipboardEvent) => {
      const fs = [...(e.clipboardData?.files || [])];
      if (fs.length) addPhotos(fs);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [step]);

  const setStage = (key: number, stage: string) => setItems((x) => x.map((y) => (y.key === key && y.found === undefined ? { ...y, stage } : y)));
  const lookFor = (key: number, it: Item) => {
    setItems((x) => x.map((y) => (y.key === key ? { ...y, found: undefined, stage: "เริ่มหา..." } : y)));
    findPicture(it, it.crop?.data, (stage) => setStage(key, stage))
      .then((f) => setItems((x) => x.map((y) => (y.key === key ? { ...y, found: f, use: f ? "found" : y.crop ? "crop" : y.use } : y))))
      .catch(() => setItems((x) => x.map((y) => (y.key === key ? { ...y, found: null } : y))));
  };

  type PlanCard = { photo: number | null; box: number[] | null; name: string; searchJa: string; searchEn: string; setEn?: string; cardNumber: string; year: number | null; cardLang: string; number: number | null; group?: number | null; value: number | null; last: boolean };
  const plan = async () => {
    setErr("");
    setThinking(true);
    setItems([]);
    aiLive.current = true;
    setAiRunning(true);
    // Pictures are looked for while the AI is still writing the list, three at a time.
    const queue: Item[] = [];
    const worker = async () => {
      while (aiLive.current || queue.length) {
        const it = queue.shift();
        if (!it) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        setStage(it.key, "เริ่มหา...");
        const f = await findPicture(it, it.crop?.data, (stage) => setStage(it.key, stage)).catch(() => null);
        setItems((x) => x.map((y) => (y.key === it.key ? { ...y, found: f, use: f ? "found" : y.crop ? "crop" : y.use } : y)));
      }
    };
    const workers = Promise.all([worker(), worker(), worker()]);
    let got = 0;
    let hits = 0;
    try {
      // A smaller copy of each photo is plenty for finding slabs and reading labels.
      await Promise.all(photos.map((p) => p.img.decode().catch(() => {})));
      const small = photos.map((p) => {
        const im = p.img;
        const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
        const cv = document.createElement("canvas");
        cv.width = Math.round(im.naturalWidth * k);
        cv.height = Math.round(im.naturalHeight * k);
        cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
        return cv.toDataURL("image/jpeg", 0.88);
      });
      const res = await fetch(`/api/card-db/poster-plan`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ photos: small, docs: docs.map((d) => d.data), list, note }),
      });
      if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `AI ทำงานไม่สำเร็จ (${res.status})`);
      // The answer comes line by line: settings, then one card at a time.
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const m = JSON.parse(line) as { settings?: Settings; card?: PlanCard; done?: boolean; error?: string };
          if (m.error) throw new Error(m.error);
          if (m.settings) {
            const v = m.settings;
            setSt((o) => ({
              price_per_sp: v.price_per_sp ?? o.price_per_sp,
              total_sp: v.total_sp ?? o.total_sp,
              buyback: v.buyback ?? o.buyback,
              deal_sp: v.deal_sp ?? o.deal_sp,
              deal_price: v.deal_price ?? o.deal_price,
            }));
          }
          if (m.card) {
            const c = m.card;
            let crop: Pic | undefined;
            const im = c.photo != null ? photos[c.photo]?.img : null;
            if (im && c.box) {
              const [y0, x0, y1, x1] = c.box;
              const W = im.naturalWidth, H = im.naturalHeight;
              crop = { data: cropData(im, { x: (x0 / 1000) * W, y: (y0 / 1000) * H, w: ((x1 - x0) / 1000) * W, h: ((y1 - y0) / 1000) * H }, true), from: "photo" };
            }
            const it: Item = { key: nextKey++, name: c.name, value: c.value, number: c.number, last: c.last, searchJa: c.searchJa, searchEn: c.searchEn, setEn: c.setEn || "", group: c.group ?? null, cardNumber: c.cardNumber, year: c.year, cardLang: c.cardLang, crop, use: "found" };
            got++;
            if (!c.last) hits++;
            setItems((x) => [...x, it]);
            queue.push(it);
            // Show the list as soon as the first card is in.
            if (got === 1) {
              setStep(2);
              setThinking(false);
            }
          }
        }
      }
      if (!got) throw new Error("AI ไม่เจอการ์ด ลองรูปที่ชัดกว่านี้ หรือพิมพ์รายการเอง");
      setName(`POKEMON ${hits} HITS PSA 10`);
    } catch (e) {
      setErr((e as Error).message);
      if (!got) setStep(1);
    }
    aiLive.current = false;
    setAiRunning(false);
    setThinking(false);
    await workers;
  };

  const addDocs = async (files: FileList | null) => {
    for (const f of [...(files || [])]) {
      if (f.type === "application/pdf") {
        if (f.size > 7_000_000) {
          setErr(`ไฟล์ ${f.name} ใหญ่เกินไป (ไม่เกิน 7 MB)`);
          continue;
        }
        const data = await new Promise<string>((ok) => {
          const r = new FileReader();
          r.onload = () => ok(String(r.result));
          r.readAsDataURL(f);
        });
        setDocs((d) => [...d, { name: f.name, data }].slice(0, 3));
      } else if (f.type.startsWith("image/")) {
        const data = await shrinkImage(f, 1800);
        setDocs((d) => [...d, { name: f.name, data }].slice(0, 3));
      }
    }
  };

  const set = (key: number, patch: Partial<Item>) => setItems((x) => x.map((y) => (y.key === key ? { ...y, ...patch } : y)));
  const move = (key: number, d: -1 | 1) =>
    setItems((x) => {
      const i = x.findIndex((y) => y.key === key);
      const j = i + d;
      if (j < 0 || j >= x.length) return x;
      const n = [...x];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  // A board can have several LAST ONE prizes (all go to whoever buys the final SP).
  const setLast = (key: number, on: boolean) => set(key, on ? { last: true, number: null } : { last: false });
  // Cards of one prize (same "รางวัลที่", or already the same number) are won together and share a number.
  const groupKey = (i: Item) => (i.group != null ? `g${i.group}` : i.number ? `n${i.number}` : `k${i.key}`);
  const sortByValue = () =>
    setItems((x) => {
      const sum = new Map<string, number>();
      for (const i of x) if (!i.last) sum.set(groupKey(i), (sum.get(groupKey(i)) || 0) + (i.value || 0));
      const val = (i: Item) => (i.last ? 0 : sum.get(groupKey(i)) || 0);
      return x
        .map((i, idx) => ({ i, idx }))
        .sort((a, b) => Number(a.i.last) - Number(b.i.last) || val(b.i) - val(a.i) || groupKey(a.i).localeCompare(groupKey(b.i)) || a.idx - b.idx)
        .map(({ i }) => i);
    });
  const fillNumbers = () => {
    const total = st.total_sp || 100;
    const regularNow = items.filter((i) => !i.last);
    // A prize whose cards already have a number keeps it; the others get one each.
    const known = new Map<string, number>();
    for (const i of regularNow) if (i.number && !known.has(groupKey(i))) known.set(groupKey(i), i.number);
    const used = new Set(known.values());
    const needKeys = [...new Set(regularNow.filter((i) => !known.has(groupKey(i))).map(groupKey))];
    const free = spreadNumbers(needKeys.length, total).map((n) => {
      // Step to the nearest free number when the spread lands on one the shop already chose.
      for (let d = 0; d < total; d++) for (const c of [n + d, n - d]) if (c >= 1 && c <= total && !used.has(c)) return used.add(c), c;
      return n;
    });
    needKeys.forEach((k, idx) => known.set(k, free[idx]));
    setItems((x) => x.map((y) => (!y.last && !y.number ? { ...y, number: known.get(groupKey(y)) ?? null } : y)));
  };
  /** Winning numbers in list order: 1, 2, 3… one per prize (cards of one prize share it). */
  const sequenceNumbers = () => {
    if (items.some((i) => !i.last && i.number) && !confirm("ใส่เลขรางวัลเรียง 1, 2, 3… ตามลำดับในรายการ แทนเลขที่มีอยู่?")) return;
    const order: string[] = [];
    for (const i of items) if (!i.last && !order.includes(groupKey(i))) order.push(groupKey(i));
    // A prize keyed by its old number must not follow that number, only its place in the list.
    setItems((x) => x.map((y) => (y.last ? y : { ...y, number: order.indexOf(groupKey(y)) + 1 })));
  };
  /** Changing "รางวัลที่": join that prize's number when its other cards have one. */
  const setGroup = (key: number, group: number | null) =>
    setItems((x) => {
      const mate = group != null ? x.find((y) => y.key !== key && !y.last && y.group === group && y.number) : undefined;
      return x.map((y) => (y.key === key ? { ...y, group, ...(mate ? { number: mate.number } : {}) } : y));
    });
  const upload = async (key: number, f?: File | null) => {
    if (!f || !f.type.startsWith("image/")) return;
    set(key, { upload: { data: await shrinkImage(f), from: "upload" }, use: "upload" });
  };

  // Checks before the poster is made.
  const regular = items.filter((i) => !i.last);
  const nums = regular.map((i) => i.number).filter((n): n is number => !!n);
  // Same number on several cards = one prize group. Cards of one "รางวัลที่" must share a number.
  const groupsByNumber = new Map<number, Item[]>();
  for (const i of regular) if (i.number) groupsByNumber.set(i.number, [...(groupsByNumber.get(i.number) || []), i]);
  const splitGroups = [...new Set(regular.filter((i) => i.group != null).map((i) => i.group!))].filter(
    (g) => new Set(regular.filter((i) => i.group === g).map((i) => i.number ?? 0)).size > 1,
  );
  const total = st.total_sp || 0;
  const problems: string[] = [];
  if (!items.length) problems.push("ยังไม่มีการ์ด");
  if (regular.some((i) => !i.number)) problems.push(`ยังไม่มีเลขรางวัล ${regular.filter((i) => !i.number).length} ใบ (กด 🎲 สุ่มเลขที่ว่าง)`);
  if (splitGroups.length) problems.push(`รางวัลที่ ${splitGroups.join(", ")} มีการ์ดหลายใบแต่เลขไม่ตรงกัน (การ์ดในรางวัลเดียวกันต้องใช้เลขเดียวกัน)`);
  if (nums.some((n) => n > total)) problems.push(`มีเลขรางวัลเกินจำนวน SP (${total})`);
  if (!st.price_per_sp) problems.push("ยังไม่ได้ใส่ราคา/SP");
  const warnings: string[] = [];
  const multi = [...groupsByNumber].filter(([, l]) => l.length > 1);
  if (multi.length) warnings.push(`รางวัลกลุ่ม (จับได้เลขนี้ได้ทุกใบ): ${multi.map(([n, l]) => `เลข ${n} = ${l.length} ใบ`).join(", ")}`);
  const noPrice = items.filter((i) => !i.value);
  if (noPrice.length) warnings.push(`ยังไม่มีราคา ${noPrice.length} ใบ: ${noPrice.map((i) => i.name.trim() || prizeFallbackName(i.number, i.last)).join(", ")}`);
  const notFound = items.filter((i) => i.found === null);
  if (notFound.length) warnings.push(`หารูปการ์ดไม่เจอ ${notFound.length} ใบ: ${notFound.map((i) => i.name.trim() || prizeFallbackName(i.number, i.last)).join(", ")}${notFound.some((i) => i.crop) ? " (ใช้รูปถ่ายจริงแทน)" : ""}`);
  const looking = items.filter((i) => i.found === undefined).length;

  const create = async () => {
    setErr("");
    setBusy("กำลังสร้างโปสเตอร์...");
    try {
      const body = {
        name: name.trim() || "POKEMON HITS",
        price_per_sp: st.price_per_sp || 0,
        total_sp: total,
        buyback_amount: st.buyback || 0,
        sellback_pct: 0,
        base_card_cost: 0,
        promos: st.deal_sp && st.deal_price && st.deal_sp > 1 ? [{ sp: st.deal_sp, price: st.deal_price, label: `${st.deal_sp} SP DEAL` }] : [],
        status: "draft",
        source: { mode: "poster-wizard" },
        prizes: items.map((i) => ({ number: i.last ? null : i.number, name: i.name.trim(), value: i.value || 0, is_last_one: i.last })),
      };
      const { id } = await api<{ id: number }>(`/api/boards`, { method: "POST", json: body });
      const d = await api<{ prizes: { id: number; number: number | null; is_last_one: boolean }[] }>(`/api/boards/${id}`);
      let n = 0;
      const withPic = items.filter((i) => picOf(i));
      // LAST ONE prizes have no number: match them to the saved ones in the same order.
      const savedLasts = d.prizes.filter((x) => x.is_last_one);
      const lastIndex = new Map(items.filter((i) => i.last).map((i, k) => [i.key, k]));
      // Several cards can share a number (a prize group): match them to the saved prizes of that
      // number in list order, so each card keeps its own picture.
      const savedByNumber = new Map<number, typeof d.prizes>();
      for (const x of d.prizes) if (!x.is_last_one && x.number != null) savedByNumber.set(x.number, [...(savedByNumber.get(x.number) || []), x]);
      const nthOfNumber = new Map(items.filter((i) => !i.last && i.number != null).map((i) => [i.key, 0]));
      {
        const seen = new Map<number, number>();
        for (const i of items) if (!i.last && i.number != null) {
          const k = seen.get(i.number) || 0;
          nthOfNumber.set(i.key, k);
          seen.set(i.number, k + 1);
        }
      }
      for (const it of withPic) {
        setBusy(`กำลังใส่รูปการ์ด ${++n}/${withPic.length}`);
        const p = it.last ? savedLasts[lastIndex.get(it.key) ?? -1] : savedByNumber.get(it.number ?? -1)?.[nthOfNumber.get(it.key) ?? 0];
        if (!p) continue;
        const ph = await api<{ id: number }>(`/api/card-photos`, { method: "POST", json: { name: it.name.trim() || prizeFallbackName(it.number, it.last), data: picOf(it)!.data } });
        await api(`/api/prizes/${p.id}`, { method: "PATCH", json: { photo_id: ph.id } });
      }
      router.push(`/boards/${id}/poster`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  };

  if (step === 1 && thinking) return <Thinking photos={photos.length} docs={docs.length} />;
  if (step === 1)
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">ทำโปสเตอร์ใหม่</h1>
          <p className="text-sm text-muted">ใส่รูปการ์ดจริงที่ถ่ายไว้ หรือพิมพ์รายการการ์ด (ใช้ทั้งสองอย่างได้) แล้วให้ AI จัดรายการให้ เดี๋ยวค่อยตรวจและแก้ในขั้นต่อไป</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card space-y-3 p-4">
            <div className="font-semibold">📸 รูปการ์ดจริง</div>
            <label
              className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line p-6 text-center text-sm hover:border-gold"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addPhotos(e.dataTransfer.files);
              }}
            >
              <span className="text-2xl">📷</span>
              <span>ลากรูปมาวาง คลิกเลือก หรือกด Ctrl/⌘+V (ได้ถึง 4 รูป)</span>
              <span className="text-xs text-muted">ถ่ายตรงๆ ให้เห็นป้าย PSA ชัด ไม่สะท้อนแสง · ไฟล์จากกล้องคมที่สุด</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />
            </label>
            {!!photos.length && (
              <div className="flex flex-wrap gap-2">
                {photos.map((p, i) => (
                  <div key={p.url} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.url}
                      alt=""
                      className="h-28 w-auto rounded-lg border border-line object-contain"
                    />
                    <button
                      type="button"
                      className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs text-white"
                      onClick={() => {
                        URL.revokeObjectURL(p.url);
                        setPhotos((x) => x.filter((_, j) => j !== i));
                      }}
                      aria-label="เอารูปออก"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card space-y-3 p-4">
            <div className="font-semibold">📄 รายการการ์ด (ไม่บังคับ)</div>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-3 text-sm hover:border-gold">
              📎 แนบไฟล์รายการ (PDF หรือรูปตารางราคา)
              <input type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={(e) => (addDocs(e.target.files), (e.target.value = ""))} />
            </label>
            {docs.map((d, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg bg-panel2 px-2 py-1 text-xs">
                <span className="truncate">📄 {d.name}</span>
                <button className="text-muted hover:text-hit" onClick={() => setDocs((x) => x.filter((_, j) => j !== i))} aria-label="เอาไฟล์ออก">
                  ✕
                </button>
              </div>
            ))}
            <div className="text-xs text-muted">หรือพิมพ์/วางรายการเอง:</div>
            <textarea
              className="field min-h-[9rem] w-full text-sm"
              value={list}
              onChange={(e) => setList(e.target.value)}
              placeholder={"วางลิสต์ที่จดไว้ได้เลย เช่น\nมิว ex 024/020 1st ed 190,000\nลิซาร์ดอน G LV.X 002 130,000\nปิกาจู ทีมญี่ปุ่น 050/XY-P (last one) 130,000"}
            />
          </div>
        </div>
        <div className="card space-y-2 p-4">
          <div className="font-semibold">💬 บอก AI (ไม่บังคับ)</div>
          <textarea
            className="field min-h-[4.5rem] w-full text-sm"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เช่น แถวบนซ้ายไปขวาเบอร์ 37, 29, 99 · มิวราคา 190,000 · ปิกาจูทีมญี่ปุ่นเป็น Last One · 14,900/SP 100 SP ดีล 3 SP 43,500 Buyback 1,000"
          />
          <p className="text-xs text-muted">AI ใช้เลขรางวัลและราคาตามที่บอกเท่านั้น ไม่เดาราคาเอง ส่วนที่ไม่ได้บอกจะเว้นว่างให้กรอกในขั้นต่อไป</p>
        </div>
        {err && <p className="text-sm text-hit">{err}</p>}
        {busy && <p className="text-sm text-gold">{busy}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-gold" disabled={!!busy || (!photos.length && !docs.length && !list.trim())} onClick={plan}>
            🤖 ให้ AI จัดรายการ →
          </button>
          <button
            className="btn-ghost"
            disabled={!!busy}
            onClick={() => {
              setItems([{ key: nextKey++, name: "", value: null, number: null, last: false, searchJa: "", searchEn: "", cardNumber: "", year: null, cardLang: "ja", found: null, use: "found" }]);
              setStep(2);
            }}
          >
            ข้าม AI กรอกเองทั้งหมด
          </button>
          <Link href="/boards/new?poster=1&classic=1" className="ml-auto text-xs text-muted hover:text-gold">
            มีโปสเตอร์หรือตารางอยู่แล้ว? ใช้แบบอ่านโปสเตอร์/ตาราง
          </Link>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">ตรวจรายการการ์ด</h1>
          <p className="text-sm text-muted">แก้ชื่อ ราคา เลขรางวัล และลำดับได้เลย ลำดับนี้คือลำดับบนโปสเตอร์ (บนสุด = ใบเด่นอันดับ 1)</p>
        </div>
        <button className="btn-ghost text-xs" onClick={() => setStep(1)} disabled={!!busy}>
          ← กลับไปแก้รูป/ข้อความ
        </button>
      </div>

      <div className="card grid gap-3 p-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
        <label className="space-y-1 sm:col-span-3 lg:col-span-1">
          <span className="text-xs text-muted">ชื่อกระดาน</span>
          <input className="field w-full" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {(
          [
            ["price_per_sp", "ราคา/SP"],
            ["total_sp", "จำนวน SP"],
            ["buyback", "Buyback"],
            ["deal_sp", "ดีล (SP)"],
            ["deal_price", "ราคาดีล"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="space-y-1">
            <span className="text-xs text-muted">{label}</span>
            <input className="field num w-full" inputMode="numeric" value={fmtN(st[k])} placeholder={k.startsWith("deal") ? "ไม่มี" : ""} onChange={(e) => setSt((s) => ({ ...s, [k]: parseN(e.target.value) }))} />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost px-2.5 py-1 text-xs" onClick={sortByValue}>
          เรียงตามราคา
        </button>
        <button className="btn-ghost px-2.5 py-1 text-xs" onClick={fillNumbers} disabled={!regular.some((i) => !i.number)}>
          🎲 สุ่มเลขที่ว่าง
        </button>
        <button className="btn-ghost px-2.5 py-1 text-xs" onClick={sequenceNumbers} disabled={!regular.length} title="เลขรางวัล 1, 2, 3… ตามลำดับในรายการ การ์ดที่อยู่รางวัลเดียวกันได้เลขเดียวกัน">
          🔢 ใส่เลขเรียง 1, 2, 3…
        </button>
        <button
          className="btn-ghost px-2.5 py-1 text-xs"
          onClick={() => setItems((x) => [...x, { key: nextKey++, name: "", value: null, number: null, last: false, searchJa: "", searchEn: "", cardNumber: "", year: null, cardLang: "ja", found: null, use: "found" }])}
        >
          ＋ เพิ่มการ์ด
        </button>
      </div>
      {aiRunning && (
        <div className="card flex items-center gap-3 border-gold/60 p-3 text-sm">
          <div className="bb-ball shrink-0" style={{ width: 30, height: 30, boxShadow: "0 0 0 2px #111" }} />
          <div>
            <b className="text-gold">AI ยังจัดรายการอยู่</b> · ได้แล้ว {items.length} ใบ การ์ดจะขึ้นมาเรื่อยๆ และเริ่มหารูปให้ทันที
          </div>
        </div>
      )}
      {looking > 0 && (
        <div className="card flex items-center gap-3 p-3 text-sm">
          <div className="bb-ball shrink-0" style={{ width: 30, height: 30, boxShadow: "0 0 0 2px #111" }} />
          <div className="flex-1 space-y-1.5">
            <div>
              กำลังหารูปการ์ด… ได้แล้ว {items.length - looking}/{items.length} ใบ
            </div>
            <div className="bb-bar">
              <span style={{ width: `${((items.length - looking) / Math.max(1, items.length)) * 100}%` }} />
            </div>
          </div>
        </div>
      )}
      {choosing != null && (() => {
        const it = items.find((x) => x.key === choosing);
        if (!it) return null;
        return (
          <PicChooser
            item={it}
            onClose={() => setChoosing(null)}
            onPick={(pic) => {
              set(it.key, pic.from === "photo" ? { use: "crop" } : { upload: pic, use: "upload" });
              setChoosing(null);
            }}
          />
        );
      })()}

      <div className="space-y-2">
        {items.map((it, i) => {
          const pic = picOf(it);
          return (
            <div key={it.key} className={`card flex flex-wrap items-center gap-3 p-2.5 ${it.last ? "border-gold/70 bg-gold/5" : ""}`}>
              <div className="flex flex-col items-center gap-1">
                <div className={`relative grid h-24 w-[4.4rem] place-items-center overflow-hidden rounded-md border ${it.found === undefined ? "border-gold/60" : it.found === null && !pic ? "border-hit" : "border-line"} bg-panel2`}>
                  {pic ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pic.data} alt={it.name} className={`h-full w-full object-cover ${it.found === undefined ? "opacity-35 blur-[1px]" : ""}`} />
                  ) : it.found !== undefined ? (
                    <span className="px-1 text-center text-[10px] text-hit">ไม่เจอรูป</span>
                  ) : null}
                  {it.found === undefined && (
                    // Still looking: a moving skeleton over the card (over the slab photo too, when there is one).
                    <div className="absolute inset-0 grid place-items-center">
                      <div className={`absolute inset-0 ${pic ? "opacity-70" : ""}`}>
                        <div className="bb-skel h-full w-full" />
                      </div>
                      <div className="bb-ball relative" style={{ width: 22, height: 22, boxShadow: "0 0 0 2px #111" }} />
                    </div>
                  )}
                </div>
                <div className="text-center text-[10px] leading-tight text-muted">
                  {it.found === undefined ? <span className="text-gold">{it.stage || "รอคิว..."}</span> : pic?.from === "db" ? "ฐานข้อมูล" : pic?.from === "web" ? `เว็บ · ${pic.note}` : pic?.from === "photo" ? <span className="text-hit">ไม่เจอรูป · ใช้รูปถ่าย</span> : pic?.from === "upload" ? "รูปที่อัปโหลด" : pic?.from === "picked" ? `เลือกเอง${pic.note ? ` · ${pic.note}` : ""}` : ""}
                </div>
              </div>
              <div className="min-w-[14rem] flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">{i + 1}.</span>
                  <input className="field w-full text-sm font-medium" value={it.name} placeholder="ชื่อการ์ด (ไม่ใส่ก็ได้) เช่น CHARIZARD G LV.X 2009 #002" onChange={(e) => set(it.key, { name: e.target.value })} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1">
                    ราคา
                    <input className={`field num w-28 px-2 py-1 ${!it.value ? "border-hit/70" : ""}`} inputMode="numeric" value={fmtN(it.value)} placeholder="ใส่ราคา" onChange={(e) => set(it.key, { value: parseN(e.target.value) })} />
                  </label>
                  {!it.last && (
                    <label className="flex items-center gap-1">
                      เลข
                      <input className={`field num w-16 px-2 py-1 ${it.number && (groupsByNumber.get(it.number)?.length || 0) > 1 ? "border-gold text-gold" : ""}`} inputMode="numeric" value={it.number ?? ""} placeholder="-" onChange={(e) => set(it.key, { number: parseN(e.target.value) })} />
                    </label>
                  )}
                  {!it.last && (
                    <label className="flex items-center gap-1" title="ลำดับรางวัล (No. ในรายการ) การ์ดที่อยู่รางวัลเดียวกัน เช่น HIT 2 ใบ ใส่เลขนี้เหมือนกัน แล้วจะได้เลขรางวัลเดียวกัน">
                      รางวัลที่
                      <input className="field num w-12 px-2 py-1" inputMode="numeric" value={it.group ?? ""} placeholder="-" onChange={(e) => setGroup(it.key, parseN(e.target.value))} />
                    </label>
                  )}
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={it.last} onChange={(e) => setLast(it.key, e.target.checked)} />
                    LAST ONE
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {it.found && it.crop && (
                    <button className="btn-ghost px-2 py-0.5" onClick={() => set(it.key, { use: it.use === "crop" ? "found" : "crop" })}>
                      {it.use === "crop" ? "ใช้รูปที่หาเจอ" : "ใช้รูปถ่ายจริงแทน"}
                    </button>
                  )}
                  <button className="btn-gold px-2 py-0.5" disabled={!it.name.trim()} onClick={() => setChoosing(it.key)}>
                    🖼 เลือกรูปอื่น
                  </button>
                  <button className="btn-ghost px-2 py-0.5" disabled={it.found === undefined || !it.name.trim()} onClick={() => lookFor(it.key, { ...it, searchJa: it.searchJa || it.name })}>
                    🔎 หาอัตโนมัติอีกครั้ง
                  </button>
                  <label className="btn-ghost cursor-pointer px-2 py-0.5">
                    ⬆ อัปโหลดรูป
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(it.key, e.target.files?.[0])} />
                  </label>
                  {it.searchJa && <span className="text-muted">คำค้น: {it.searchJa}</span>}
                </div>
              </div>
              <div className="flex flex-col">
                <button className="px-1 text-xs text-muted hover:text-white disabled:opacity-30" disabled={i === 0} onClick={() => move(it.key, -1)} aria-label="ขึ้น">
                  ▲
                </button>
                <button className="px-1 text-xs text-muted hover:text-hit" onClick={() => setItems((x) => x.filter((y) => y.key !== it.key))} aria-label="ลบ">
                  ✕
                </button>
                <button className="px-1 text-xs text-muted hover:text-white disabled:opacity-30" disabled={i === items.length - 1} onClick={() => move(it.key, 1)} aria-label="ลง">
                  ▼
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {(problems.length > 0 || warnings.length > 0) && (
        <div className="card space-y-1 p-3 text-sm">
          {problems.map((p) => (
            <p key={p} className="text-hit">
              ✗ {p}
            </p>
          ))}
          {warnings.map((p) => (
            <p key={p} className="text-gold">
              ⚠ {p}
            </p>
          ))}
        </div>
      )}
      {err && <p className="text-sm text-hit">{err}</p>}
      {busy && <p className="text-sm text-gold">{busy}</p>}
      <div className="flex justify-end">
        <button className="btn-gold" disabled={!!busy || aiRunning || problems.length > 0} onClick={create}>
          {aiRunning ? "รอ AI จัดรายการให้เสร็จก่อน" : `${looking ? `รอหารูปอีก ${looking} ใบ หรือ ` : ""}ไปแต่งโปสเตอร์ →`}
        </button>
      </div>
    </div>
  );
}

/** While the AI reads the photos: a big rolling ball, the step it's on and how long it has taken. */
function Thinking({ photos, docs }: { photos: number; docs: number }) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSec((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const steps = [
    photos ? "ส่งรูปการ์ดให้ AI" : "ส่งรายการให้ AI",
    ...(docs ? ["อ่านไฟล์รายการ (ชื่อ ราคา ราคา/SP ดีล Buyback)"] : []),
    ...(photos ? ["หาการ์ดทุกใบในรูป และอ่านป้าย PSA"] : []),
    "เริ่มส่งการ์ดทีละใบ (จะขึ้นหน้าตรวจรายการทันทีที่ได้ใบแรก)",
  ];
  const at = Math.min(steps.length - 1, Math.floor(sec / 6));
  return (
    <div className="card mx-auto mt-6 flex max-w-lg flex-col items-center gap-5 p-8 text-center" aria-live="polite">
      <div className="bb-ball" />
      <div>
        <div className="text-xl font-bold">🤖 AI กำลังดูการ์ดและจัดรายการ</div>
        <div className="mt-1 text-sm text-muted">การ์ดใบแรกมักขึ้นภายใน 15-30 วินาที · ผ่านไปแล้ว {sec} วินาที</div>
      </div>
      <ol className="w-full space-y-1.5 text-left text-sm">
        {steps.map((s, i) => (
          <li key={s} className={i < at ? "text-emerald-300" : i === at ? "font-semibold text-gold" : "text-muted"}>
            {i < at ? "✓" : i === at ? "●" : "○"} {s}
          </li>
        ))}
      </ol>
      {sec > 75 && <p className="text-xs text-muted">นานกว่าปกติหน่อย รูปใหญ่หรือการ์ดเยอะจะใช้เวลานานขึ้น ยังทำงานอยู่ครับ</p>}
    </div>
  );
}

/** Pick a different picture for one card: web results, the card database, or the shop's own photo. */
function PicChooser({ item, onClose, onPick }: { item: Item; onClose: () => void; onPick: (p: Pic) => void }) {
  const [tab, setTab] = useState<"web" | "db">("web");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const fromDb = async (c: DbCard) => {
    setBusy("กำลังดึงรูปการ์ด...");
    setErr("");
    try {
      onPick({ data: await cardImageData(c), from: "picked", note: cardLabel(c) });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy("");
  };
  return (
    <Modal title={`เลือกรูป: ${item.name}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg bg-panel2 p-1 text-sm">
          {(
            [
              ["web", "🌐 รูปจากเว็บ"],
              ["db", "🔎 ฐานข้อมูลการ์ด"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={`rounded-md px-3 py-1 ${tab === k ? "bg-gold font-semibold text-ink" : ""}`} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        {item.crop && (
          <button className="btn-ghost flex items-center gap-2 px-2 py-1 text-xs" onClick={() => onPick(item.crop!)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.crop.data} alt="" className="h-8 w-auto rounded" />
            ใช้รูปถ่ายจริง
          </button>
        )}
      </div>
      {err && <p className="text-sm text-hit">{err}</p>}
      {tab === "web" ? (
        <WebImageSearch
          initial={item.searchJa || item.name}
          aiCheck={{ name: item.name, reference: item.crop?.data }}
          busy={busy}
          onPick={async (b) => onPick({ data: await shrinkImage(b), from: "picked", note: "เว็บ" })}
        />
      ) : (
        <CardDbSearch initial={searchTextFor(item.name)} busy={busy} pickLabel="ใช้รูปนี้" onPick={fromDb} />
      )}
    </Modal>
  );
}
