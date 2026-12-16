"use client";
// My account: the shop (owner), the accounts I sign in with, and a staff member's own password.
import { useEffect, useState } from "react";
import { api, ErrorBox } from "@/components/ui";
import { LinkedAccounts } from "@/components/linked-accounts";

type Me = {
  role: string | null;
  user: string | null;
  shop?: { id: number; name: string } | null;
  plan?: { name: string; boards: number | null; staff: number | null; ai: boolean } | null;
};

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [qs, setQs] = useState<URLSearchParams | null>(null);
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    api<Me>("/api/config").then(setMe);
    setQs(new URLSearchParams(location.search));
  }, []);

  const save = async () => {
    setError(null);
    setDone(false);
    if (f.next.length < 6) return setError("รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัว");
    if (f.next !== f.again) return setError("รหัสผ่านใหม่ทั้ง 2 ช่องไม่ตรงกัน");
    setBusy(true);
    try {
      await api("/api/account", { method: "POST", json: { current: f.current, next: f.next } });
      setF({ current: "", next: "", again: "" });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const linked = <LinkedAccounts linked={qs?.get("linked")} error={qs?.get("error")} />;

  if (me?.role === "admin")
    return (
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl">ร้านของฉัน</h1>
        {me.shop && (
          <div className="card space-y-2 p-5 text-sm">
            <div className="text-lg font-semibold text-gold">{me.shop.name}</div>
            <div>
              รหัสร้าน: <b className="font-mono text-base">{me.shop.id}</b>
              <span className="text-muted"> · สต๊าฟที่เข้าด้วยชื่อผู้ใช้และรหัสผ่านต้องกรอกรหัสร้านนี้{me.shop.id === 1 ? " (ร้านหลักเว้นว่างได้)" : ""}</span>
            </div>
            {me.plan && (
              <div>
                แพ็กเกจ: <b>{me.plan.name}</b>
                <span className="text-muted">
                  {" "}
                  · กระดานที่ยังไม่ปิด {me.plan.boards ?? "ไม่จำกัด"} · สต๊าฟ {me.plan.staff ?? "ไม่จำกัด"} · AI {me.plan.ai ? "✅" : "🔒"}
                </span>
              </div>
            )}
          </div>
        )}
        {linked}
        <p className="card p-5 text-sm text-muted">
          {me.shop?.id === 1 ? "รหัสผ่านของเจ้าของร้านตั้งที่ ADMIN_PASSWORD บนเซิร์ฟเวอร์ (Render) · " : ""}บัญชีพนักงานจัดการได้ที่หน้า{" "}
          <a className="text-gold underline" href="/users">
            บัญชีผู้ใช้
          </a>
        </p>
      </div>
    );

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-2xl">บัญชีของฉัน</h1>
        <p className="text-sm text-muted">
          {me?.user ? `ชื่อผู้ใช้: ${me.user}` : ""}
          {me?.shop ? ` · ร้าน ${me.shop.name} (รหัสร้าน ${me.shop.id})` : ""}
        </p>
      </div>
      <form
        className="card space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">เปลี่ยนรหัสผ่าน</h2>
          <button type="button" className="text-sm text-muted hover:text-gold" onClick={() => setShow((v) => !v)}>
            {show ? "🙈 ซ่อนรหัส" : "👁 ดูรหัสที่พิมพ์"}
          </button>
        </div>
        {(
          [
            ["current", "รหัสผ่านเดิม", "current-password"],
            ["next", "รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)", "new-password"],
            ["again", "พิมพ์รหัสผ่านใหม่อีกครั้ง", "new-password"],
          ] as const
        ).map(([k, label, ac]) => (
          <label key={k} className="block">
            <span className="label">{label}</span>
            <input type={show ? "text" : "password"} className="field" autoComplete={ac} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          </label>
        ))}
        <ErrorBox error={error} />
        {done && <p className="text-sm text-good">เปลี่ยนรหัสแล้ว เครื่องอื่นที่เข้าบัญชีนี้อยู่จะต้องเข้าใหม่</p>}
        <button className="btn-gold w-full" disabled={busy || !f.current || !f.next}>
          บันทึกรหัสใหม่
        </button>
        <p className="text-xs text-muted">ลืมรหัสเดิม? ให้เจ้าของร้านกด &quot;ตั้งรหัสใหม่&quot; ให้</p>
      </form>
      {linked}
    </div>
  );
}
