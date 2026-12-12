"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ErrorBox } from "@/components/ui";

type Look = { bgVersion: string | null; bgOpacity: number; pattern: boolean };

async function toDataUrl(file: File, maxSide = 1600): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

export default function SettingsPage() {
  const router = useRouter();
  const [look, setLook] = useState<Look | null>(null);
  const [opacity, setOpacity] = useState(14);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Look>("/api/settings").then((l) => {
      setLook(l);
      setOpacity(l.bgOpacity);
    });
  }, []);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const l = await api<Look>("/api/settings", { method: "PUT", json: body });
      setLook(l);
      setOpacity(l.bgOpacity);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl">ตั้งค่าร้าน</h1>
        <p className="text-sm text-muted">หน้าตาเว็บ ใช้กับทุกหน้า รวมถึงลิงก์ที่ส่งให้ลูกค้า</p>
      </div>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">รูปพื้นหลังของร้าน</h2>
        <p className="text-sm text-muted">
          ใช้รูปที่ร้านเป็นเจ้าของ เช่น รูปหน้าร้าน ภาพไลฟ์ หรือโลโก้ร้าน ระบบจะทำให้จางและเบลอเล็กน้อยให้ ตัวเลขยังอ่านชัด
        </p>
        {look?.bgVersion ? (
          <div className="relative h-40 overflow-hidden rounded-xl border border-line bg-ink">
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(/api/bg?v=${look.bgVersion})`, opacity: opacity / 100, filter: "blur(2px)" }}
            />
            <div className="relative grid h-full place-items-center text-sm text-muted">ตัวอย่างความจาง {opacity}%</div>
          </div>
        ) : (
          <div className="grid h-24 place-items-center rounded-xl border border-dashed border-line text-sm text-muted">ยังไม่ได้ใส่รูป</div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn-gold cursor-pointer">
            {look?.bgVersion ? "เปลี่ยนรูป" : "อัปโหลดรูป"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={busy}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  await save({ image: await toDataUrl(f) });
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          </label>
          {look?.bgVersion && (
            <button className="btn-ghost text-hit" disabled={busy} onClick={() => confirm("ลบรูปพื้นหลัง?") && save({ image: null })}>
              ลบรูป
            </button>
          )}
        </div>
        <div>
          <label className="label">ความจางของรูป: {opacity}%</label>
          <input
            type="range"
            min={3}
            max={60}
            step={1}
            value={opacity}
            className="w-full accent-[var(--color-gold)]"
            onChange={(e) => setOpacity(Number(e.target.value))}
            onMouseUp={() => save({ opacity })}
            onTouchEnd={() => save({ opacity })}
            onKeyUp={() => save({ opacity })}
          />
          <p className="text-xs text-muted">แนะนำ 10–20% ถ้าเข้มกว่านี้ตัวหนังสือจะอ่านยาก</p>
        </div>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">ลายพื้นหลัง (ใช้ตอนไม่มีรูป)</h2>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-gold)]" checked={look?.pattern ?? true} disabled={busy} onChange={(e) => save({ pattern: e.target.checked })} />
          แสดงลายสายฟ้า ดาว และซองการ์ดจางๆ
        </label>
      </section>
      <ErrorBox error={error} />
    </div>
  );
}
