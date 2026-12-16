"use client";
// The owner's page for staff accounts: add one, reset a password, close or reopen an account.
// Each staff account keeps its own boards, players and log, like a separate shop.
import { useEffect, useState } from "react";
import { api, Badge, Empty, ErrorBox, thaiDate } from "@/components/ui";

type User = { name: string; active: boolean; note: string | null; created_at: string; pw_changed_at: string; last_login_at: string | null; password: string | null; boards: number; players: number };
type Shown = { name: string; password: string; isNew: boolean };

export default function UsersPage() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", password: "", note: "" });
  const [shown, setShown] = useState<Shown | null>(null);
  const [copied, setCopied] = useState(false);
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const [copiedRow, setCopiedRow] = useState<string | null>(null);
  const [shop, setShop] = useState<{ id: number; name: string } | null>(null);
  const [plan, setPlan] = useState<{ name: string; staff: number | null } | null>(null);
  const [invite, setInvite] = useState<{ name: string; url: string; days: number; copied?: boolean } | null>(null);
  useEffect(() => {
    api<{ shop: { id: number; name: string } | null; plan: { name: string; staff: number | null } | null }>("/api/config")
      .then((c) => {
        setShop(c.shop);
        setPlan(c.plan);
      })
      .catch(() => {});
  }, []);
  // Staff of shops other than the original one also type the shop number when signing in.
  const shopLine = shop && shop.id !== 1 ? `รหัสร้าน: ${shop.id}\n` : "";
  const copyRow = async (u: User) => {
    if (!u.password) return;
    await navigator.clipboard.writeText(`${shopLine}ชื่อผู้ใช้: ${u.name}\nรหัสผ่าน: ${u.password}\nเข้าที่: ${location.origin}/login`).catch(() => {});
    setCopiedRow(u.name);
    setTimeout(() => setCopiedRow(null), 1500);
  };

  const load = () =>
    api<User[]>("/api/users")
      .then(setUsers)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      const r = await api<{ name: string; password: string }>("/api/users", { method: "POST", json: form });
      setShown({ ...r, isNew: true });
      setCopied(false);
      setForm({ name: "", password: "", note: "" });
    });

  const reset = (u: User) => {
    const typed = prompt(`ตั้งรหัสผ่านใหม่ให้ ${u.name}\nพิมพ์รหัสใหม่ (อย่างน้อย 6 ตัว) หรือเว้นว่างให้ระบบสุ่มให้\n\nเครื่องที่ ${u.name} เข้าระบบอยู่จะถูกให้ออก ต้องเข้าใหม่ด้วยรหัสนี้`, "");
    if (typed === null) return;
    run(async () => {
      const r = await api<{ name: string; password: string }>(`/api/users/${encodeURIComponent(u.name)}`, { method: "PATCH", json: { reset: true, password: typed.trim() || undefined } });
      setShown({ ...r, isNew: false });
      setCopied(false);
    });
  };

  const toggle = (u: User) => {
    if (u.active && !confirm(`ปิดบัญชี ${u.name}?\nเข้าระบบไม่ได้จนกว่าจะเปิดใหม่ ข้อมูลกระดานและผู้เล่นของบัญชีนี้ยังอยู่ครบ`)) return;
    run(() => api(`/api/users/${encodeURIComponent(u.name)}`, { method: "PATCH", json: { active: !u.active } }).then(() => {}));
  };

  const remove = (u: User) => {
    const data = u.boards || u.players ? `\n\nข้อมูลของบัญชีนี้ (${u.boards} กระดาน, ${u.players} ผู้เล่น) ยังอยู่ ไม่ถูกลบ: เจ้าของร้านดูได้ที่เมนู "ข้อมูล: ${u.name}" ด้านบน และถ้าสร้างบัญชีชื่อ ${u.name} ใหม่ ข้อมูลจะกลับไปอยู่กับบัญชีนั้น` : "";
    if (!confirm(`ลบบัญชี ${u.name} ถาวร?\nเข้าระบบด้วยชื่อนี้ไม่ได้อีก เครื่องที่เข้าอยู่จะถูกให้ออก${data}`)) return;
    run(() => api(`/api/users/${encodeURIComponent(u.name)}`, { method: "DELETE" }).then(() => {}));
  };

  const makeLink = (u: User) =>
    run(async () => {
      const r = await api<{ url: string; days: number }>(`/api/users/${encodeURIComponent(u.name)}`, { method: "PATCH", json: { link: true } });
      setInvite({ name: u.name, url: r.url, days: r.days });
    });

  const editNote = (u: User) => {
    const v = prompt(`หมายเหตุของ ${u.name} (เช่น ชื่อจริง สาขา)`, u.note || "");
    if (v === null) return;
    run(() => api(`/api/users/${encodeURIComponent(u.name)}`, { method: "PATCH", json: { note: v } }).then(() => {}));
  };

  const copy = async () => {
    if (!shown) return;
    await navigator.clipboard.writeText(`${shopLine}ชื่อผู้ใช้: ${shown.name}\nรหัสผ่าน: ${shown.password}\nเข้าที่: ${location.origin}/login`).catch(() => {});
    setCopied(true);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl">บัญชีผู้ใช้</h1>
        <p className="text-sm text-muted">
          บัญชีพนักงาน/ร้านลูก แต่ละบัญชีมีกระดาน ผู้เล่น และ Log ของตัวเอง ดูรหัสได้ที่ปุ่ม 👁 (เห็นเฉพาะเจ้าของร้าน) เจ้าของร้านเลือกดูได้ทุกบัญชีที่เมนูด้านบน · บัญชีพนักงานยังใช้ระบบทำโปสเตอร์ไม่ได้
        </p>
        {shop && (
          <p className="mt-1 text-sm">
            รหัสร้าน <b className="font-mono text-gold">{shop.id}</b>
            <span className="text-muted">
              {shop.id === 1 ? " (ร้านหลัก: พนักงานไม่ต้องกรอก)" : " · พนักงานที่เข้าด้วยรหัสผ่านต้องกรอกรหัสร้านนี้"} · หรือกด 🔗 ส่งลิงก์ให้พนักงานผูก LINE / Google / Facebook แล้วเข้าได้เลยโดยไม่ต้องจำรหัส
              {plan?.staff != null ? ` · แพ็กเกจ ${plan.name} มีบัญชีพนักงานได้ ${plan.staff} บัญชี` : ""}
            </span>
          </p>
        )}
      </div>

      {invite && (
        <section className="card space-y-3 border-gold/70 bg-gold/5 p-5">
          <h2 className="font-semibold text-gold">ลิงก์ผูกบัญชีของ {invite.name}</h2>
          <p className="text-sm">ส่งลิงก์นี้ให้ {invite.name} เปิด แล้วเลือก LINE / Google / Facebook ครั้งหน้ากดเข้าด้วยบัญชีนั้นได้เลย · ใช้ได้ครั้งเดียว ภายใน {invite.days} วัน</p>
          <div className="select-all break-all rounded bg-panel2 px-3 py-2 font-mono text-sm">{invite.url}</div>
          <div className="flex gap-2">
            <button
              className="btn-gold"
              onClick={async () => {
                await navigator.clipboard.writeText(invite.url).catch(() => {});
                setInvite({ ...invite, copied: true });
              }}
            >
              {invite.copied ? "คัดลอกแล้ว ✓" : "คัดลอกลิงก์"}
            </button>
            <button className="btn-ghost" onClick={() => setInvite(null)}>
              ปิด
            </button>
          </div>
        </section>
      )}

      {shown && (
        <section className="card space-y-3 border-gold/70 bg-gold/5 p-5">
          <h2 className="font-semibold text-gold">{shown.isNew ? `สร้างบัญชี ${shown.name} แล้ว` : `ตั้งรหัสใหม่ให้ ${shown.name} แล้ว`}</h2>
          <div className="grid gap-1 text-sm">
            <div>
              ชื่อผู้ใช้: <b className="num">{shown.name}</b>
            </div>
            <div>
              รหัสผ่าน: <b className="num select-all rounded bg-panel2 px-2 py-0.5 text-lg tracking-wider">{shown.password}</b>
            </div>
          </div>
          <p className="text-xs text-muted">ดูรหัสของทุกบัญชีได้อีกในตารางด้านล่าง (ปุ่ม 👁)</p>
          <div className="flex gap-2">
            <button className="btn-gold" onClick={copy}>
              {copied ? "คัดลอกแล้ว ✓" : "คัดลอกไปส่งให้พนักงาน"}
            </button>
            <button className="btn-ghost" onClick={() => setShown(null)}>
              ปิด
            </button>
          </div>
        </section>
      )}

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">เพิ่มบัญชี</h2>
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_1.2fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <label className="block">
            <span className="label">ชื่อผู้ใช้ (a-z 0-9)</span>
            <input className="field" placeholder="เช่น ton" name="bb-new-staff-name" autoComplete="off" data-1p-ignore data-lpignore="true" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.toLowerCase().replace(/\s/g, "") })} />
          </label>
          <label className="block">
            <span className="label">รหัสผ่าน (เว้นว่าง = สุ่มให้)</span>
            {/* A plain text box (not type=password) so browsers don't fill in a saved password here. */}
            <input className="field" placeholder="อย่างน้อย 6 ตัว" type="text" name="bb-new-staff-pass" autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">หมายเหตุ (ไม่ใส่ก็ได้)</span>
            <input className="field" placeholder="เช่น พี่ต้น สาขาบางนา" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <button className="btn-gold" disabled={busy || !form.name.trim()}>
            + สร้างบัญชี
          </button>
        </form>
        <ErrorBox error={error} />
      </section>

      <section className="card p-0">
        {!users ? (
          <p className="p-5 text-sm text-muted">กำลังโหลด...</p>
        ) : !users.length ? (
          <Empty>ยังไม่มีบัญชีพนักงาน</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2">ชื่อผู้ใช้</th>
                <th className="px-2 py-2">รหัสผ่าน</th>
                <th className="px-2 py-2">เข้าระบบล่าสุด</th>
                <th className="px-2 py-2">เปลี่ยนรหัสล่าสุด</th>
                <th className="px-4 py-2 text-right"></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.name} className={`border-t border-line/60 ${u.active ? "" : "opacity-55"}`}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <b className="num">{u.name}</b>
                      {!u.active && <Badge tone="hit">ปิดอยู่</Badge>}
                    </div>
                    <button className="text-left text-xs text-muted hover:text-gold" onClick={() => editNote(u)} title="แก้หมายเหตุ">
                      {u.note || "+ หมายเหตุ"}
                    </button>
                  </td>
                  <td className="px-2 py-2.5">
                    {u.password ? (
                      <div className="flex items-center gap-1">
                        <span className="num min-w-[6.5rem] select-all text-sm tracking-wider">{seen[u.name] ? u.password : "••••••••"}</span>
                        <button className="rounded px-1 text-sm hover:bg-white/10" title={seen[u.name] ? "ซ่อนรหัส" : "ดูรหัส"} onClick={() => setSeen((s) => ({ ...s, [u.name]: !s[u.name] }))}>
                          {seen[u.name] ? "🙈" : "👁"}
                        </button>
                        <button className="rounded px-1 text-xs text-muted hover:bg-white/10" title="คัดลอกชื่อผู้ใช้+รหัส" onClick={() => copyRow(u)}>
                          {copiedRow === u.name ? "✓" : "📋"}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted" title="บัญชีที่สร้างก่อนมีปุ่มดูรหัส กด ตั้งรหัสใหม่ แล้วจะดูได้">— กดตั้งรหัสใหม่</span>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-xs text-muted">{u.last_login_at ? thaiDate(u.last_login_at) : "ยังไม่เคยเข้า"}</td>
                  <td className="px-2 py-2.5 text-xs text-muted">{thaiDate(u.pw_changed_at)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <button className="btn-ghost px-2 py-1 text-xs" disabled={busy || !u.active} title="ลิงก์ให้พนักงานผูก LINE / Google / Facebook" onClick={() => makeLink(u)}>
                        🔗 ลิงก์
                      </button>
                      <button className="btn-ghost px-2 py-1 text-xs" disabled={busy} onClick={() => reset(u)}>
                        🔑 ตั้งรหัสใหม่
                      </button>
                      <button className={`btn-ghost px-2 py-1 text-xs ${u.active ? "hover:text-hit" : "text-good"}`} disabled={busy} onClick={() => toggle(u)}>
                        {u.active ? "ปิดบัญชี" : "เปิดบัญชี"}
                      </button>
                      <button className="btn-ghost px-2 py-1 text-xs hover:border-hit hover:text-hit" disabled={busy} title="ลบบัญชีนี้ (ข้อมูลกระดาน/ผู้เล่นยังอยู่)" onClick={() => remove(u)}>
                        🗑 ลบ
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className="text-xs text-muted">
        พนักงานเปลี่ยนรหัสของตัวเองได้ที่ชื่อบัญชีมุมขวาบน · บัญชีจาก STAFF_ACCOUNTS เดิมถูกย้ายมาไว้ที่นี่ให้แล้ว (ใช้รหัสเดิม) ลบค่านั้นออกจาก Render ได้เลย · รหัสเจ้าของร้านยังตั้งที่ ADMIN_PASSWORD
      </p>
    </div>
  );
}
