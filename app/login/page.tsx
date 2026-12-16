"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SocialButtons } from "@/components/social-buttons";

function LoginForm() {
  const sp = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [shop, setShop] = useState("");
  const [otherShop, setOtherShop] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(sp.get("error"));
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/signup")
      .then((r) => r.json())
      .then((d) => setProviders(d.providers || []))
      .catch(() => {});
  }, []);
  return (
    <div className="card mx-auto mt-16 max-w-sm space-y-5 p-6">
      <div>
        <div className="flex items-center gap-2 font-[family-name:var(--font-display)] text-xl font-extrabold">
          <span className="grid h-9 w-9 place-items-center rounded-full border-[3px] border-white bg-red text-sm text-white shadow-[0_0_0_2px_#061a4d]">B</span>
          <span className="text-gold [text-shadow:0_2px_0_#061a4d]">BREAKBOARD</span>
        </div>
        <p className="text-sm text-muted">ระบบหลังบ้านร้านจุ่มการ์ด</p>
      </div>

      {providers.length > 0 && (
        <>
          <SocialButtons providers={providers} mode="login" next={sp.get("next") || undefined} />
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            หรือใช้ชื่อผู้ใช้และรหัสผ่าน
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}

      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const res = await fetch("/api/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username, password, shop: otherShop ? shop : "" }),
          });
          setBusy(false);
          if (res.ok) location.href = sp.get("next") || "/";
          else setError((await res.json()).error || "เข้าสู่ระบบไม่สำเร็จ");
        }}
      >
        {otherShop && (
          <div>
            <label className="label">รหัสร้าน</label>
            <input className="field" inputMode="numeric" placeholder="เช่น 12 (ถามเจ้าของร้าน)" value={shop} onChange={(e) => setShop(e.target.value)} />
          </div>
        )}
        <div>
          <label className="label">ชื่อผู้ใช้</label>
          <input className="field" autoFocus={!providers.length} autoCapitalize="none" autoComplete="username" placeholder={otherShop ? "" : "เจ้าของร้านเว้นว่างได้"} value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div>
          <label className="label">รหัสผ่าน</label>
          <div className="relative">
            <input className="field pr-11" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button
              type="button"
              className="absolute inset-y-0 right-0 grid w-10 place-items-center text-lg opacity-70 hover:opacity-100"
              title={show ? "ซ่อนรหัสผ่าน" : "ดูรหัสผ่านที่พิมพ์"}
              aria-label={show ? "ซ่อนรหัสผ่าน" : "ดูรหัสผ่านที่พิมพ์"}
              onClick={() => setShow((v) => !v)}
            >
              {show ? "🙈" : "👁"}
            </button>
          </div>
        </div>
        {error && <p className="text-sm text-hit">{error}</p>}
        <button className="btn-gold w-full" disabled={busy}>
          {busy ? "กำลังเข้า..." : "เข้าสู่ระบบ"}
        </button>
        <button type="button" className="w-full text-xs text-muted hover:text-gold" onClick={() => setOtherShop((v) => !v)}>
          {otherShop ? "← ร้านหลัก" : "สต๊าฟของร้านอื่น? กรอกรหัสร้าน"}
        </button>
      </form>

      {providers.length > 0 && (
        <p className="border-t border-line pt-4 text-center text-sm text-muted">
          ยังไม่มีร้าน?{" "}
          <Link href="/signup" className="font-semibold text-gold underline">
            เปิดร้านใหม่ฟรี
          </Link>
        </p>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
