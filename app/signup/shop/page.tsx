"use client";
// Second step of opening a shop: name it.
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

type Pending = { provider: string; display: string | null; email: string | null; picture: string | null };

function NameShop() {
  const sp = useSearchParams();
  const [p, setP] = useState<Pending | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(sp.get("error"));
  useEffect(() => {
    fetch("/api/signup")
      .then((r) => r.json())
      .then((d) => setP(d.pending))
      .catch(() => setP(null));
  }, []);
  if (p === undefined) return null;
  if (!p)
    return (
      <div className="card mx-auto mt-16 max-w-sm space-y-3 p-6 text-sm">
        <p>หมดเวลาแล้ว กรุณาเริ่มใหม่</p>
        <Link href="/signup" className="btn-gold inline-block">
          ไปหน้าสมัคร
        </Link>
      </div>
    );
  return (
    <form
      className="card mx-auto mt-16 max-w-sm space-y-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await fetch("/api/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
        setBusy(false);
        if (r.ok) location.href = "/";
        else setError((await r.json()).error || "สร้างร้านไม่สำเร็จ");
      }}
    >
      {sp.get("new") && <p className="rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm text-gold">บัญชีนี้ยังไม่มีร้าน สร้างร้านใหม่ได้เลย (ถ้าเป็นสต๊าฟ ให้ขอลิงก์จากเจ้าของร้านแทน)</p>}
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.picture && <img src={p.picture} alt="" className="h-11 w-11 rounded-full" />}
        <div className="text-sm">
          <div className="font-semibold">{p.display || p.email || "บัญชีของคุณ"}</div>
          <div className="text-muted">เข้าด้วย {p.provider === "line" ? "LINE" : p.provider === "google" ? "Google" : p.provider === "facebook" ? "Facebook" : p.provider}</div>
        </div>
      </div>
      <div>
        <label className="label">ชื่อร้าน</label>
        <input className="field" autoFocus maxLength={60} placeholder="เช่น RANDAWORLD TCG" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {error && <p className="text-sm text-hit">{error}</p>}
      <button className="btn-gold w-full" disabled={busy || name.trim().length < 2}>
        {busy ? "กำลังสร้างร้าน..." : "สร้างร้าน"}
      </button>
    </form>
  );
}

export default function NameShopPage() {
  return (
    <Suspense>
      <NameShop />
    </Suspense>
  );
}
