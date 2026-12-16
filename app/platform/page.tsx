"use client";
// The platform owner's page: every shop on BREAKBOARD, its plan and status.
import { useEffect, useState } from "react";
import { api, Empty, ErrorBox, thaiDate } from "@/components/ui";

type Shop = {
  id: number;
  name: string;
  plan: string;
  status: string;
  note: string | null;
  created_at: string;
  owners: string | null;
  staff_links: number;
  boards: number;
  open: number;
  players: number;
  staff: number;
  last: string | null;
};
type Plan = { id: string; name: string; boards: number | null; staff: number | null; ai: boolean };

export default function PlatformPage() {
  const [d, setD] = useState<{ shops: Shop[]; plans: Plan[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    api<{ shops: Shop[]; plans: Plan[] }>("/api/platform")
      .then(setD)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  const patch = async (id: number, body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/platform/${id}`, { method: "PATCH", json: body });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl">จัดการร้าน</h1>
        <p className="text-sm text-muted">ร้านทั้งหมดบน BREAKBOARD · ร้านที่สมัครใหม่เริ่มที่ Free · ปรับแพ็กเกจหรือระงับร้านได้ที่นี่ (ระงับแล้วทุกคนในร้านเข้าระบบไม่ได้ ข้อมูลยังอยู่)</p>
      </div>
      {d && (
        <div className="flex flex-wrap gap-2 text-xs">
          {d.plans.map((p) => (
            <span key={p.id} className="rounded-full border border-line bg-panel2 px-3 py-1">
              <b>{p.name}</b>: กระดาน {p.boards ?? "∞"} · สต๊าฟ {p.staff ?? "∞"} · AI {p.ai ? "✅" : "🔒"}
            </span>
          ))}
        </div>
      )}
      <ErrorBox error={error} />
      <section className="card overflow-x-auto">
        {!d ? null : d.shops.length === 0 ? (
          <Empty>ยังไม่มีร้าน</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="px-4 py-2">#</th>
                <th className="px-2 py-2">ร้าน</th>
                <th className="px-2 py-2">เจ้าของ</th>
                <th className="px-2 py-2 text-right">กระดาน</th>
                <th className="px-2 py-2 text-right">ผู้เล่น</th>
                <th className="px-2 py-2 text-right">สต๊าฟ</th>
                <th className="px-2 py-2">ใช้งานล่าสุด</th>
                <th className="px-2 py-2">แพ็กเกจ</th>
                <th className="px-4 py-2 text-right">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {d.shops.map((s) => (
                <tr key={s.id} className={`border-b border-line/60 ${s.status === "suspended" ? "opacity-50" : ""}`}>
                  <td className="px-4 py-2.5 font-mono">{s.id}</td>
                  <td className="px-2 py-2.5">
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-xs text-muted">สมัคร {thaiDate(s.created_at)}</div>
                    <button
                      className="text-xs text-muted hover:text-gold"
                      onClick={() => {
                        const v = prompt(`หมายเหตุของร้าน ${s.name}`, s.note || "");
                        if (v !== null) patch(s.id, { note: v });
                      }}
                    >
                      {s.note ? `📝 ${s.note}` : "+ หมายเหตุ"}
                    </button>
                  </td>
                  <td className="max-w-[14rem] px-2 py-2.5 text-xs">{s.id === 1 ? "ADMIN_PASSWORD" : ""}{s.owners ? `${s.id === 1 ? " · " : ""}${s.owners}` : ""}</td>
                  <td className="num px-2 py-2.5 text-right">
                    {s.open}/{s.boards}
                  </td>
                  <td className="num px-2 py-2.5 text-right">{s.players}</td>
                  <td className="num px-2 py-2.5 text-right">{s.staff}</td>
                  <td className="px-2 py-2.5 text-xs text-muted">{s.last ? thaiDate(s.last) : "-"}</td>
                  <td className="px-2 py-2.5">
                    <select className="field py-1 text-sm" value={s.plan} disabled={busy} onChange={(e) => patch(s.id, { plan: e.target.value })}>
                      {d.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {s.id === 1 ? (
                      <span className="text-xs text-muted">ร้านหลัก</span>
                    ) : (
                      <button
                        className={`btn-ghost px-2 py-1 text-xs ${s.status === "active" ? "hover:text-hit" : "text-good"}`}
                        disabled={busy}
                        onClick={() => {
                          if (s.status === "active" && !confirm(`ระงับร้าน ${s.name}? ทุกคนในร้านจะเข้าระบบไม่ได้ (ข้อมูลยังอยู่)`)) return;
                          patch(s.id, { status: s.status === "active" ? "suspended" : "active" });
                        }}
                      >
                        {s.status === "active" ? "ระงับ" : "เปิดใช้"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="text-xs text-muted">กระดาน = ที่ยังไม่ปิด/ทั้งหมด</p>
    </div>
  );
}
