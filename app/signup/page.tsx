"use client";
// Open a new shop: sign in with LINE / Google / Facebook first, then name the shop (/signup/shop).
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SocialButtons } from "@/components/social-buttons";

type Info = { providers: { id: string; name: string }[]; free: { boards: number; staff: number; ai: boolean } };

function Signup() {
  const sp = useSearchParams();
  const [d, setD] = useState<Info | null>(null);
  useEffect(() => {
    fetch("/api/signup")
      .then((r) => r.json())
      .then(setD)
      .catch(() => {});
  }, []);
  return (
    <div className="card mx-auto mt-16 max-w-sm space-y-5 p-6">
      <div>
        <h1 className="text-2xl">เปิดร้านใหม่บน BREAKBOARD</h1>
        <p className="text-sm text-muted">ระบบหลังบ้านร้านจุ่มการ์ด: กระดาน ลงเลข สรุปยอดลูกค้า ทำโปสเตอร์</p>
      </div>
      {d && (
        <ul className="space-y-1 rounded-lg border border-line bg-panel2 p-3 text-sm">
          <li>✅ เริ่มใช้ฟรี ไม่ต้องผูกบัตร</li>
          <li>✅ เปิดกระดานพร้อมกันได้ {d.free.boards} กระดาน</li>
          <li>✅ บัญชีสต๊าฟ {d.free.staff} คน</li>
          <li className="text-muted">🔒 ฟีเจอร์ AI (อ่านรายการรางวัล หารูปการ์ด ทำโปสเตอร์อัตโนมัติ) ในแพ็กเกจ Pro</li>
        </ul>
      )}
      {sp.get("error") && <p className="text-sm text-hit">{sp.get("error")}</p>}
      {d && d.providers.length === 0 && <p className="text-sm text-hit">ยังไม่ได้เปิดการสมัครด้วย LINE / Google / Facebook</p>}
      {d && <SocialButtons providers={d.providers} mode="signup" verb="สมัครด้วย" />}
      <p className="text-center text-xs text-muted">
        การสมัครถือว่ายอมรับ{" "}
        <a href="/terms" className="underline">
          ข้อตกลงการใช้งาน
        </a>{" "}
        และ{" "}
        <a href="/privacy" className="underline">
          นโยบายความเป็นส่วนตัว
        </a>
      </p>
      <p className="text-center text-sm text-muted">
        มีร้านแล้ว?{" "}
        <Link href="/login" className="text-gold underline">
          เข้าสู่ระบบ
        </Link>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <Signup />
    </Suspense>
  );
}
