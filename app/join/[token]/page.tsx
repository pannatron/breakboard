"use client";
// A staff member's link from the owner: attach their LINE / Google / Facebook account to their staff account.
import { Suspense, use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SocialButtons } from "@/components/social-buttons";

function Join({ token }: { token: string }) {
  const sp = useSearchParams();
  const [d, setD] = useState<{ shop: string; staff: string; providers: { id: string; name: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(sp.get("error"));
  useEffect(() => {
    fetch(`/api/join/${token}`)
      .then(async (r) => {
        const j = await r.json();
        if (r.ok) setD(j);
        else setError(j.error);
      })
      .catch(() => setError("โหลดไม่สำเร็จ"));
  }, [token]);
  return (
    <div className="card mx-auto mt-16 max-w-sm space-y-4 p-6">
      <h1 className="text-xl">เข้าร่วมร้าน</h1>
      {d && (
        <p className="text-sm">
          ร้าน <b className="text-gold">{d.shop}</b> เชิญคุณเข้าใช้ในชื่อ <b>{d.staff}</b> เลือกบัญชีที่จะใช้เข้าสู่ระบบครั้งต่อไป
        </p>
      )}
      {error && <p className="text-sm text-hit">{error}</p>}
      {d && <SocialButtons providers={d.providers} mode="join" token={token} verb="ผูกกับ" />}
    </div>
  );
}

export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return (
    <Suspense>
      <Join token={token} />
    </Suspense>
  );
}
