"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ErrorBox } from "@/components/ui";

type Look = { images: string[]; bgOpacity: number; interval: number; pattern: boolean };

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
  const [interval, setIntervalSec] = useState(10);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Look>("/api/settings").then((l) => {
      setLook(l);
      setOpacity(l.bgOpacity);
      setIntervalSec(l.interval);
    });
  }, []);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const l = await api<Look>("/api/settings", { method: "PUT", json: body });
      setLook(l);
      setOpacity(l.bgOpacity);
      setIntervalSec(l.interval);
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
          ใส่ได้หลายรูป (สูงสุด 20) พื้นหลังจะเรียงรูปเป็นการ์ดเอียงๆ กระจายทั้งหน้า ลอยขึ้นลงเบาๆ และสลับรูปทีละใบ ระบบจะทำให้จางให้ ตัวเลขยังอ่านชัด
        </p>
        {look?.images.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {look.images.map((id, k) => (
              <div key={id} className="group relative aspect-video overflow-hidden rounded-lg border border-line bg-ink">
                <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(/api/bg?id=${id})` }} />
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-xs">{k + 1}</span>
                <button
                  className="absolute right-1 top-1 rounded-full bg-black/70 px-2 text-sm text-white hover:bg-hit"
                  title="ลบรูปนี้"
                  disabled={busy}
                  onClick={() => confirm("ลบรูปนี้ออกจากพื้นหลัง?") && save({ remove: id })}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid h-24 place-items-center rounded-xl border border-dashed border-line text-sm text-muted">ยังไม่ได้ใส่รูป</div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <label className={`btn-gold cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
            + เพิ่มรูป (เลือกได้หลายรูป)
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              disabled={busy}
              onChange={async (e) => {
                const files = [...(e.target.files || [])];
                e.target.value = "";
                setBusy(true);
                setError(null);
                try {
                  let l: Look | null = null;
                  for (let k = 0; k < files.length; k++) {
                    setProgress(`กำลังอัปโหลด ${k + 1}/${files.length}`);
                    l = await api<Look>("/api/settings", { method: "PUT", json: { add: await toDataUrl(files[k]) } });
                    setLook(l);
                  }
                  router.refresh();
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setProgress(null);
                  setBusy(false);
                }
              }}
            />
          </label>
          {progress && <span className="text-sm text-gold">{progress}</span>}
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
        <div>
          <label className="label">สลับรูปทีละใบ ทุก {interval} วินาที</label>
          <input
            type="range"
            min={4}
            max={60}
            step={1}
            value={interval}
            className="w-full accent-[var(--color-gold)]"
            onChange={(e) => setIntervalSec(Number(e.target.value))}
            onMouseUp={() => save({ interval })}
            onTouchEnd={() => save({ interval })}
            onKeyUp={() => save({ interval })}
          />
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
