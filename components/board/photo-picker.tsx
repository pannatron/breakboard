"use client";
// Pick a card photo for a prize from the shop's own library (search by name), or upload a new one.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, useRole } from "@/components/ui";
import { CardDbSearch } from "@/components/board/card-db-search";
import {
  cardImageData,
  cardLabel,
  officialKeyword,
  searchCards,
  yearOf,
  type DbCard,
} from "@/lib/carddb";
import {
  searchTextFor,
  shrinkImage,
  webImageSearchUrl,
  webQuery,
} from "@/components/board/card-db-dialogs";
import { WebImageSearch } from "@/components/board/web-image-search";

/** Shrink a photo to at most 800px on its long side as JPEG, so the library stays small. */
async function shrink(file: File, maxSide = 800): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

export function PrizePhoto({
  prizeId,
  prizeName,
  photoId,
  onChanged,
}: {
  prizeId: number;
  prizeName: string;
  photoId?: number | null;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        title={photoId ? "เปลี่ยนรูปการ์ด" : "ใส่รูปการ์ด"}
        className="grid h-14 w-11 shrink-0 place-items-center overflow-hidden rounded-md border border-dashed border-line bg-panel text-lg text-muted hover:border-gold hover:text-gold"
        onClick={() => setOpen(true)}
      >
        {photoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/card-photos/${photoId}`}
            alt={prizeName}
            className="h-full w-full object-cover"
          />
        ) : (
          "📷"
        )}
      </button>
      {open && (
        <Picker
          prizeId={prizeId}
          prizeName={prizeName}
          photoId={photoId}
          onClose={() => setOpen(false)}
          onPicked={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}

function Picker({
  prizeId,
  prizeName,
  photoId,
  onClose,
  onPicked,
}: {
  prizeId: number;
  prizeName: string;
  photoId?: number | null;
  onClose: () => void;
  onPicked: () => void;
}) {
  const [q, setQ] = useState(prizeName);
  const [list, setList] = useState<{ id: number; name: string }[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"db" | "library" | "web">("library");
  const { isAdmin } = useRole();
  // The prize name cleaned for card search ("FA/MEW EX 1ST ED. 2013 #024" → "MEW EX #024 2013").
  const year = yearOf(prizeName);
  const dbQuery = `${searchTextFor(prizeName)}${year ? ` ${year}` : ""}`.trim();
  // Words for a web image search: the Japanese name when we can find it, plus card number and year.
  const [webQ, setWebQ] = useState(() => webQuery(prizeName, null));
  useEffect(() => {
    let live = true;
    searchCards(searchTextFor(prizeName), "ja", 12, { year })
      .then(
        (found) =>
          live &&
          setWebQ(
            webQuery(
              prizeName,
              officialKeyword(searchTextFor(prizeName), found),
            ),
          ),
      )
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [prizeName, year]);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        setList(
          (
            await api<{ photos: { id: number; name: string }[] }>(
              `/api/card-photos?q=${encodeURIComponent(q)}`,
            )
          ).photos,
        );
      } catch (e) {
        setErr((e as Error).message);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  // Nothing in the shop's library for this card yet: go straight to the card database.
  const switched = useRef(false);
  useEffect(() => {
    if (
      isAdmin &&
      list &&
      !list.length &&
      !switched.current &&
      q === prizeName
    ) {
      switched.current = true;
      setTab("db");
    }
  }, [list, q, prizeName, isAdmin]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = async (id: number | null) => {
    setBusy("กำลังบันทึก...");
    try {
      await api(`/api/prizes/${prizeId}`, {
        method: "PATCH",
        json: { photo_id: id },
      });
      onPicked();
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  };
  const upload = async (f: Blob) => {
    if (!f.type.startsWith("image/")) return setErr("ไฟล์นี้ไม่ใช่รูป");
    setBusy("กำลังอัปโหลด...");
    setErr("");
    try {
      const data =
        f instanceof File ? await shrink(f) : await shrinkImage(f, 800);
      const r = await api<{ id: number }>(`/api/card-photos`, {
        method: "POST",
        json: { name: prizeName || q || "รูปการ์ด", data },
      });
      await pick(r.id);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  };

  const paste = async () => {
    setErr("");
    try {
      for (const it of await navigator.clipboard.read()) {
        const t = it.types.find((x) => x.startsWith("image/"));
        if (t) return upload(await it.getType(t));
      }
      setErr("ในคลิปบอร์ดไม่มีรูป: คลิกขวาที่รูปในเว็บ → คัดลอกรูปภาพ แล้วกดวางอีกครั้ง");
    } catch {
      setErr("เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด: บันทึกรูปลงเครื่องแล้วกดอัปโหลดแทน");
    }
  };

  const fromDb = async (c: DbCard) => {
    setBusy("กำลังดึงรูปการ์ด...");
    setErr("");
    try {
      const data = await cardImageData(c);
      const r = await api<{ id: number }>(`/api/card-photos`, {
        method: "POST",
        json: { name: cardLabel(c), data },
      });
      await pick(r.id);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="card my-6 w-full max-w-2xl space-y-3 p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">รูปการ์ด: {prizeName}</h3>
          <button className="text-muted" onClick={onClose}>
            ✕
          </button>
        </div>
        {/* Always here, whichever tab: the shop's own picture or one found on the web. */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            className="btn-gold px-2.5 py-1 text-xs"
            disabled={!!busy}
            onClick={() => fileRef.current?.click()}
          >
            ⬆ อัปโหลดรูปของร้าน
          </button>
          <button
            type="button"
            className="btn-ghost px-2.5 py-1 text-xs"
            disabled={!!busy}
            onClick={paste}
          >
            📋 วางรูปที่คัดลอก
          </button>
          {isAdmin && (
            <a
              className="btn-ghost px-2.5 py-1 text-xs"
              href={webImageSearchUrl(webQ)}
              target="_blank"
              rel="noopener noreferrer"
              title={webQ}
            >
              🔍 ค้นรูปในเว็บ
            </a>
          )}
          {photoId && (
            <button
              type="button"
              className="btn-ghost px-2.5 py-1 text-xs text-hit"
              disabled={!!busy}
              onClick={() => pick(null)}
            >
              เอารูปออก
            </button>
          )}
          <span className="text-muted">
            หาไม่เจอ: ค้นรูปในเว็บ → คลิกขวา “คัดลอกรูปภาพ” → กดวาง
          </span>
        </div>
        {isAdmin && (
          <div className="flex gap-1 rounded-lg bg-panel2 p-1 text-sm">
            {(
              [
                ["library", "📁 คลังรูปของร้าน"],
                ["db", "🔎 ฐานข้อมูลการ์ด"],
                ["web", "🌐 รูปจากเว็บ"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`flex-1 rounded-md px-3 py-1.5 ${tab === k ? "bg-gold font-semibold text-ink" : "text-muted hover:text-white"}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f);
            e.target.value = "";
          }}
        />
        {tab === "web" ? (
          <>
            <WebImageSearch
              initial={webQ}
              busy={busy}
              onPick={(b) => upload(b)}
            />
            {err && <p className="text-sm text-hit">{err}</p>}
          </>
        ) : tab === "db" ? (
          <>
            <CardDbSearch
              initial={dbQuery}
              busy={busy}
              pickLabel="ใส่รูปนี้ให้รางวัล"
              onPick={fromDb}
            />
            {err && <p className="text-sm text-hit">{err}</p>}
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <input
                className="field min-w-[12rem] flex-1"
                placeholder="ค้นหาชื่อการ์ดในคลังรูปของร้าน"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                autoFocus
              />
            </div>
            {busy && <p className="text-sm text-gold">{busy}</p>}
            {err && <p className="text-sm text-hit">{err}</p>}
            {list === null ? (
              <p className="text-sm text-muted">กำลังค้นหา...</p>
            ) : list.length === 0 ? (
              <p className="text-sm text-muted">
                ยังไม่มีรูปที่ชื่อตรงกับ &quot;{q}&quot; ในคลัง กด &quot;⬆
                อัปโหลดรูปของร้าน&quot; ด้านบน แล้วครั้งหน้าค้นเจอเลย
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {list.map((p) => (
                  <button
                    key={p.id}
                    disabled={!!busy}
                    className={`overflow-hidden rounded-lg border-2 bg-panel text-left ${p.id === photoId ? "border-gold" : "border-line hover:border-gold"}`}
                    onClick={() => pick(p.id)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/card-photos/${p.id}`}
                      alt={p.name}
                      loading="lazy"
                      className="aspect-[3/4] w-full object-contain bg-white"
                    />
                    <div className="truncate px-1.5 py-1 text-[11px]">
                      {p.name}
                    </div>
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-muted">
              คลังรูปการ์ดของร้าน: อัปโหลดครั้งเดียว ใช้ซ้ำได้ทุกกระดาน ·
              รูปถูกย่อให้เล็กลงก่อนเก็บ
            </p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
