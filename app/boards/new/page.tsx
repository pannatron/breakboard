"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BoardForm, emptyDraft, validateDraft, type BoardDraftState } from "@/components/board-form";
import { api, ErrorBox } from "@/components/ui";

type Mode = "image" | "table" | "manual";
type Draft = BoardDraftState & { warnings?: string[] };

/** Shrink large posters so the upload stays under serverless body limits. */
async function shrinkImage(file: File, maxSide = 2200): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 3_500_000) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.9));
}

export default function NewBoardPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("image");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [ai, setAi] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    api<{ ai: string | null }>("/api/config").then((c) => setAi(c.ai)).catch(() => setAi(null));
  }, []);

  const readImage = useCallback(async (file: File) => {
    setError(null);
    setBusy(true);
    setPreview(URL.createObjectURL(file));
    try {
      const blob = await shrinkImage(file);
      const form = new FormData();
      form.append("file", new File([blob], file.name || "poster.jpg", { type: blob.type || file.type }));
      const d = await api<Draft>("/api/extract/image", { method: "POST", body: form });
      setDraft(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  // Ctrl/Cmd+V a poster screenshot straight onto the page.
  useEffect(() => {
    if (mode !== "image") return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
      if (f) readImage(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [mode, readImage]);

  const readTable = async (file?: File) => {
    setError(null);
    setBusy(true);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      else form.append("text", pasteText);
      setDraft(await api<Draft>("/api/extract/table", { method: "POST", body: form }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    const v = validateDraft(draft);
    if (v) return setError(v);
    setBusy(true);
    setError(null);
    try {
      const { warnings: _w, ...body } = draft;
      void _w;
      const { id } = await api<{ id: number }>("/api/boards", { method: "POST", json: { ...body, source: { mode } } });
      router.push(`/boards/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const tabs: { id: Mode; label: string; desc: string }[] = [
    { id: "image", label: "อัปโหลดรูปโปสเตอร์", desc: "AI อ่านเลขรางวัล ราคา โปร และ Buyback ให้" },
    { id: "table", label: "อัปโหลดตาราง", desc: "CSV / Excel หรือวางจาก Google Sheets" },
    { id: "manual", label: "กรอกเอง", desc: "พิมพ์ข้อมูลทั้งหมดเอง" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">สร้างกระดานใหม่</h1>
        <p className="text-sm text-muted">ดึงข้อมูลอัตโนมัติแล้วตรวจแก้ก่อนบันทึก</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`card p-4 text-left transition ${mode === t.id ? "border-gold" : "hover:border-muted"}`}
            onClick={() => {
              setMode(t.id);
              setError(null);
              if (t.id === "manual" && !draft) setDraft(emptyDraft());
            }}
          >
            <div className={`font-semibold ${mode === t.id ? "text-gold" : ""}`}>{t.label}</div>
            <div className="mt-1 text-xs text-muted">{t.desc}</div>
          </button>
        ))}
      </div>

      {mode === "image" && (
        <div className="card p-4">
          {ai === null && (
            <p className="mb-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
              ยังไม่ได้ตั้งค่า AI: ใส่ GEMINI_API_KEY (ขอฟรีที่ aistudio.google.com) ในไฟล์ .env แล้วรันใหม่
            </p>
          )}
          <label
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-8 text-center hover:border-gold/60"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) readImage(f);
            }}
          >
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && readImage(e.target.files[0])} />
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="poster" className="max-h-72 rounded-lg" />
            ) : (
              <div className="text-4xl">🖼️</div>
            )}
            <div className="text-sm">{busy ? "กำลังอ่านโปสเตอร์..." : "ลากรูปมาวาง คลิกเลือกไฟล์ หรือกด Ctrl/⌘+V"}</div>
            <div className="text-xs text-muted">PNG / JPG · อ่านเลข No., ราคาในป้าย, ราคาต่อ SP, โปร, Buyback, LAST ONE</div>
          </label>
        </div>
      )}

      {mode === "table" && (
        <div className="card grid gap-4 p-4 md:grid-cols-2">
          <div className="space-y-2">
            <label className="label">ไฟล์ .csv หรือ .xlsx</label>
            <input type="file" accept=".csv,.xlsx,.tsv,.txt" className="field" onChange={(e) => e.target.files?.[0] && readTable(e.target.files[0])} />
            <a href="/api/template" className="inline-block text-xs text-gold underline">
              ดาวน์โหลดเทมเพลต CSV
            </a>
            <p className="text-[11px] text-muted">
              ส่วนตั้งค่า (ไม่บังคับ): name, price_per_sp, total_sp, buyback_amount, sellback_pct, promo (เช่น 3:43500)
              <br />
              ตารางรางวัล: หัวคอลัมน์ number, name, value, last_one (หรือ เลข, การ์ด, มูลค่า)
            </p>
          </div>
          <div className="space-y-2">
            <label className="label">หรือวางตารางจาก Google Sheets / Excel</label>
            <textarea className="field num h-32 font-mono text-xs" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"number\tname\tvalue\n91\tPikachu M LV.X\t200000"} />
            <button className="btn-ghost" disabled={!pasteText.trim() || busy} onClick={() => readTable()}>
              อ่านตาราง
            </button>
          </div>
        </div>
      )}

      <ErrorBox error={error} />

      {draft && (
        <>
          {!!draft.warnings?.length && (
            <div className="space-y-1 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
              {draft.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}
          <BoardForm draft={draft} setDraft={(d) => setDraft({ ...d, warnings: draft.warnings })} />
          <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur">
            <button className="btn-ghost" onClick={() => setDraft(null)}>
              ล้าง
            </button>
            <button className="btn-gold" disabled={busy} onClick={save}>
              {busy ? "กำลังบันทึก..." : "บันทึกและเปิดกระดาน"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
