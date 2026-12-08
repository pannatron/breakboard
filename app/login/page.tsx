"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

function LoginForm() {
  const sp = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card mx-auto mt-24 max-w-sm space-y-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password }),
        });
        setBusy(false);
        if (res.ok) location.href = sp.get("next") || "/";
        else setError((await res.json()).error || "เข้าสู่ระบบไม่สำเร็จ");
      }}
    >
      <div className="flex items-center gap-2 text-lg font-bold">
        <span className="grid h-8 w-8 place-items-center rounded-md bg-gold text-ink">B</span> BREAKBOARD
      </div>
      <p className="text-sm text-muted">ระบบหลังบ้านร้านจุ่มการ์ด</p>
      <div>
        <label className="label">รหัสผ่าน</label>
        <input className="field" type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && <p className="text-sm text-hit">{error}</p>}
      <button className="btn-gold w-full" disabled={busy}>
        {busy ? "กำลังเข้า..." : "เข้าสู่ระบบ"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
