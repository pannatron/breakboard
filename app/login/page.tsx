"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

function LoginForm() {
  const sp = useSearchParams();
  const [username, setUsername] = useState("");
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
          body: JSON.stringify({ username, password }),
        });
        setBusy(false);
        if (res.ok) location.href = sp.get("next") || "/";
        else setError((await res.json()).error || "เข้าสู่ระบบไม่สำเร็จ");
      }}
    >
      <div className="flex items-center gap-2 font-[family-name:var(--font-display)] text-xl font-extrabold">
        <span className="grid h-9 w-9 place-items-center rounded-full border-[3px] border-white bg-red text-sm text-white shadow-[0_0_0_2px_#061a4d]">B</span>
        <span className="text-gold [text-shadow:0_2px_0_#061a4d]">BREAKBOARD</span>
      </div>
      <p className="text-sm text-muted">ระบบหลังบ้านร้านจุ่มการ์ด</p>
      <div>
        <label className="label">ชื่อผู้ใช้</label>
        <input className="field" autoFocus autoCapitalize="none" autoComplete="username" placeholder="เจ้าของร้านเว้นว่างได้" value={username} onChange={(e) => setUsername(e.target.value)} />
      </div>
      <div>
        <label className="label">รหัสผ่าน</label>
        <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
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
